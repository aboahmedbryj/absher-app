const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const DB_FILE = 'database.json';
const GOOGLE_DRIVE_WEBHOOK = process.env.GOOGLE_DRIVE_WEBHOOK || '';
const ADMIN_PASS = process.env.ADMIN_PASS || 'faradora2026';

const SUB_FEES_SYP = {
    worker: 20,              // العمال والورشات (معلم دهان، نجارة، تنظيف...)
    professional: 50,        // المهنيون (مهندس، محامي، محاسب...)
    garage_security: 0,      // أمن الكراج (اشتراك مجاني مدى الحياة)
    home: 100,
    moto: 150,
    home_maintenance: 180,
    private_car: 250,
    bus_11: 400,
    workshop: 400,
    wholesale_car: 450,
    tanker: 500,
    pullman_bus: 600,
    construction_office: 700,
    heavy_equipment: 700
};

const PROVIDER_FEES_SYP = {
    gas_cylinder: 240,
    gas_station: 350,
    pharmacy: 300,
    supermarket: 320,
    veg_shop: 200,
    bakery: 220,
    butcher: 280,
    hardware: 350,
    restaurant: 350,
    cafe: 280,
    sweets: 300,
    clothing: 280,
    electronics: 320,
    stationery: 220,
    car_wash: 250,
    medical_clinic: 350,
    other_service: 250
};

const promoCodes = { ABSHER10: 0.10, WELCOME: 0.15, ABSHIROU15: 0.15 };

let db = {
    company_shamcash: {
        account_id: '',
        company_name: 'Faradoramastech للتجارة والحلول الذكية',
        qr_image: '',
        exchange_rate: 150
    },
    settings: {
        max_moto_base_fee: 15,
        max_moto_per_km: 5,
        max_car_base_fee: 25,
        max_car_per_km: 10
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
            db.trips = Array.isArray(db.trips) ? db.trips.filter(t => t && t.driver_name !== 'أبو أحمد العلي') : [];
            db.bookings = Array.isArray(db.bookings) ? db.bookings : [];
            db.service_orders = Array.isArray(db.service_orders) ? db.service_orders : [];
            db.used_transactions = Array.isArray(db.used_transactions) ? db.used_transactions : [];
            db.company_shamcash = Object.assign({
                account_id: '',
                company_name: 'Faradoramastech للتجارة والحلول الذكية',
                qr_image: '',
                exchange_rate: 150
            }, db.company_shamcash || {});
            db.settings = Object.assign({
                max_moto_base_fee: 15,
                max_moto_per_km: 5,
                max_car_base_fee: 25,
                max_car_per_km: 10
            }, db.settings || {});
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
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN'
    });
    return res.end(JSON.stringify(payload));
}

function cleanText(str, maxLen = 300) {
    return String(str || '').replace(/[<>]/g, '').trim().slice(0, maxLen);
}

function normalizePhone(phone) {
    return String(phone || '').replace(/[^\d+]/g, '').trim();
}

function calcDistanceKm(lat1, lon1, lat2, lon2) {
    const la1 = parseFloat(lat1), lo1 = parseFloat(lon1);
    const la2 = parseFloat(lat2), lo2 = parseFloat(lon2);
    if (isNaN(la1) || isNaN(lo1) || isNaN(la2) || isNaN(lo2)) return null;
    const R = 6371;
    const dLat = (la2 - la1) * Math.PI / 180;
    const dLon = (lo2 - lo1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(la1 * Math.PI / 180) * Math.cos(la2 * Math.PI / 180) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c * 10) / 10;
}

function isSubscriptionValid(sub) {
    if (!sub || !sub.is_active) return false;
    if (!sub.expires_at) return true;
    return Date.now() < new Date(sub.expires_at).getTime();
}

function getRemainingDays(sub) {
    if (!sub || !sub.expires_at) return 30;
    const diff = new Date(sub.expires_at).getTime() - Date.now();
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

const rateLimitMap = new Map();
function checkRateLimit(ip) {
    const now = Date.now();
    const record = rateLimitMap.get(ip) || { count: 0, start: now };
    if (now - record.start > 60000) {
        record.count = 1;
        record.start = now;
    } else {
        record.count++;
    }
    rateLimitMap.set(ip, record);
    return record.count <= 120;
}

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
    const now = Date.now();
    const beforeTrips = db.trips.length;
    const removedTripIds = new Set();

    db.trips = db.trips.filter(function(t) {
        if (!t.departure_time) return true;
        const ms = new Date(t.departure_time).getTime();
        if (isNaN(ms)) return true;
        const expired = (now - ms) >= (60 * 60 * 1000);
        if (expired) {
            removedTripIds.add(Number(t.id));
            return false;
        }
        return true;
    });

    if (removedTripIds.size > 0) {
        db.bookings = db.bookings.filter(function(b) {
            return !removedTripIds.has(Number(b.trip_id));
        });
    }
    if (db.trips.length !== beforeTrips) saveDB();
}

function syncToGoogleDrive(payload) {
    if (!GOOGLE_DRIVE_WEBHOOK) return;
    try {
        const postData = JSON.stringify(payload), u = new URL(GOOGLE_DRIVE_WEBHOOK);
        const req = https.request({
            hostname: u.hostname,
            path: u.pathname + u.search,
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(postData) }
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
    const clientIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(clientIp)) {
        return sendJson(res, 429, { error: 'تم تجاوز الحد المسموح من الطلبات، يرجى الانتظار دقيقة.' });
    }

    cleanExpiredTrips();
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        const htmlPath = path.join(__dirname, 'index.html');
        if (fs.existsSync(htmlPath)) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            return res.end(fs.readFileSync(htmlPath, 'utf8'));
        }
        return sendJson(res, 404, { error: 'ملف الواجهة index.html غير موجود' });
    }

    if (req.method === 'GET' && pathname === '/api/init') {
        const userLat = reqUrl.searchParams.get('lat');
        const userLng = reqUrl.searchParams.get('lng');
        const filterProv = cleanText(reqUrl.searchParams.get('province'), 40);
        const filterArea = cleanText(reqUrl.searchParams.get('area'), 60);
        const filterSpec = cleanText(reqUrl.searchParams.get('specialty'), 60);
        const remainingPromo = Math.max(0, 500 - Object.keys(db.subscribers).length);

        let activeProviders = Object.values(db.subscribers)
            .filter(function(s) {
                if (!isSubscriptionValid(s)) return false;
                if (s.vehicle_category === 'garage_security') return false;
                if (filterProv && s.province && !s.province.includes(filterProv)) return false;
                if (filterArea && s.area && !s.area.includes(filterArea) && !(s.address_detail && s.address_detail.includes(filterArea))) return false;
                if (filterSpec) {
                    const matchSpec = (s.sub_specialty && s.sub_specialty.includes(filterSpec)) ||
                                      (s.name && s.name.includes(filterSpec)) ||
                                      (s.provider_category && s.provider_category.includes(filterSpec));
                    if (!matchSpec) return false;
                }
                return true;
            })
            .map(function(s) {
                const dist = (userLat && userLng && s.lat && s.lng) ? calcDistanceKm(userLat, userLng, s.lat, s.lng) : null;
                return {
                    sub_id: s.sub_id,
                    name: s.name,
                    phone: s.phone,
                    province: s.province || 'دمشق',
                    area: s.area || '',
                    address_detail: s.address_detail || '',
                    vehicle_category: s.vehicle_category,
                    provider_category: s.provider_category,
                    sub_specialty: s.sub_specialty || '',
                    is_online: s.is_online !== false,
                    lat: s.lat || '',
                    lng: s.lng || '',
                    delivery_base_fee: s.delivery_base_fee || 0,
                    delivery_per_km: s.delivery_per_km || 0,
                    material_prices: s.material_prices || {},
                    rating: s.rating || 5.0,
                    rating_count: s.rating_count || 0,
                    distance_km: dist
                };
            });

        if (userLat && userLng) {
            activeProviders.sort(function(a, b) {
                if (a.distance_km === null) return 1;
                if (b.distance_km === null) return -1;
                return a.distance_km - b.distance_km;
            });
        }

        const publicOrders = db.service_orders.map(function(o) {
            return {
                id: o.id,
                sector: o.sector,
                provider_category: o.provider_category,
                province: o.province,
                truck_type: o.truck_type,
                approx_weight: o.approx_weight,
                pickup_point: o.pickup_point,
                customer_name: o.customer_name,
                customer_phone: o.customer_phone,
                lat: o.lat || '',
                lng: o.lng || '',
                details: o.details,
                status: o.status,
                provider_id: o.provider_id || '',
                provider_name: o.provider_name,
                provider_phone: o.provider_phone,
                payment_method: o.payment_method || 'cash',
                payment_status: o.payment_status || 'unpaid',
                invoice_image: o.invoice_image || '',
                delivery_fee: o.delivery_fee || 0,
                created_at: o.created_at || ''
            };
        });

        return sendJson(res, 200, {
            company: db.company_shamcash,
            settings: db.settings,
            trips: db.trips,
            orders: publicOrders,
            active_providers: activeProviders,
            remaining_promo: remainingPromo
        });
    }
            let deliveryBase = Math.max(0, parseFloat(data.delivery_base_fee) || 0);
            let deliveryPerKm = Math.max(0, parseFloat(data.delivery_per_km) || 0);
            if (category === 'moto') {
                if (deliveryBase > db.settings.max_moto_base_fee) deliveryBase = db.settings.max_moto_base_fee;
                if (deliveryPerKm > db.settings.max_moto_per_km) deliveryPerKm = db.settings.max_moto_per_km;
            } else if (category === 'private_car') {
                if (deliveryBase > db.settings.max_car_base_fee) deliveryBase = db.settings.max_car_base_fee;
                if (deliveryPerKm > db.settings.max_car_per_km) deliveryPerKm = db.settings.max_car_per_km;
            }

            const materialPrices = (category === 'construction_office' && data.material_prices && typeof data.material_prices === 'object')
                ? {
                    cement: cleanText(data.material_prices.cement, 50),
                    iron: cleanText(data.material_prices.iron, 50),
                    blocks: cleanText(data.material_prices.blocks, 50),
                    sand_gravel: cleanText(data.material_prices.sand_gravel, 50),
                    notes: cleanText(data.material_prices.notes, 150)
                } : {};

            const inviteCode = 'INV-' + newId;
            const invitedBy = cleanText(data.invited_by_code, 30).toUpperCase();
            const deviceId = cleanText(data.device_id, 100);

            if (invitedBy && invitedBy.startsWith('INV-')) {
                const inviterId = parseInt(invitedBy.replace('INV-', ''), 10);
                const inviter = db.subscribers[inviterId];
                const sameDevice = deviceId && Object.values(db.subscribers).some(function(s) { return s.device_id === deviceId; });
                if (inviter && inviter.phone !== phone && !sameDevice) {
                    inviter.points_count = (inviter.points_count || 0) + 1;
                    if (inviter.points_count >= 50 && (inviter.free_months_used_year || 0) < 2) {
                        inviter.points_count = 0;
                        inviter.free_months_available = (inviter.free_months_available || 0) + 1;
                    }
                }
            }

            db.subscribers[newId] = {
                sub_id: newId,
                invite_code: inviteCode,
                invited_by_code: invitedBy,
                device_id: deviceId,
                points_count: 0,
                free_months_available: 0,
                free_months_used_year: 0,
                subscriber_type: cleanText(data.subscriber_type || 'مشترك', 50),
                name: name,
                national_id: cleanText(data.national_id, 30),
                phone: phone,
                province: cleanText(data.province || 'دمشق', 40),
                area: cleanText(data.area, 60),
                address_detail: cleanText(data.address_detail, 150),
                lat: cleanText(data.lat, 30),
                lng: cleanText(data.lng, 30),
                vehicle_category: category,
                provider_category: providerCat,
                sub_specialty: cleanText(data.sub_specialty, 100),
                vehicle_plate: cleanText(data.vehicle_plate, 30),
                truck_owner_type: truckOwnerType,
                vehicles_count: effectiveCount,
                shamcash_account: cleanText(data.shamcash_account || phone, 60),
                qr_image: data.qr_image || '',
                tx_id: cleanTx,
                total_paid: totalPaid,
                duration_days: durationDays,
                expires_at: expiresAt,
                is_active: isGarageSecurity ? false : true,
                is_verified: isGarageSecurity ? false : true,
                is_online: true,
                delivery_base_fee: deliveryBase,
                delivery_per_km: deliveryPerKm,
                material_prices: materialPrices,
                rating: 5.0,
                rating_count: 0
            };
            saveDB();

            syncToGoogleDrive({
                action: isGarageSecurity ? 'طلب_أمن_كراج' : (isFreeTrial ? 'تجربة_مجانية' : 'اشتراك_جديد'),
                sub_id: newId,
                category: category,
                province: db.subscribers[newId].province,
                name: name,
                phone: phone,
                tx_id: cleanTx,
                total_paid: totalPaid
            });

            if (isGarageSecurity) {
                return sendJson(res, 200, {
                    message: '🛡️ تم استلام طلب تسجيل أمن الكراج بنجاح! رقم معرفك السري: ' + newId + ' (احفظه جيداً ولا تشاركه مع أحد). سيتم تفعيل حسابك المجاني بعد التحقق من الإدارة.',
                    assigned_id: newId,
                    invite_code: inviteCode
                });
            }

            const bonusMsg = isTop500 ? ' 🎉 (شمل خصم 15% لأول 500 مشترك).' : '';
            return sendJson(res, 200, {
                message: 'تم تفعيل حساب (' + name + ') لمدة ' + durationDays + ' يوماً! ⚠️ رقم معرفك السري الخاص: ' + newId + ' (احفظه جيداً ولا تشاركه مع أحد).' + bonusMsg,
                assigned_id: newId,
                invite_code: inviteCode,
                total_paid: totalPaid,
                expires_at: expiresAt
            });
        }

        if (req.method === 'POST' && pathname === '/api/subscriber/status') {
            const sub = db.subscribers[parseInt(data.sub_id, 10)];
            if (!sub || normalizePhone(sub.phone) !== normalizePhone(data.phone)) {
                return sendJson(res, 403, { error: 'رقم المعرف أو الهاتف غير مطابق.' });
            }
            if (!isSubscriptionValid(sub)) {
                return sendJson(res, 403, { error: 'انتهت مدة اشتراكك أو الحساب بانتظار التفعيل.' });
            }
            sub.is_online = Boolean(data.is_online);
            if (data.lat && data.lng) {
                sub.lat = cleanText(data.lat, 30);
                sub.lng = cleanText(data.lng, 30);
            }
            saveDB();
            return sendJson(res, 200, {
                message: sub.is_online ? '🟢 حالتك الآن: متاح لاستقبال الطلبات' : '🔴 حالتك الآن: مشغول حالياً',
                is_online: sub.is_online,
                remaining_days: getRemainingDays(sub)
            });
        }

        if (req.method === 'POST' && pathname === '/api/subscriber/rate') {
            const sub = db.subscribers[parseInt(data.sub_id, 10)];
            if (!sub) return sendJson(res, 404, { error: 'المشترك غير موجود' });
            const stars = Math.min(5, Math.max(1, parseInt(data.stars, 10) || 5));
            const count = sub.rating_count || 0;
            sub.rating = Math.round((((sub.rating || 5.0) * count + stars) / (count + 1)) * 10) / 10;
            sub.rating_count = count + 1;
            saveDB();
            return sendJson(res, 200, { message: 'تم تسجيل تقييمك بنجاح: ⭐ ' + sub.rating });
        }

        if (req.method === 'POST' && pathname === '/api/trips/add') {
            const sub = db.subscribers[parseInt(data.sub_id, 10)];
            if (!sub || !isSubscriptionValid(sub) || normalizePhone(sub.phone) !== normalizePhone(data.driver_phone)) {
                return sendJson(res, 403, { error: 'رقم المعرف أو رقم الهاتف غير مطابق أو الاشتراك منتهي.' });
            }
            if (!data.departure_time) return sendJson(res, 400, { error: 'يرجى تحديد تاريخ وساعة الانطلاق' });
            const origDet = cleanText(data.origin_detail, 120);
            const destDet = cleanText(data.destination_detail, 120);
            if (!origDet || !destDet) {
                return sendJson(res, 400, { error: 'نقطة الانطلاق ونقطة الوصول الدقيقة (القرية / المدينة / الحي) إلزامية!' });
            }
            if (data.qr_image) sub.qr_image = data.qr_image;

            db.trips.push({
                id: Date.now(),
                sub_id: sub.sub_id,
                driver_name: sub.name,
                driver_phone: sub.phone,
                vehicle_plate: cleanText(data.vehicle_plate || sub.vehicle_plate, 30),
                shamcash_account: sub.shamcash_account,
                qr_image: sub.qr_image,
                vehicle_category: sub.vehicle_category,
                vehicle_type: cleanText(data.vehicle_type || (sub.vehicle_category === 'pullman_bus' ? 'باص بولمان كبير' : (sub.vehicle_category === 'bus_11' ? 'باص 11 راكب' : 'سيارة خاصة')), 50),
                origin: cleanText(data.origin || 'دمشق', 40),
                origin_detail: origDet,
                origin_lat: cleanText(data.origin_lat || sub.lat, 30),
                origin_lng: cleanText(data.origin_lng || sub.lng, 30),
                destination: cleanText(data.destination || 'دير الزور', 40),
                destination_detail: destDet,
                dest_lat: cleanText(data.dest_lat, 30),
                dest_lng: cleanText(data.dest_lng, 30),
                departure_time: data.departure_time,
                available_seats: Math.max(1, parseInt(data.available_seats, 10) || 11),
                base_price: Math.max(0, parseFloat(data.base_price) || 100),
                light_parcel_price: Math.max(0, parseFloat(data.light_parcel_price) || 50),
                price_per_kg: Math.max(0, parseFloat(data.price_per_kg) || 10),
                rating: sub.rating || 5.0,
                rating_count: sub.rating_count || 0,
                garage_approved: false,
                status_alert: ''
            });
            saveDB();
            return sendJson(res, 201, { message: 'تم نشر رحلتك بنجاح! ستُحذف تلقائياً بعد ساعة من موعد الانطلاق.' });
        }

        if (req.method === 'POST' && pathname === '/api/trips/notify') {
            const tripId = Number(data.trip_id), subId = Number(data.sub_id);
            const sub = db.subscribers[subId];
            if (!sub || normalizePhone(sub.phone) !== normalizePhone(data.driver_phone)) {
        if (req.method === 'POST' && pathname === '/api/trips/rate') {
            const trip = db.trips.find(function(t) { return Number(t.id) === Number(data.trip_id); });
            if (!trip) return sendJson(res, 404, { error: 'الرحلة غير موجودة' });
            const stars = Math.min(5, Math.max(1, parseInt(data.stars, 10) || 5)), count = trip.rating_count || 0;
            trip.rating = Math.round((((trip.rating || 5.0) * count + stars) / (count + 1)) * 10) / 10;
            trip.rating_count = count + 1;
            if (db.subscribers[trip.sub_id]) {
                db.subscribers[trip.sub_id].rating = trip.rating;
                db.subscribers[trip.sub_id].rating_count = trip.rating_count;
            }
            saveDB();
            return sendJson(res, 200, { message: 'تقييم السائق الآن: ⭐ ' + trip.rating });
        }

        if (req.method === 'POST' && pathname === '/api/trips/book') {
            const trip = db.trips.find(function(t) { return Number(t.id) === Number(data.trip_id); });
            if (!trip) return sendJson(res, 400, { error: 'الرحلة غير موجودة' });
            if (data.booking_type === 'seat' && trip.available_seats <= 0) return sendJson(res, 400, { error: 'اكتملت المقاعد' });

            const customerPhone = normalizePhone(data.customer_phone);
            const customerName = cleanText(data.customer_name, 80);
            const nationalId = cleanText(data.national_id, 30);
            if (!customerPhone || !customerName) return sendJson(res, 400, { error: 'يرجى إدخال اسم الراكب ورقم هاتفه' });

            const isPaidShamCash = data.pay_method === 'shamcash';
            let cleanRef = '';
            if (isPaidShamCash) {
                cleanRef = cleanText(data.tx_reference, 60).toUpperCase();
                if (!cleanRef) return sendJson(res, 400, { error: 'يرجى إدخال رقم إشعار شام كاش' });
                if (db.used_transactions.includes(cleanRef)) return sendJson(res, 400, { error: 'رقم الإشعار مستخدم مسبقاً!' });
                db.used_transactions.push(cleanRef);
            }

            let finalPrice = trip.base_price, bookingLabel = 'مقعد راكب';
            if (data.booking_type === 'light_parcel') { finalPrice = trip.light_parcel_price; bookingLabel = 'أمانة خفيفة'; }
            else if (data.booking_type === 'heavy_parcel') {
                const kg = Math.max(1, parseFloat(data.weight_kg) || 1);
                finalPrice = trip.price_per_kg * kg;
                bookingLabel = 'شحن (' + kg + ' كغ)';
            }

            const promoKey = cleanText(data.promo_code, 30).toUpperCase();
            if (promoKey && promoCodes[promoKey]) finalPrice = Math.round(finalPrice * (1 - promoCodes[promoKey]));
            if (data.booking_type === 'seat') trip.available_seats--;

            const rec = {
                booking_id: Date.now(),
                trip_id: trip.id,
                sub_id: trip.sub_id,
                origin: trip.origin,
                destination: trip.destination,
                departure_time: trip.departure_time,
                driver_name: trip.driver_name,
                driver_phone: trip.driver_phone,
                customer_name: customerName,
                national_id: nationalId,
                customer_phone: customerPhone,
                lat: cleanText(data.lat, 30),
                lng: cleanText(data.lng, 30),
                location_url: cleanText(data.location_url, 250),
                location_note: cleanText(data.location_note, 150),
                type: bookingLabel,
                amount: finalPrice,
                is_paid: false,
                pay_method: isPaidShamCash ? 'shamcash' : 'cash',
                tx_reference: cleanRef,
                payment_status: isPaidShamCash
                    ? '⏳ بانتظار تأكيد سحب شام كاش (' + cleanRef + ')'
                    : '❌ لم يتم الدفع بعد (كاش عند الوصول / المكتب)',
                trip_alert: '',
                alert_ack: false
            };
            db.bookings.push(rec);
            saveDB();

            pushSseEvent(sseClients.drivers, String(trip.sub_id), 'new_booking', {
                booking_id: rec.booking_id,
                customer_name: rec.customer_name,
                pay_method: rec.pay_method,
                tx_reference: cleanRef,
                message: isPaidShamCash
                    ? '💰 حوالة شام كاش جديدة برقم (' + cleanRef + ') من ' + customerName + ' — يرجى سحب المبلغ وتأكيد الاستلام!'
                    : '💵 حجز جديد (دفع كاش عند الوصول) من ' + customerName
            });

            syncToGoogleDrive({
                action: 'حجز_جديد',
                driver: trip.driver_name,
                customer_name: rec.customer_name,
                national_id: nationalId,
                customer_phone: customerPhone,
                type: bookingLabel,
                amount: finalPrice,
                tx_reference: cleanRef || 'كاش'
            });

            return sendJson(res, 200, {
                status: 'تم تأكيد الحجز بنجاح',
                booking_id: rec.booking_id,
                driver_name: trip.driver_name,
                driver_phone: trip.driver_phone,
                payment_info: rec.payment_status,
                final_price: finalPrice
            });
        }

        if (req.method === 'POST' && pathname === '/api/orders/add') {
            const customerName = cleanText(data.customer_name, 80);
            const customerPhone = normalizePhone(data.customer_phone);
            const details = cleanText(data.details, 500);
            if (!customerName || !customerPhone || !details) {
                return sendJson(res, 400, { error: 'يرجى إدخال الاسم ورقم الهاتف والتفاصيل' });
            }

            const isShamCash = data.pay_method === 'shamcash';
            const txRef = isShamCash ? cleanText(data.tx_reference, 60).toUpperCase() : '';

            db.service_orders.unshift({
                id: Date.now(),
                sector: cleanText(data.sector || 'home', 40),
                provider_category: cleanText(data.provider_category || 'all', 40),
                target_sub_id: data.target_sub_id ? Number(data.target_sub_id) : null,
                province: cleanText(data.province || 'دمشق', 40),
                area: cleanText(data.area, 60),
                truck_type: cleanText(data.truck_type, 60),
                approx_weight: cleanText(data.approx_weight, 40),
                pickup_point: cleanText(data.pickup_point, 150),
                lat: cleanText(data.lat, 30),
                lng: cleanText(data.lng, 30),
                customer_name: customerName,
                customer_phone: customerPhone,
                details: details,
                delivery_fee: Math.max(0, parseFloat(data.delivery_fee) || 0),
                pay_method: isShamCash ? 'shamcash' : 'cash',
                tx_reference: txRef,
                is_paid: false,
                payment_status: isShamCash
                    ? '⏳ بانتظار تأكيد شام كاش (' + txRef + ')'
                    : '❌ لم يتم الدفع بعد (كاش)',
                status: 'pending',
                provider_name: '',
                provider_phone: '',
                invoice_image: '',
                created_at: new Date().toISOString()
            });
            saveDB();
            return sendJson(res, 201, { message: 'تم إرسال طلبك بنجاح!' });
        }

        if (req.method === 'POST' && pathname === '/api/orders/accept') {
            const sub = db.subscribers[parseInt(data.sub_id, 10)];
            if (!sub || !isSubscriptionValid(sub) || normalizePhone(sub.phone) !== normalizePhone(data.phone)) {
                return sendJson(res, 403, { error: 'معرف المشترك أو رقم الهاتف غير صحيح أو الاشتراك منتهي.' });
            }
            const order = db.service_orders.find(function(o) { return Number(o.id) === Number(data.order_id); });
            if (!order) return sendJson(res, 404, { error: 'الطلب غير موجود' });
            if (order.status === 'accepted') return sendJson(res, 400, { error: 'تم استلام الطلب مسبقاً' });

            order.status = 'accepted';
            order.provider_sub_id = sub.sub_id;
            order.provider_name = sub.name;
            order.provider_phone = sub.phone;
            saveDB();
            return sendJson(res, 200, { message: 'تم حجز الطلب باسمك بنجاح!' });
        }

        if (req.method === 'POST' && pathname === '/api/orders/invoice') {
            const sub = db.subscribers[parseInt(data.sub_id, 10)];
            if (!sub || normalizePhone(sub.phone) !== normalizePhone(data.phone)) {
                return sendJson(res, 403, { error: 'فشل التحقق من هوية مزود الخدمة.' });
            }
            const order = db.service_orders.find(function(o) { return Number(o.id) === Number(data.order_id); });
            if (!order) return sendJson(res, 404, { error: 'الطلب غير موجود' });

            const img = String(data.invoice_image || '');
            if (!img.startsWith('data:image/')) {
                return sendJson(res, 400, { error: 'يرجى التقاط صورة فاتورة صالحة.' });
            }
            if (img.length > 2.5 * 1024 * 1024) {
                return sendJson(res, 400, { error: 'حجم الصورة كبير جداً، يرجى تقليل الدقة.' });
            }

            order.invoice_image = img;
            order.invoice_sent_at = new Date().toISOString();
            if (!order.provider_name) {
                order.provider_name = sub.name;
                order.provider_phone = sub.phone;
                order.status = 'accepted';
            }
            saveDB();
            return sendJson(res, 200, { message: '📷 تم إرسال صورة الفاتورة فوراً إلى طالب الخدمة!' });
        }

        if (req.method === 'POST' && pathname === '/api/orders/delete') {
            const before = db.service_orders.length;
            db.service_orders = db.service_orders.filter(function(o) { return Number(o.id) !== Number(data.order_id); });
            if (db.service_orders.length === before) return sendJson(res, 404, { error: 'الطلب غير موجود' });
            saveDB();
            return sendJson(res, 200, { message: 'تم حذف الطلب بنجاح' });
        }

        if (req.method === 'POST' && pathname === '/api/payment/confirm') {
            const targetType = data.target_type || 'booking';
            if (targetType === 'booking') {
                const booking = db.bookings.find(function(b) { return Number(b.booking_id) === Number(data.id); });
                if (!booking) return sendJson(res, 404, { error: 'الحجز غير موجود' });
                booking.is_paid = true;
                booking.payment_status = booking.pay_method === 'shamcash'
                    ? '✅ مدفوع (واصل عبر شام كاش)'
                    : '✅ مدفوع (تم القبض كاش)';
                saveDB();
                return sendJson(res, 200, { message: '✅ تم تأكيد استلام المبلغ وتحديث حالة الراكب إلى مدفوع!' });
            } else {
                const order = db.service_orders.find(function(o) { return Number(o.id) === Number(data.id); });
                if (!order) return sendJson(res, 404, { error: 'الطلب غير موجود' });
                order.is_paid = true;
                order.payment_status = order.pay_method === 'shamcash'
                    ? '✅ مدفوع (واصل عبر شام كاش)'
                    : '✅ مدفوع (تم القبض كاش)';
                saveDB();
                return sendJson(res, 200, { message: '✅ تم تأكيد استلام المبلغ للطلب بنجاح!' });
            }
        }

        if (req.method === 'POST' && pathname === '/api/subscriber/activate-free-month') {
            const sub = db.subscribers[parseInt(data.sub_id, 10)];
            if (!sub || normalizePhone(sub.phone) !== normalizePhone(data.phone)) {
                return sendJson(res, 403, { error: 'بيانات التحقق غير صحيحة.' });
            }
            if ((sub.free_months_available || 0) <= 0) {
                return sendJson(res, 400, { error: 'لا يوجد رصيد أشهر مجانية متاح حالياً في حسابك.' });
            }
            const currentExp = sub.expires_at ? new Date(sub.expires_at).getTime() : Date.now();
            const baseTime = Math.max(Date.now(), currentExp);
            sub.expires_at = new Date(baseTime + 30 * 24 * 60 * 60 * 1000).toISOString();
            sub.free_months_available -= 1;
            sub.free_months_used_year = (sub.free_months_used_year || 0) + 1;
            sub.is_active = true;
            saveDB();
            return sendJson(res, 200, { message: '🎁 تم تفعيل شهرك المجاني (30 يوماً) بنجاح!', expires_at: sub.expires_at });
        }

        if (req.method === 'POST' && pathname === '/api/garage/manifest') {
            const plate = cleanText(data.vehicle_plate, 30);
            const tripId = Number(data.trip_id);
            const trip = db.trips.find(function(t) {
                return (tripId && Number(t.id) === tripId) || (plate && t.vehicle_plate && t.vehicle_plate.includes(plate));
            });
            if (!trip) return sendJson(res, 404, { error: 'لا توجد رحلة مطابقة لرقم اللوحة المدخل.' });

            const passengers = db.bookings
                .filter(function(b) { return Number(b.trip_id) === Number(trip.id); })
                .map(function(b, idx) {
                    return {
                        num: idx + 1,
                        name: b.customer_name,
                        national_id: b.national_id || 'غير مدخل',
                        phone: b.customer_phone,
                        payment_status: b.payment_status
                    };
                });

            return sendJson(res, 200, { trip: trip, passengers: passengers, total: passengers.length });
        }

        if (req.method === 'POST' && pathname === '/api/garage/approve') {
            const officer = db.subscribers[parseInt(data.sub_id, 10)];
            if (!officer || officer.vehicle_category !== 'garage_security' || !officer.is_active) {
                return sendJson(res, 403, { error: 'هذا الحساب غير مفعل كأمن كراج.' });
            }
            const trip = db.trips.find(function(t) { return Number(t.id) === Number(data.trip_id); });
            if (!trip) return sendJson(res, 404, { error: 'الرحلة غير موجودة.' });

            trip.garage_approved = true;
            trip.garage_approved_at = new Date().toISOString();
            saveDB();
            return sendJson(res, 200, { message: '🛡️ تم تدقيق واعتماد كشف الركاب من أمن الكراج بنجاح.' });
        }

        if (req.method === 'POST' && pathname === '/api/admin/verify-garage') {
            if (String(data.admin_pass || '') !== ADMIN_PASS) {
                return sendJson(res, 403, { error: 'كلمة مرور الإدارة غير صحيحة.' });
            }
            const officer = db.subscribers[parseInt(data.sub_id, 10)];
            if (!officer) return sendJson(res, 404, { error: 'الحساب غير موجود.' });
            officer.is_active = true;
            officer.is_verified = true;
            saveDB();
            return sendJson(res, 200, { message: '✅ تم تفعيل حساب أمن الكراج المجاني بنجاح.' });
        }

        if (req.method === 'GET' && pathname === '/api/providers/available') {
            const userLat = reqUrl.searchParams.get('lat');
            const userLng = reqUrl.searchParams.get('lng');
            const province = cleanText(reqUrl.searchParams.get('province') || reqUrl.searchParams.get('city'), 40);
            const area = cleanText(reqUrl.searchParams.get('area'), 60);
            const specialty = cleanText(reqUrl.searchParams.get('specialty'), 60);

            const available = Object.values(db.subscribers)
                .filter(function(s) {
                    if (!isSubscriptionValid(s) || s.is_online === false) return false;
                    if (s.vehicle_category === 'garage_security') return false;
                    if (province && s.province && !s.province.includes(province)) return false;
                    if (area && s.area && !s.area.includes(area)) return false;
                    if (specialty) {
                        const match = (s.sub_specialty && s.sub_specialty.includes(specialty)) ||
                                      (s.name && s.name.includes(specialty)) ||
                                      (s.provider_category && s.provider_category.includes(specialty));
                        if (!match) return false;
                    }
                    return true;
                })
                .map(function(s) {
                    const dist = (userLat && userLng && s.lat && s.lng) ? calcDistanceKm(userLat, userLng, s.lat, s.lng) : null;
                    return { ...s, distance_km: dist };
                })
                .sort(function(a, b) {
                    if (a.distance_km === null) return 1;
                    if (b.distance_km === null) return -1;
                    return a.distance_km - b.distance_km;
                });

            return sendJson(res, 200, { success: true, providers: available });
        }

        return sendJson(res, 404, { error: 'Not found' });
    });
});

const PORT = process.env.PORT || 8080;
server.listen(PORT, function() {
    console.log('🚀 سيرفر أبشروا (Faradoramastech) يعمل بأمان على المنفذ: ' + PORT);
});

