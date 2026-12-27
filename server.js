const http = require('http');
const https = require('https');
const fs = require('fs');

const DB_FILE = 'database.json';
const GOOGLE_DRIVE_WEBHOOK = "https://google.com";
const FEES = { car: 250000, microbus: 325000, bus: 400000 };

let db = {
    company_shamcash: {
        account_id: "0999-888-777",
        company_name: "Faradoramastech للتجارة والحلول الذكية",
        qr_image: ""
    },
    subscribers: {
        101: { sub_id: 101, subscriber_type: "فرد", name: "أبو أحمد العلي", national_id: "08010000111", phone: "0933111222", vehicle_category: "car", vehicles_count: 1, shamcash_account: "0933-111-222", qr_image: "", is_active: true, tx_id: "INIT101" }
    },
    trips: [
        { id: 1, sub_id: 101, driver_name: "أبو أحمد العلي", driver_phone: "0933111222", shamcash_account: "0933-111-222", qr_image: "", vehicle_type: "سيارة خاصة", origin: "دير الزور", destination: "دمشق", available_seats: 3, base_price: 150000, light_parcel_price: 50000, price_per_kg: 10000, rating: 5.0, rating_count: 1 }
    ],
    bookings: [],
    used_transactions: ["INIT101"]
};

if (fs.existsSync(DB_FILE)) {
    try {
        const loaded = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
        if (loaded.company_shamcash) db = loaded;
    } catch (e) {}
}

function saveDB() {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

function syncToGoogleDrive(payload) {
    try {
        const postData = JSON.stringify(payload);
        const urlObj = new URL(GOOGLE_DRIVE_WEBHOOK);
        const options = {
            hostname: urlObj.hostname,
            path: urlObj.pathname,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData)
            }
        };
        const req = https.request(options, function(res) {
            if (res.statusCode === 302 && res.headers.location) {
                https.get(res.headers.location);
            }
        });
        req.on('error', function() {});
        req.write(postData);
        req.end();
    } catch (e) {}
}

const promoCodes = { "ABSHER10": 0.10, "WELCOME": 0.15 };

const server = http.createServer(function(req, res) {
    if (req.method === 'GET' && req.url === '/') {
        fs.readFile('index.html', function(err, content) {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(err ? 'يرجى وضع ملف index.html' : content);
        });
        return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    if (req.method === 'GET' && req.url === '/api/init') {
        res.writeHead(200);
        return res.end(JSON.stringify({ company: db.company_shamcash, trips: db.trips }));
    }

    if (req.method === 'GET' && req.url === '/api/bookings') {
        res.writeHead(200);
        return res.end(JSON.stringify(db.bookings));
    }
    let body = '';
    req.on('data', function(chunk) { body += chunk; });
    req.on('end', function() {
        const data = body ? JSON.parse(body) : {};

        if (req.method === 'POST' && req.url === '/api/company/qr') {
            if (data.account_id) db.company_shamcash.account_id = data.account_id;
            if (data.qr_image) db.company_shamcash.qr_image = data.qr_image;
            saveDB();
            res.writeHead(200);
            return res.end(JSON.stringify({ message: "تم تحديث وحفظ باركود شام كاش للشركة بنجاح!" }));
        }

        if (req.method === 'POST' && req.url === '/api/subscribe') {
            if (!data.name || !data.national_id || !data.phone || !data.tx_id) {
                res.writeHead(400);
                return res.end(JSON.stringify({ error: "يرجى إدخال الاسم، الرقم الوطني/السجل، رقم الهاتف، ورقم عملية شام كاش" }));
            }
            const cleanTx = data.tx_id.trim().toUpperCase();
            if (db.used_transactions.includes(cleanTx)) {
                res.writeHead(400);
                return res.end(JSON.stringify({ error: "رقم إشعار شام كاش هذا مستخدم مسبقاً!" }));
            }
            const newId = data.sub_id ? parseInt(data.sub_id) : (Math.floor(Math.random() * 800) + 105);
            const count = parseInt(data.vehicles_count) || 1;
            const totalPaid = (FEES[data.vehicle_category] || FEES.car) * count;

            db.used_transactions.push(cleanTx);
            db.subscribers[newId] = {
                sub_id: newId,
                subscriber_type: data.subscriber_type || "فرد",
                name: data.name,
                national_id: data.national_id,
                phone: data.phone,
                vehicle_category: data.vehicle_category,
                vehicles_count: count,
                shamcash_account: data.shamcash_account || data.phone,
                qr_image: data.qr_image || "",
                tx_id: cleanTx,
                total_paid: totalPaid,
                is_active: true
            };
            saveDB();
            syncToGoogleDrive({ action: "اشتراك_جديد", sub_id: newId, name: data.name, national_id: data.national_id, phone: data.phone, tx_id: cleanTx, total_paid: totalPaid });

            res.writeHead(200);
            return res.end(JSON.stringify({
                message: "تم توثيق وتفعيل اشتراك (" + data.name + ") بنجاح! رقم معرفك للدخول هو: " + newId,
                assigned_id: newId,
                total_paid: totalPaid
            }));
        }

        if (req.method === 'POST' && req.url === '/api/trips/add') {
            const sub = db.subscribers[parseInt(data.sub_id)];
            if (!sub || !sub.is_active) {
                res.writeHead(403);
                return res.end(JSON.stringify({ error: "رقم المعرف غير مشترك. يرجى الاشتراك أولاً أو التأكد من الرقم." }));
            }
            if (data.qr_image) sub.qr_image = data.qr_image;
            db.trips.push({
                id: db.trips.length + 1,
                sub_id: sub.sub_id,
                driver_name: sub.name,
                driver_phone: sub.phone,
                shamcash_account: sub.shamcash_account,
                qr_image: sub.qr_image,
                vehicle_type: data.vehicle_type,
                origin: data.origin,
                destination: data.destination,
                available_seats: parseInt(data.available_seats) || 3,
                base_price: parseFloat(data.base_price) || 100000,
                light_parcel_price: parseFloat(data.light_parcel_price) || 50000,
                price_per_kg: parseFloat(data.price_per_kg) || 10000,
                rating: 5.0,
                rating_count: 0
            });
            saveDB();
            res.writeHead(201);
            return res.end(JSON.stringify({ message: "تم نشر رحلتك وحفظها بنجاح!" }));
        }

        if (req.method === 'POST' && req.url === '/api/trips/rate') {
            const trip = db.trips.find(function(t) { return t.id === parseInt(data.trip_id); });
            if (!trip) {
                res.writeHead(404);
                return res.end(JSON.stringify({ error: "الرحلة غير موجودة" }));
            }
            const stars = parseInt(data.stars) || 5;
            const currentRating = trip.rating || 5.0;
            const currentCount = trip.rating_count || 0;
            const newCount = currentCount + 1;
            const newAvg = ((currentRating * currentCount) + stars) / newCount;

            trip.rating = Math.round(newAvg * 10) / 10;
            trip.rating_count = newCount;
            saveDB();

            res.writeHead(200);
            return res.end(JSON.stringify({
                message: "شكراً لتقييمك! أصبح تقييم السائق الآن: ⭐ " + trip.rating
            }));
        }
        if (req.method === 'POST' && req.url === '/api/trips/book') {
            const trip = db.trips.find(function(t) { return t.id === parseInt(data.trip_id); });
            if (!trip) {
                res.writeHead(400);
                return res.end(JSON.stringify({ error: "الرحلة غير موجودة" }));
            }
            if (data.booking_type === 'seat' && trip.available_seats <= 0) {
                res.writeHead(400);
                return res.end(JSON.stringify({ error: "اكتملت المقاعد في هذه الرحلة" }));
            }
            if (!data.customer_phone) {
                res.writeHead(400);
                return res.end(JSON.stringify({ error: "يرجى إدخال رقم هاتف الراكب للتواصل" }));
            }

            const isPaidShamCash = data.pay_method === 'shamcash';
            if (isPaidShamCash) {
                if (!data.tx_reference) {
                    res.writeHead(400);
                    return res.end(JSON.stringify({ error: "يرجى إدخال رقم إشعار شام كاش" }));
                }
                const cleanRef = data.tx_reference.trim().toUpperCase();
                if (db.used_transactions.includes(cleanRef)) {
                    res.writeHead(400);
                    return res.end(JSON.stringify({ error: "رقم الإشعار مستخدم مسبقاً!" }));
                }
                db.used_transactions.push(cleanRef);
            }

            let finalPrice = trip.base_price;
            let bookingLabel = "مقعد راكب";
            if (data.booking_type === 'light_parcel') {
                finalPrice = trip.light_parcel_price;
                bookingLabel = "أمانة خفيفة";
            } else if (data.booking_type === 'heavy_parcel') {
                const kg = parseFloat(data.weight_kg) || 1;
                finalPrice = trip.price_per_kg * kg;
                bookingLabel = "شحن (" + kg + " كغ)";
            }

            if (data.promo_code && promoCodes[data.promo_code]) {
                finalPrice -= finalPrice * promoCodes[data.promo_code];
            }
            if (data.booking_type === 'seat') {
                trip.available_seats--;
            }

            const bookingRecord = {
                booking_id: db.bookings.length + 1,
                sub_id: trip.sub_id,
                customer_name: data.customer_name,
                customer_phone: data.customer_phone,
                type: bookingLabel,
                amount: finalPrice,
                is_paid: isPaidShamCash,
                payment_status: isPaidShamCash ? "✅ مدفوع شام كاش (" + data.tx_reference + ")" : "💵 كاش عند الركوب"
            };
            db.bookings.push(bookingRecord);
            saveDB();
            syncToGoogleDrive({
                action: "حجز_جديد",
                driver: trip.driver_name,
                customer_name: data.customer_name,
                customer_phone: data.customer_phone,
                type: bookingLabel,
                amount: finalPrice,
                tx_reference: data.tx_reference || "كاش"
            });

            res.writeHead(200);
            return res.end(JSON.stringify({
                status: "تم تأكيد الحجز بنجاح",
                driver_name: trip.driver_name,
                driver_phone: trip.driver_phone,
                payment_info: isPaidShamCash ? "شام كاش (إشعار: " + data.tx_reference + ")" : "نقداً (كاش) للسائق",
                final_price: finalPrice
            }));
        }

        res.writeHead(404);
        res.end(JSON.stringify({ error: "Not found" }));
    });
});

const PORT = process.env.PORT || 8080;
server.listen(PORT, function() {
    console.log("🚀 سيرفر أبشر يعمل الآن على المنفذ: " + PORT);
});
