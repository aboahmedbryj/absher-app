{
  "company_shamcash": {
    "account_id": "",
    "company_name": "Faradoramastech للتجارة والحلول الذكية",
    "qr_image": "",
    "exchange_rate": 150
  },
  "settings": {
    "max_moto_base_fee": 15,
    "max_moto_per_km": 5,
    "max_car_base_fee": 25,
    "max_car_per_km": 10
  },
  "subscribers": {},
  "trips": [],
  "bookings": [],
  "service_orders": [],
  "used_transactions": []
}
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const DB_FILE = 'database.json';
const GOOGLE_DRIVE_WEBHOOK = process.env.GOOGLE_DRIVE_WEBHOOK || '';
const ADMIN_PASS = process.env.ADMIN_PASS || 'faradora2026';

const SUB_FEES_SYP = {
    home: 100,
    moto: 150,
    home_maintenance: 180,
    private_car: 250,
    workshop: 400,
    wholesale_car: 450,
    tanker: 500,
    construction_office: 700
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
        const remainingPromo = Math.max(0, 500 - Object.keys(db.subscribers).length);

        const activeProviders = Object.values(db.subscribers)
            .filter(isSubscriptionValid)
            .map(function(s) {
                const dist = (userLat && userLng && s.lat && s.lng) ? calcDistanceKm(userLat, userLng, s.lat, s.lng) : null;
                return {
                    sub_id: s.sub_id,
                    name: s.name,
                    phone: s.phone,
                    province: s.province || 'دمشق',
                    address_detail: s.address_detail || '',
                    vehicle_category: s.vehicle_category,
                    provider_category: s.provider_category,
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
                provider_name: o.provider_name,
                provider_phone: o.provider_phone,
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

    if (req.method === 'GET' && pathname === '/api/bookings') {
        const p = normalizePhone(reqUrl.searchParams.get('phone'));
        const t = Number(reqUrl.searchParams.get('trip_id'));
        const s = Number(reqUrl.searchParams.get('sub_id'));
        const driverPhone = normalizePhone(reqUrl.searchParams.get('driver_phone'));

        if (p) {
            const myBookings = db.bookings.filter(function(b) {
                return normalizePhone(b.customer_phone) === p;
            });
            return sendJson(res, 200, myBookings);
        }

        if (Number.isInteger(s) && s > 0 && driverPhone) {
            const sub = db.subscribers[s];
            if (!sub || normalizePhone(sub.phone) !== driverPhone) {
                return sendJson(res, 403, { error: 'بيانات التحقق للسائق غير صحيحة.' });
            }
            let list = db.bookings.filter(function(b) { return Number(b.sub_id) === s; });
            if (Number.isInteger(t) && t > 0) {
                list = list.filter(function(b) { return Number(b.trip_id) === t; });
            }
            return sendJson(res, 200, list);
        }

        return sendJson(res, 403, { error: 'يرجى إدخال رقم هاتفك لعرض حجوزاتك الخاصة فقط.' });
    }

    if (req.method === 'GET' && pathname === '/api/events') {
        const p = normalizePhone(reqUrl.searchParams.get('phone'));
        const s = reqUrl.searchParams.get('sub_id') ? String(Number(reqUrl.searchParams.get('sub_id'))) : '';
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive' });
        res.write(': connected\n\n');
        if (p) addSseClient(sseClients.passengers, p, res);
        if (s) addSseClient(sseClients.drivers, s, res);
        const ka = setInterval(function() { try { res.write(': ping\n\n'); } catch (e) {} }, 25000);
        req.on('close', function() {
            clearInterval(ka);
            if (p) removeSseClient(sseClients.passengers, p, res);
            if (s) removeSseClient(sseClients.drivers, s, res);
        });
        return;
    }

    let body = '';
    req.on('data', function(chunk) {
        body += chunk;
        if (body.length > 6 * 1024 * 1024) req.destroy();
    });

    req.on('end', function() {
        let data = {};
        if (body) {
            try { data = JSON.parse(body); }
            catch (e) { return sendJson(res, 400, { error: 'صيغة البيانات غير صالحة' }); }
        }

        if (req.method === 'POST' && pathname === '/api/company/qr') {
            if (String(data.admin_pass || '') !== ADMIN_PASS) {
                return sendJson(res, 403, { error: 'كلمة مرور الإدارة غير صحيحة.' });
            }
            if (data.account_id !== undefined) db.company_shamcash.account_id = cleanText(data.account_id, 100);
            if (data.qr_image) db.company_shamcash.qr_image = data.qr_image;
            if (data.exchange_rate && parseFloat(data.exchange_rate) > 0) db.company_shamcash.exchange_rate = parseFloat(data.exchange_rate);
            if (data.max_moto_base_fee !== undefined) db.settings.max_moto_base_fee = Math.max(1, parseFloat(data.max_moto_base_fee) || 15);
            if (data.max_moto_per_km !== undefined) db.settings.max_moto_per_km = Math.max(1, parseFloat(data.max_moto_per_km) || 5);
            if (data.max_car_base_fee !== undefined) db.settings.max_car_base_fee = Math.max(1, parseFloat(data.max_car_base_fee) || 25);
            if (data.max_car_per_km !== undefined) db.settings.max_car_per_km = Math.max(1, parseFloat(data.max_car_per_km) || 10);
            saveDB();
            return sendJson(res, 200, { message: 'تم تحديث إعدادات الشركة وسقوف التسعير بنجاح!' });
        }

        if (req.method === 'POST' && pathname === '/api/subscribe') {
            if (!data.accepted_terms) {
                return sendJson(res, 400, { error: 'يجب الموافقة على شروط الاستخدام وسياسة الخصوصية أولاً.' });
            }
            const name = cleanText(data.name, 100);
            const phone = normalizePhone(data.phone);
            if (!name || !phone) return sendJson(res, 400, { error: 'يرجى إدخال الاسم الكامل ورقم الهاتف' });

            const isFreeTrial = data.plan_mode === 'free21';
            const cleanTx = isFreeTrial ? ('FREE21_' + Date.now()) : cleanText(data.tx_id, 60).toUpperCase();
            if (!isFreeTrial) {
                if (!cleanTx) return sendJson(res, 400, { error: 'يرجى إدخال رقم إشعار تحويل شام كاش' });
                if (db.used_transactions.includes(cleanTx)) return sendJson(res, 400, { error: 'رقم إشعار شام كاش مستخدم مسبقاً!' });
                db.used_transactions.push(cleanTx);
            }

            const isTop500 = Object.keys(db.subscribers).length < 500;
            const newId = data.sub_id && db.subscribers[parseInt(data.sub_id, 10)]
                ? parseInt(data.sub_id, 10)
                : (Math.floor(Math.random() * 80000) + 10000);

            const category = cleanText(data.vehicle_category || 'home', 50);
            const providerCat = cleanText(data.provider_category || 'gas_cylinder', 50);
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
            const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();

            let deliveryBase = Math.max(0, parseFloat(data.delivery_base_fee) || 0);
            let deliveryPerKm = Math.max(0, parseFloat(data.delivery_per_km) || 0);
            if (category === 'moto') {
