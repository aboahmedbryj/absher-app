const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const DB_FILE = 'database.json';
const GOOGLE_DRIVE_WEBHOOK = process.env.GOOGLE_DRIVE_WEBHOOK || '';

const SUB_FEES_SYP = {
    home: 100,
    moto: 150,
    home_maintenance: 180,
    private_car: 250,
    workshop: 400,
    tanker: 500
};

const PROVIDER_FEES_SYP = {
    gas_cylinder: 240,
    gas_station: 350,
    pharmacy: 300,
    supermarket: 320,
    veg_shop: 200,
    bakery: 220,
    butcher: 280,
    hardware: 350
};

const promoCodes = { ABSHER10: 0.10, WELCOME: 0.15, ABSHIROU15: 0.15 };

let db = {
    company_shamcash: { account_id: '', company_name: 'Faradoramastech للتجارة والحلول الذكية', qr_image: '', exchange_rate: 150 },
    subscribers: {}, trips: [], bookings: [], service_orders: [], used_transactions: []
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
            db.company_shamcash = Object.assign({ account_id: '', company_name: 'Faradoramastech للتجارة والحلول الذكية', qr_image: '', exchange_rate: 150 }, db.company_shamcash || {});
            if (!db.company_shamcash.exchange_rate) db.company_shamcash.exchange_rate = 150;
        }
    } catch (e) { console.error('تعذر قراءة database.json:', e.message); }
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
function normalizePhone(phone) { return String(phone || '').replace(/\s+/g, '').trim(); }
const sseClients = { passengers: new Map(), drivers: new Map() };
function addSseClient(map, key, res) { if (!key) return; if (!map.has(key)) map.set(key, new Set()); map.get(key).add(res); }
function removeSseClient(map, key, res) { const s = map.get(key); if (!s) return; s.delete(res); if (s.size === 0) map.delete(key); }
function pushSseEvent(map, key, eventName, payload) {
    const s = map.get(key); if (!s || s.size === 0) return false;
    const msg = 'event: ' + eventName + '\ndata: ' + JSON.stringify(payload) + '\n\n';
    s.forEach(function(c) { try { c.write(msg); } catch (e) {} });
    return true;
}
function cleanExpiredTrips() {
    const now = Date.now(), before = db.trips.length;
    db.trips = db.trips.filter(function(t) {
        if (!t.departure_time) return true;
        const ms = new Date(t.departure_time).getTime();
        return isNaN(ms) ? true : (now - ms) < (2 * 60 * 60 * 1000);
    });
    if (db.trips.length !== before) saveDB();
}
function syncToGoogleDrive(payload) {
    if (!GOOGLE_DRIVE_WEBHOOK) return;
    try {
        const postData = JSON.stringify(payload), u = new URL(GOOGLE_DRIVE_WEBHOOK);
        const req = https.request({ hostname: u.hostname, path: u.pathname + u.search, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) } }, function(res) {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) https.get(res.headers.location, function() {}).on('error', function() {});
        });
        req.on('error', function() {}); req.write(postData); req.end();
    } catch (e) {}
}
const server = http.createServer(function(req, res) {
    function cleanExpiredTrips() {
    const now = Date.now();
    const beforeTrips = db.trips.length;
    const removedTripIds = new Set();

    db.trips = db.trips.filter(function(t) {
        // إذا كانت الرحلة مفعّلة صراحةً فلا تُحذف تلقائياً أثناء التشغيل
        const isActivated = t.is_active === true || t.activated === true;
        if (isActivated) return true;

        if (!t.departure_time) return true;
        const ms = new Date(t.departure_time).getTime();
        if (isNaN(ms)) return true;

        // حذف تلقائي بعد انقضاء وقت الانطلاق إذا لم تكن مفعّلة
        const expired = now >= ms;
        if (expired) {
            removedTripIds.add(Number(t.id));
            return false;
        }
        return true;
    });
            const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;
        

    if (removedTripIds.size > 0) {
        db.bookings = db.bookings.filter(function(b) {
            return !removedTripIds.has(Number(b.trip_id));
        });
    }

    if (db.trips.length !== beforeTrips) saveDB();
}

    if (req.method === 'GET' && pathname === '/api/init') {
        const remainingPromo = Math.max(0, 500 - Object.keys(db.subscribers).length);
        return sendJson(res, 200, { company: db.company_shamcash, trips: db.trips, orders: db.service_orders, remaining_promo: remainingPromo });
    }
    if (req.method === 'GET' && pathname === '/api/bookings') {
        const p = normalizePhone(reqUrl.searchParams.get('phone')), t = Number(reqUrl.searchParams.get('trip_id')), s = Number(reqUrl.searchParams.get('sub_id'));
        let list = db.bookings;
        if (p) list = list.filter(function(b) { return normalizePhone(b.customer_phone) === p; });
        if (Number.isInteger(t) && t > 0) list = list.filter(function(b) { return Number(b.trip_id) === t; });
        if (Number.isInteger(s) && s > 0) list = list.filter(function(b) { return Number(b.sub_id) === s; });
        return sendJson(res, 200, list);
    }
    if (req.method === 'GET' && pathname === '/api/events') {
        const p = normalizePhone(reqUrl.searchParams.get('phone')), s = reqUrl.searchParams.get('sub_id') ? String(Number(reqUrl.searchParams.get('sub_id'))) : '';
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive' });
        res.write(': connected\n\n');
        if (p) addSseClient(sseClients.passengers, p, res);
        if (s) addSseClient(sseClients.drivers, s, res);
        const ka = setInterval(function() { try { res.write(': ping\n\n'); } catch (e) {} }, 25000);
        req.on('close', function() { clearInterval(ka); if (p) removeSseClient(sseClients.passengers, p, res); if (s) removeSseClient(sseClients.drivers, s, res); });
        return;
    }
    let body = '';
    req.on('data', function(chunk) { body += chunk; if (body.length > 5 * 1024 * 1024) req.destroy(); });
    req.on('end', function() {
        let data = {};
        if (body) { try { data = JSON.parse(body); } catch (e) { return sendJson(res, 400, { error: 'صيغة JSON غير صالحة' }); } }

        if (req.method === 'POST' && pathname === '/api/company/qr') {
            if (data.account_id !== undefined) db.company_shamcash.account_id = String(data.account_id).trim();
            if (data.qr_image) db.company_shamcash.qr_image = data.qr_image;
            if (data.exchange_rate && parseFloat(data.exchange_rate) > 0) db.company_shamcash.exchange_rate = parseFloat(data.exchange_rate);
            saveDB(); return sendJson(res, 200, { message: 'تم تحديث إعدادات الشركة وسعر الصرف بنجاح!' });
        }

        if (req.method === 'POST' && pathname === '/api/subscribe') {
            const name = String(data.name || '').trim(), phone = normalizePhone(data.phone);
            if (!name || !phone) return sendJson(res, 400, { error: 'يرجى إدخال الاسم الكامل ورقم الهاتف' });
            const isFreeTrial = data.plan_mode === 'free21';
            const cleanTx = isFreeTrial ? ('FREE21_' + Date.now()) : String(data.tx_id || '').trim().toUpperCase();
            if (!isFreeTrial) {
                if (!cleanTx) return sendJson(res, 400, { error: 'يرجى إدخال رقم إشعار تحويل شام كاش' });
                if (db.used_transactions.includes(cleanTx)) return sendJson(res, 400, { error: 'رقم إشعار شام كاش مستخدم مسبقاً!' });
                db.used_transactions.push(cleanTx);
            }
            const isTop500 = Object.keys(db.subscribers).length < 500;
            const newId = data.sub_id ? parseInt(data.sub_id, 10) : (Math.floor(Math.random() * 8000) + 1000);
            const category = data.vehicle_category || 'home', providerCat = data.provider_category || 'gas_cylinder';
            const truckOwnerType = data.truck_owner_type === 'company' ? 'company' : 'individual';
            const count = Math.max(1, parseInt(data.vehicles_count, 10) || 1);

            let unitFee = 100;
            if (category === 'provider') unitFee = PROVIDER_FEES_SYP[providerCat] || 250;
            else if (category === 'trucks') unitFee = (truckOwnerType === 'company') ? 600 : 500;
            else unitFee = SUB_FEES_SYP[category] || 100;

            const effectiveCount = (category === 'trucks' && truckOwnerType === 'individual') ? 1 : count;
            const baseSyp = unitFee * effectiveCount;
            const totalPaid = isFreeTrial ? 0 : (isTop500 ? Math.round(baseSyp * 0.85) : baseSyp);
            const durationDays = isFreeTrial ? 21 : 30;

            db.subscribers[newId] = {
                sub_id: newId, subscriber_type: data.subscriber_type || 'مشترك', name: name, national_id: data.national_id || '',
                phone: phone, vehicle_category: category, provider_category: providerCat, truck_owner_type: truckOwnerType,
                vehicles_count: effectiveCount, shamcash_account: data.shamcash_account || phone, qr_image: data.qr_image || '',
                tx_id: cleanTx, total_paid: totalPaid, duration_days: durationDays, promo_discount_15_3months: isTop500, is_active: true
            };
            saveDB();
            syncToGoogleDrive({ action: isFreeTrial ? 'تجربة_21_يوم' : 'اشتراك_جديد', sub_id: newId, category: category, name: name, phone: phone, tx_id: cleanTx, total_paid: totalPaid });
            const bonusMsg = isTop500 ? ' 🎉 خصم 15% لأول 500 مشترك.' : '';
            return sendJson(res, 200, { message: 'تم تفعيل حساب (' + name + ') لمدة ' + durationDays + ' يوماً! معرفك: ' + newId + bonusMsg, assigned_id: newId, total_paid: totalPaid });
        }
        if (req.method === 'POST' && pathname === '/api/trips/add') {
            const sub = db.subscribers[parseInt(data.sub_id, 10)];
            if (!sub || !sub.is_active) return sendJson(res, 403, { error: 'رقم المعرف غير مشترك.' });
            if (!data.departure_time) return sendJson(res, 400, { error: 'يرجى تحديد تاريخ وساعة الانطلاق' });
            if (data.qr_image) sub.qr_image = data.qr_image;
            db.trips.push({
                id: Date.now(), sub_id: sub.sub_id, driver_name: sub.name, driver_phone: sub.phone, shamcash_account: sub.shamcash_account,
                qr_image: sub.qr_image, vehicle_type: data.vehicle_type || 'سيارة خاصة', origin: data.origin || 'دمشق',
                origin_detail: data.origin_detail || '', destination: data.destination || 'حلب', destination_detail: data.destination_detail || '',
                departure_time: data.departure_time, available_seats: parseInt(data.available_seats, 10) || 3,
                base_price: parseFloat(data.base_price) || 100, light_parcel_price: parseFloat(data.light_parcel_price) || 50,
                price_per_kg: parseFloat(data.price_per_kg) || 10, rating: 5.0, rating_count: 0, status_alert: ''
            });
            saveDB(); return sendJson(res, 201, { message: 'تم نشر رحلتك بنجاح!' });
        }
        if (req.method === 'POST' && pathname === '/api/trips/notify') {
            const tripId = Number(data.trip_id), subId = Number(data.sub_id);
            const trip = db.trips.find(function(t) { return Number(t.id) === tripId && Number(t.sub_id) === subId; });
            if (!trip) return sendJson(res, 403, { error: 'الرحلة غير موجودة أو لا تملك صلاحية تعديلها' });
            const alertId = 'ALERT_' + Date.now(), nowIso = new Date().toISOString();
            trip.status_alert = '🚨 الكابتن جاهز الآن وبدأ التحرك!';
            let notifiedCount = 0, liveDeliveredCount = 0;
            db.bookings.forEach(function(b) {
                if (Number(b.trip_id) === tripId) {
                    const msg = '🚨 مرحباً ' + (b.customer_name || 'راكبنا') + '، كابتن رحلتك (' + trip.origin + ' ⬅️ ' + trip.destination + ') جاهز للانطلاق!';
                    b.trip_alert = msg; b.trip_alert_id = alertId; b.trip_alert_at = nowIso; b.alert_ack = false; b.alert_ack_at = '';
                    notifiedCount++;
                    if (pushSseEvent(sseClients.passengers, normalizePhone(b.customer_phone), 'trip_alert', { booking_id: b.booking_id, trip_id: tripId, alert_id: alertId, message: msg, sent_at: nowIso })) liveDeliveredCount++;
                }
            });
            saveDB(); return sendJson(res, 200, { message: 'تم إرسال التنبيه لركاب هذه الرحلة (' + notifiedCount + ' راكب، فوري: ' + liveDeliveredCount + ').' });
        }
        if (req.method === 'POST' && pathname === '/api/bookings/ack') {
            const booking = db.bookings.find(function(b) { return Number(b.booking_id) === Number(data.booking_id) && normalizePhone(b.customer_phone) === normalizePhone(data.customer_phone); });
            if (!booking) return sendJson(res, 404, { error: 'الحجز غير موجود أو رقم الهاتف غير مطابق' });
            booking.alert_ack = true; booking.alert_ack_at = new Date().toISOString(); saveDB();
            pushSseEvent(sseClients.drivers, String(booking.sub_id), 'passenger_ack', { booking_id: booking.booking_id, trip_id: booking.trip_id, customer_name: booking.customer_name, customer_phone: booking.customer_phone, ack_at: booking.alert_ack_at });
            return sendJson(res, 200, { message: '✅ تم تأكيد استلامك للتنبيه وإبلاغ الكابتن!' });
        }
        if (req.method === 'POST' && pathname === '/api/trips/delete') {
            const before = db.trips.length;
            db.trips = db.trips.filter(function(t) { return !(Number(t.id) === Number(data.trip_id) && Number(t.sub_id) === Number(data.sub_id)); });
            if (db.trips.length === before) return sendJson(res, 403, { error: 'تعذر حذف الرحلة' });
            saveDB(); return sendJson(res, 200, { message: 'تم حذف الرحلة بنجاح!' });
        }
        if (req.method === 'POST' && pathname === '/api/trips/rate') {
            const trip = db.trips.find(function(t) { return Number(t.id) === Number(data.trip_id); });
            if (!trip) return sendJson(res, 404, { error: 'الرحلة غير موجودة' });
            const stars = Math.min(5, Math.max(1, parseInt(data.stars, 10) || 5)), count = trip.rating_count || 0;
            trip.rating = Math.round((((trip.rating || 5.0) * count + stars) / (count + 1)) * 10) / 10; trip.rating_count = count + 1;
            saveDB(); return sendJson(res, 200, { message: 'تقييم السائق الآن: ⭐ ' + trip.rating });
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
            let finalPrice = trip.base_price, bookingLabel = 'مقعد راكب';
            if (data.booking_type === 'light_parcel') { finalPrice = trip.light_parcel_price; bookingLabel = 'أمانة خفيفة'; }
            else if (data.booking_type === 'heavy_parcel') { const kg = parseFloat(data.weight_kg) || 1; finalPrice = trip.price_per_kg * kg; bookingLabel = 'شحن (' + kg + ' كغ)'; }
            const promoKey = String(data.promo_code || '').trim().toUpperCase();
            if (promoKey && promoCodes[promoKey]) finalPrice = Math.round(finalPrice * (1 - promoCodes[promoKey]));
            if (data.booking_type === 'seat') trip.available_seats--;
            const rec = { booking_id: db.bookings.length + 1, trip_id: trip.id, sub_id: trip.sub_id, customer_name: String(data.customer_name || '').trim(), customer_phone: customerPhone, location_url: data.location_url || '', location_note: data.location_note || '', type: bookingLabel, amount: finalPrice, is_paid: isPaidShamCash, payment_status: isPaidShamCash ? '✅ مدفوع شام كاش (' + cleanRef + ')' : '💵 كاش عند الركوب', trip_alert: '', alert_ack: false };
            db.bookings.push(rec); saveDB();
            syncToGoogleDrive({ action: 'حجز_جديد', driver: trip.driver_name, customer_name: rec.customer_name, customer_phone: customerPhone, type: bookingLabel, amount: finalPrice, tx_reference: cleanRef || 'كاش' });
            return sendJson(res, 200, { status: 'تم تأكيد الحجز بنجاح', booking_id: rec.booking_id, driver_name: trip.driver_name, driver_phone: trip.driver_phone, payment_info: isPaidShamCash ? 'شام كاش (' + cleanRef + ')' : 'كاش للسائق', final_price: finalPrice });
        }
        if (req.method === 'POST' && pathname === '/api/orders/add') {
            const customerName = String(data.customer_name || '').trim(), customerPhone = normalizePhone(data.customer_phone), details = String(data.details || '').trim();
            if (!customerName || !customerPhone || !details) return sendJson(res, 400, { error: 'يرجى إدخال الاسم ورقم الهاتف والتفاصيل' });
            db.service_orders.unshift({ id: Date.now(), sector: data.sector || 'home', provider_category: data.provider_category || 'all', province: data.province || 'دمشق', truck_type: data.truck_type || '', approx_weight: data.approx_weight || '', pickup_point: data.pickup_point || '', customer_name: customerName, customer_phone: customerPhone, details: details, status: 'pending', provider_name: '', provider_phone: '' });
            saveDB(); return sendJson(res, 201, { message: 'تم إرسال طلبك بنجاح!' });
        }
        if (req.method === 'POST' && pathname === '/api/orders/accept') {
            const sub = db.subscribers[parseInt(data.sub_id, 10)];
            if (!sub || !sub.is_active) return sendJson(res, 403, { error: 'معرف مشترك غير فعّال' });
            const order = db.service_orders.find(function(o) { return Number(o.id) === Number(data.order_id); });
            if (!order) return sendJson(res, 404, { error: 'الطلب غير موجود' });
            if (order.status === 'accepted') return sendJson(res, 400, { error: 'تم استلام الطلب مسبقاً' });
            order.status = 'accepted'; order.provider_name = sub.name; order.provider_phone = sub.phone; saveDB();
            return sendJson(res, 200, { message: 'تم حجز الطلب باسمك!' });
        }
        if (req.method === 'POST' && pathname === '/api/orders/delete') {
            const before = db.service_orders.length;
            db.service_orders = db.service_orders.filter(function(o) { return Number(o.id) !== Number(data.order_id); });
            if (db.service_orders.length === before) return sendJson(res, 404, { error: 'الطلب غير موجود' });
            saveDB(); return sendJson(res, 200, { message: 'تم حذف الطلب بنجاح' });
        }
        return sendJson(res, 404, { error: 'Not found' });
    });
});
const PORT = process.env.PORT || 8080;
server.listen(PORT, function() { console.log('🚀 سيرفر أبشروا يعمل على المنفذ: ' + PORT); });
