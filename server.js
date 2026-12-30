const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const DB_FILE = 'database.json';
const GOOGLE_DRIVE_WEBHOOK = process.env.GOOGLE_DRIVE_WEBHOOK || '';

const USD_FEES = {
    home: 1,
    moto: 2,
    local_van: 5,
    truck_bus: 8,
    office: 15
};

const promoCodes = {
    ABSHER10: 0.10,
    WELCOME: 0.15,
    ABSHIROU15: 0.15
};

let db = {
    company_shamcash: {
        account_id: '',
        company_name: 'Faradoramastech للتجارة والحلول الذكية',
        qr_image: '',
        exchange_rate: 150
    },
    subscribers: {},
    trips: [],
    bookings: [],
    service_orders: [],
    used_transactions: []
};

if (fs.existsSync(DB_FILE)) {
    try {
        const loaded = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
        if (loaded && typeof loaded === 'object') {
            db = Object.assign(db, loaded);
            db.subscribers = db.subscribers && typeof db.subscribers === 'object' ? db.subscribers : {};
            db.trips = Array.isArray(db.trips) ? db.trips : [];
            db.bookings = Array.isArray(db.bookings) ? db.bookings : [];
            db.service_orders = Array.isArray(db.service_orders) ? db.service_orders : [];
            db.used_transactions = Array.isArray(db.used_transactions) ? db.used_transactions : [];
            db.company_shamcash = Object.assign({
                account_id: '',
                company_name: 'Faradoramastech للتجارة والحلول الذكية',
                qr_image: '',
                exchange_rate: 150
            }, db.company_shamcash || {});
            if (!db.company_shamcash.exchange_rate) db.company_shamcash.exchange_rate = 150;
        }
    } catch (e) {
        console.error('تعذر قراءة database.json:', e.message);
    }
}

function saveDB() {
    const tmpFile = DB_FILE + '.tmp';
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
}

function sendJson(res, statusCode, payload) {
    res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(payload));
}

function normalizePhone(phone) {
    return String(phone || '').replace(/\s+/g, '').trim();
}

const sseClients = {
    passengers: new Map(),
    drivers: new Map()
};

function addSseClient(map, key, res) {
    if (!key) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(res);
}

function removeSseClient(map, key, res) {
    const set = map.get(key);
    if (!set) return;
    set.delete(res);
    if (set.size === 0) map.delete(key);
}

function pushSseEvent(map, key, eventName, payload) {
    const set = map.get(key);
    if (!set || set.size === 0) return false;
    const msg = 'event: ' + eventName + '\ndata: ' + JSON.stringify(payload) + '\n\n';
    set.forEach(function(clientRes) {
        try { clientRes.write(msg); } catch (e) {}
    });
    return true;
}

function cleanExpiredTrips() {
    const now = Date.now();
    const beforeCount = db.trips.length;
    db.trips = db.trips.filter(function(t) {
        if (!t.departure_time) return true;
        const tripTime = new Date(t.departure_time).getTime();
        if (isNaN(tripTime)) return true;
        return (now - tripTime) < (2 * 60 * 60 * 1000);
    });
    if (db.trips.length !== beforeCount) saveDB();
}

function syncToGoogleDrive(payload) {
    if (!GOOGLE_DRIVE_WEBHOOK) return;
    try {
        const postData = JSON.stringify(payload);
        const urlObj = new URL(GOOGLE_DRIVE_WEBHOOK);
        const req = https.request({
            hostname: urlObj.hostname,
            path: urlObj.pathname + urlObj.search,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData)
            }
        }, function(res) {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                https.get(res.headers.location, function() {}).on('error', function() {});
            }
        });
        req.on('error', function() {});
        req.write(postData);
        req.end();
    } catch (e) {}
}
const server = http.createServer(function(req, res) {
    cleanExpiredTrips();
    const reqUrl = new URL(req.url, 'http://localhost');
    const pathname = reqUrl.pathname;

    if (req.method === 'GET' && pathname === '/') {
        fs.readFile(path.join(__dirname, 'index.html'), function(err, content) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(err ? 'يرجى وضع ملف index.html' : content);
        });
        return;
    }

    if (req.method === 'GET' && pathname === '/api/init') {
        const totalSubs = Object.keys(db.subscribers).length;
        const remainingPromo = Math.max(0, 500 - totalSubs);
        return sendJson(res, 200, {
            company: db.company_shamcash,
            trips: db.trips,
            orders: db.service_orders,
            remaining_promo: remainingPromo
        });
    }

    if (req.method === 'GET' && pathname === '/api/bookings') {
        const phoneFilter = normalizePhone(reqUrl.searchParams.get('phone'));
        const tripIdFilter = Number(reqUrl.searchParams.get('trip_id'));
        const subIdFilter = Number(reqUrl.searchParams.get('sub_id'));

        let list = db.bookings;
        if (phoneFilter) {
            list = list.filter(function(b) { return normalizePhone(b.customer_phone) === phoneFilter; });
        }
        if (Number.isInteger(tripIdFilter) && tripIdFilter > 0) {
            list = list.filter(function(b) { return Number(b.trip_id) === tripIdFilter; });
        }
        if (Number.isInteger(subIdFilter) && subIdFilter > 0) {
            list = list.filter(function(b) { return Number(b.sub_id) === subIdFilter; });
        }
        return sendJson(res, 200, list);
    }

    if (req.method === 'GET' && pathname === '/api/events') {
        const phone = normalizePhone(reqUrl.searchParams.get('phone'));
        const subId = reqUrl.searchParams.get('sub_id') ? String(Number(reqUrl.searchParams.get('sub_id'))) : '';

        res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive'
        });
        res.write(': connected\n\n');

        if (phone) addSseClient(sseClients.passengers, phone, res);
        if (subId) addSseClient(sseClients.drivers, subId, res);

        const keepAlive = setInterval(function() {
            try { res.write(': ping\n\n'); } catch (e) {}
        }, 25000);

        req.on('close', function() {
            clearInterval(keepAlive);
            if (phone) removeSseClient(sseClients.passengers, phone, res);
            if (subId) removeSseClient(sseClients.drivers, subId, res);
        });
        return;
    }

    let body = '';
    req.on('data', function(chunk) {
        body += chunk;
        if (body.length > 5 * 1024 * 1024) req.destroy();
    });

    req.on('end', function() {
        let data = {};
        if (body) {
            try { data = JSON.parse(body); }
            catch (e) { return sendJson(res, 400, { error: 'صيغة JSON غير صالحة' }); }
        }

        if (req.method === 'POST' && pathname === '/api/company/qr') {
            if (data.account_id !== undefined) db.company_shamcash.account_id = String(data.account_id).trim();
            if (data.qr_image) db.company_shamcash.qr_image = data.qr_image;
            if (data.exchange_rate && parseFloat(data.exchange_rate) > 0) {
                db.company_shamcash.exchange_rate = parseFloat(data.exchange_rate);
            }
            saveDB();
            return sendJson(res, 200, { message: 'تم تحديث إعدادات الشركة وسعر الصرف بنجاح!' });
        }

        if (req.method === 'POST' && pathname === '/api/subscribe') {
            const name = String(data.name || '').trim();
            const phone = normalizePhone(data.phone);
            if (!name || !phone) {
                return sendJson(res, 400, { error: 'يرجى إدخال الاسم الكامل ورقم الهاتف' });
            }
            const isFreeTrial = data.plan_mode === 'free21';
            const cleanTx = isFreeTrial ? ('FREE21_' + Date.now()) : String(data.tx_id || '').trim().toUpperCase();
            if (!isFreeTrial) {
                if (!cleanTx) return sendJson(res, 400, { error: 'يرجى إدخال رقم إشعار تحويل شام كاش' });
                if (db.used_transactions.includes(cleanTx)) {
                    return sendJson(res, 400, { error: 'رقم إشعار شام كاش هذا مستخدم مسبقاً!' });
                }
                db.used_transactions.push(cleanTx);
            }
            const totalSubs = Object.keys(db.subscribers).length;
            const isTop500 = totalSubs < 500;
            const newId = data.sub_id ? parseInt(data.sub_id, 10) : (Math.floor(Math.random() * 8000) + 1000);
            const count = parseInt(data.vehicles_count, 10) || 1;
            const rate = db.company_shamcash.exchange_rate || 150;
            const usdPrice = (USD_FEES[data.vehicle_category] || 1) * count;
            const baseSyp = usdPrice * rate;
            const discountedSyp = isTop500 ? Math.round(baseSyp * 0.85) : baseSyp;
            const totalPaid = isFreeTrial ? 0 : discountedSyp;
            const durationDays = isFreeTrial ? 21 : 30;

            db.subscribers[newId] = {
                sub_id: newId,
                subscriber_type: data.subscriber_type || 'مشترك',
                name: name,
                national_id: data.national_id || '',
                phone: phone,
                vehicle_category: data.vehicle_category || 'home',
                vehicles_count: count,
                shamcash_account: data.shamcash_account || phone,
                qr_image: data.qr_image || '',
                tx_id: cleanTx,
                total_paid: totalPaid,
                duration_days: durationDays,
                promo_discount_15_3months: isTop500,
                is_active: true
            };
            saveDB();
            syncToGoogleDrive({
                action: isFreeTrial ? 'تجربة_مجانية_21_يوم' : 'اشتراك_جديد',
                sub_id: newId,
                category: data.vehicle_category,
                name: name,
                phone: phone,
                tx_id: cleanTx,
                total_paid: totalPaid
            });
            const bonusMsg = isTop500 ? ' 🎉 أنت ضمن أول 500 مشترك وحصلت على خصم 15%.' : '';
            return sendJson(res, 200, {
                message: 'تم تفعيل حساب (' + name + ') لمدة ' + durationDays + ' يوماً! معرفك: ' + newId + bonusMsg,
                assigned_id: newId,
                total_paid: totalPaid
            });
        }
        if (req.method === 'POST' && pathname === '/api/trips/add') {
            const sub = db.subscribers[parseInt(data.sub_id, 10)];
            if (!sub || !sub.is_active) return sendJson(res, 403, { error: 'رقم المعرف غير مشترك.' });
            if (!data.departure_time) return sendJson(res, 400, { error: 'يرجى تحديد تاريخ وساعة انطلاق الرحلة' });
            if (data.qr_image) sub.qr_image = data.qr_image;
            db.trips.push({
                id: Date.now(),
                sub_id: sub.sub_id,
                driver_name: sub.name,
                driver_phone: sub.phone,
                shamcash_account: sub.shamcash_account,
                qr_image: sub.qr_image,
                vehicle_type: data.vehicle_type || 'سيارة خاصة',
                origin: data.origin || 'دمشق',
                origin_detail: data.origin_detail || '',
                destination: data.destination || 'حلب',
                destination_detail: data.destination_detail || '',
                departure_time: data.departure_time,
                available_seats: parseInt(data.available_seats, 10) || 3,
                base_price: parseFloat(data.base_price) || 100,
                light_parcel_price: parseFloat(data.light_parcel_price) || 50,
                price_per_kg: parseFloat(data.price_per_kg) || 10,
                rating: 5.0,
                rating_count: 0,
                status_alert: ''
            });
            saveDB();
            return sendJson(res, 201, { message: 'تم نشر رحلتك بنجاح!' });
        }

        if (req.method === 'POST' && pathname === '/api/trips/notify') {
            const tripId = Number(data.trip_id);
            const subId = Number(data.sub_id);
            const trip = db.trips.find(function(t) { return Number(t.id) === tripId && Number(t.sub_id) === subId; });
            if (!trip) return sendJson(res, 403, { error: 'الرحلة غير موجودة أو لا تملك صلاحية تعديلها' });

            const alertId = 'ALERT_' + Date.now();
            const nowIso = new Date().toISOString();
            trip.status_alert = '🚨 الكابتن جاهز الآن وبدأ التحرك!';

            let notifiedCount = 0;
            let liveDeliveredCount = 0;

            db.bookings.forEach(function(b) {
                if (Number(b.trip_id) === tripId) {
                    const msg = '🚨 مرحباً ' + (b.customer_name || 'راكبنا الكريم') +
                        '، كابتن رحلتك (' + trip.origin + ' ⬅️ ' + trip.destination + ') جاهز الآن للانطلاق!';
                    b.trip_alert = msg;
                    b.trip_alert_id = alertId;
                    b.trip_alert_at = nowIso;
                    b.alert_ack = false;
                    b.alert_ack_at = '';
                    notifiedCount++;

                    const pushed = pushSseEvent(sseClients.passengers, normalizePhone(b.customer_phone), 'trip_alert', {
                        booking_id: b.booking_id,
                        trip_id: tripId,
                        alert_id: alertId,
                        message: msg,
                        sent_at: nowIso
                    });
                    if (pushed) liveDeliveredCount++;
                }
            });

            saveDB();
            return sendJson(res, 200, {
                message: 'تم إرسال تنبيه الانطلاق لركاب هذه الرحلة (' + notifiedCount + ' راكب، وصول فوري: ' + liveDeliveredCount + ').',
                notified_count: notifiedCount,
                live_delivered_count: liveDeliveredCount
            });
        }

        if (req.method === 'POST' && pathname === '/api/bookings/ack') {
            const bookingId = Number(data.booking_id);
            const phone = normalizePhone(data.customer_phone);
            const booking = db.bookings.find(function(b) {
                return Number(b.booking_id) === bookingId && normalizePhone(b.customer_phone) === phone;
            });
            if (!booking) return sendJson(res, 404, { error: 'الحجز غير موجود أو رقم الهاتف غير مطابق' });

            booking.alert_ack = true;
            booking.alert_ack_at = new Date().toISOString();
            saveDB();

            pushSseEvent(sseClients.drivers, String(booking.sub_id), 'passenger_ack', {
                booking_id: booking.booking_id,
                trip_id: booking.trip_id,
                customer_name: booking.customer_name,
                customer_phone: booking.customer_phone,
                ack_at: booking.alert_ack_at
            });
            return sendJson(res, 200, { message: '✅ تم تأكيد استلامك للتنبيه وإبلاغ الكابتن!' });
        }

        if (req.method === 'POST' && pathname === '/api/trips/delete') {
            const tripId = Number(data.trip_id);
            const subId = Number(data.sub_id);
            const beforeLen = db.trips.length;
            db.trips = db.trips.filter(function(t) { return !(Number(t.id) === tripId && Number(t.sub_id) === subId); });
            if (db.trips.length === beforeLen) return sendJson(res, 403, { error: 'تعذر حذف الرحلة' });
            saveDB();
            return sendJson(res, 200, { message: 'تم حذف الرحلة بنجاح!' });
        }

        if (req.method === 'POST' && pathname === '/api/trips/rate') {
            const trip = db.trips.find(function(t) { return Number(t.id) === Number(data.trip_id); });
            if (!trip) return sendJson(res, 404, { error: 'الرحلة غير موجودة' });
            const stars = Math.min(5, Math.max(1, parseInt(data.stars, 10) || 5));
            const count = trip.rating_count || 0;
            trip.rating = Math.round((((trip.rating || 5.0) * count + stars) / (count + 1)) * 10) / 10;
            trip.rating_count = count + 1;
            saveDB();
            return sendJson(res, 200, { message: 'تقييم السائق الآن: ⭐ ' + trip.rating });
        }

        if (req.method === 'POST' && pathname === '/api/trips/book') {
            const trip = db.trips.find(function(t) { return Number(t.id) === Number(data.trip_id); });
            if (!trip) return sendJson(res, 400, { error: 'الرحلة غير موجودة' });
            if (data.booking_type === 'seat' && trip.available_seats <= 0) return sendJson(res, 400, { error: 'اكتملت المقاعد' });
            const customerPhone = normalizePhone(data.customer_phone);
            if (!customerPhone) return sendJson(res, 400, { error: 'يرجى إدخال رقم هاتف الراكب' });

            const isPaidShamCash = data.pay_method === 'shamcash';
            let cleanRef = '';
            if (isPaidShamCash) {
                cleanRef = String(data.tx_reference || '').trim().toUpperCase();
                if (!cleanRef) return sendJson(res, 400, { error: 'يرجى إدخال رقم إشعار شام كاش' });
                if (db.used_transactions.includes(cleanRef)) return sendJson(res, 400, { error: 'رقم الإشعار مستخدم مسبقاً!' });
                db.used_transactions.push(cleanRef);
            }

            let finalPrice = trip.base_price;
            let bookingLabel = 'مقعد راكب';
            if (data.booking_type === 'light_parcel') { finalPrice = trip.light_parcel_price; bookingLabel = 'أمانة خفيفة'; }
            else if (data.booking_type === 'heavy_parcel') { const kg = parseFloat(data.weight_kg) || 1; finalPrice = trip.price_per_kg * kg; bookingLabel = 'شحن (' + kg + ' كغ)'; }
            const promoKey = String(data.promo_code || '').trim().toUpperCase();
            if (promoKey && promoCodes[promoKey]) finalPrice = Math.round(finalPrice * (1 - promoCodes[promoKey]));
            if (data.booking_type === 'seat') trip.available_seats--;

            const bookingRecord = {
                booking_id: db.bookings.length + 1,
                trip_id: trip.id,
                sub_id: trip.sub_id,
                customer_name: String(data.customer_name || '').trim(),
                customer_phone: customerPhone,
                location_url: data.location_url || '',
                location_note: data.location_note || '',
                type: bookingLabel,
                amount: finalPrice,
                is_paid: isPaidShamCash,
                payment_status: isPaidShamCash ? '✅ مدفوع شام كاش (' + cleanRef + ')' : '💵 كاش عند الركوب',
                trip_alert: '',
                alert_ack: false
            };
            db.bookings.push(bookingRecord);
            saveDB();
            syncToGoogleDrive({ action: 'حجز_جديد', driver: trip.driver_name, customer_name: bookingRecord.customer_name, customer_phone: customerPhone, type: bookingLabel, amount: finalPrice, tx_reference: cleanRef || 'كاش' });
            return sendJson(res, 200, { status: 'تم تأكيد الحجز بنجاح', booking_id: bookingRecord.booking_id, driver_name: trip.driver_name, driver_phone: trip.driver_phone, payment_info: isPaidShamCash ? 'شام كاش (' + cleanRef + ')' : 'كاش للسائق', final_price: finalPrice });
        }

        if (req.method === 'POST' && pathname === '/api/orders/add') {
            const customerName = String(data.customer_name || '').trim();
            const customerPhone = normalizePhone(data.customer_phone);
            const details = String(data.details || '').trim();
            if (!customerName || !customerPhone || !details) return sendJson(res, 400, { error: 'يرجى إدخال الاسم ورقم الهاتف والتفاصيل' });
            if (!Array.isArray(db.service_orders)) db.service_orders = [];
            db.service_orders.unshift({ id: Date.now(), sector: data.sector || 'home_services', category: data.category || 'طلب عام', province: data.province || 'دمشق', area: data.area || '', customer_name: customerName, customer_phone: customerPhone, details: details, prescription_image: data.prescription_image || '', location_url: data.location_url || '', status: 'pending', provider_name: '', provider_phone: '' });
            saveDB();
            return sendJson(res, 201, { message: 'تم إرسال طلبك بنجاح!' });
        }

        if (req.method === 'POST' && pathname === '/api/orders/accept') {
            const sub = db.subscribers[parseInt(data.sub_id, 10)];
            if (!sub || !sub.is_active) return sendJson(res, 403, { error: 'معرف مشترك غير فعّال' });
            const order = db.service_orders.find(function(o) { return Number(o.id) === Number(data.order_id); });
            if (!order) return sendJson(res, 404, { error: 'الطلب غير موجود' });
            if (order.status === 'accepted') return sendJson(res, 400, { error: 'تم استلام الطلب مسبقاً' });
            order.status = 'accepted';
            order.provider_name = sub.name;
            order.provider_phone = sub.phone;
            saveDB();
            return sendJson(res, 200, { message: 'تم حجز الطلب باسمك!' });
        }

        if (req.method === 'POST' && pathname === '/api/orders/delete') {
            const orderId = Number(data.order_id);
            if (!Number.isInteger(orderId)) return sendJson(res, 400, { error: 'معرف غير صالح' });
            const beforeLen = db.service_orders.length;
            db.service_orders = db.service_orders.filter(function(o) { return Number(o.id) !== orderId; });
            if (db.service_orders.length === beforeLen) return sendJson(res, 404, { error: 'الطلب غير موجود' });
            saveDB();
            return sendJson(res, 200, { message: 'تم حذف الطلب بنجاح' });
        }

        return sendJson(res, 404, { error: 'Not found' });
    });
});

const PORT = process.env.PORT || 8080;
server.listen(PORT, function() {
    console.log('🚀 سيرفر أبشروا يعمل على المنفذ: ' + PORT);
});
