const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const DB_FILE = 'database.json';
const GOOGLE_DRIVE_WEBHOOK = "https://google.com";

// أسعار الباقات بالدولار الأمريكي ($)
const USD_FEES = {
    home: 1,        // المنازل والعائلات (1$ = 150 ل.س جديدة)
    moto: 2,        // مندوب موتور (2$ = 300 ل.س جديدة)
    local_van: 5,   // سيارة داخلية / سرفيس / صهريج / غاز (5$ = 750 ل.س جديدة)
    truck_bus: 8,   // شاحنة مواد بناء / باص سفر (8$ = 1,200 ل.س جديدة)
    office: 15      // مكتب شحن / مقاولات / نقل (15$ = 2,250 ل.س جديدة)
};

let db = {
    company_shamcash: {
        account_id: "",
        company_name: "Faradoramastech للتجارة والحلول الذكية",
        qr_image: "",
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
                account_id: "",
                company_name: "Faradoramastech للتجارة والحلول الذكية",
                qr_image: "",
                exchange_rate: 150
            }, db.company_shamcash || {});
            if (!db.company_shamcash.exchange_rate) db.company_shamcash.exchange_rate = 150;
        }
    } catch (e) {
        console.error("تعذر قراءة database.json:", e.message);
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

const promoCodes = { "ABSHER10": 0.10, "WELCOME": 0.15, "ABSHIROU15": 0.15 };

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
        return sendJson(res, 200, db.bookings);
    }

    let body = '';
    req.on('data', function(chunk) {
        body += chunk;
        if (body.length > 5 * 1024 * 1024) {
            req.destroy();
        }
    });

    req.on('end', function() {
        let data = {};
        if (body) {
            try {
                data = JSON.parse(body);
            } catch (e) {
                return sendJson(res, 400, { error: "صيغة JSON غير صالحة" });
            }
        }

        if (req.method === 'POST' && pathname === '/api/company/qr') {
            if (data.account_id) db.company_shamcash.account_id = data.account_id;
            if (data.qr_image) db.company_shamcash.qr_image = data.qr_image;
            if (data.exchange_rate && parseFloat(data.exchange_rate) > 0) {
                db.company_shamcash.exchange_rate = parseFloat(data.exchange_rate);
            }
            saveDB();
            return sendJson(res, 200, { message: "تم تحديث إعدادات الشركة وسعر الصرف بنجاح!" });
        }

        if (req.method === 'POST' && pathname === '/api/subscribe') {
            if (!data.name || !data.phone) {
                return sendJson(res, 400, { error: "يرجى إدخال الاسم الكامل ورقم الهاتف" });
            }
            const isFreeTrial = (data.plan_mode === 'free21');
            const cleanTx = isFreeTrial ? ("FREE21_" + Date.now()) : (data.tx_id ? String(data.tx_id).trim().toUpperCase() : "");

            if (!isFreeTrial) {
                if (!cleanTx) {
                    return sendJson(res, 400, { error: "يرجى إدخال رقم إشعار تحويل شام كاش للاشتراك المدفوع" });
                }
                if (db.used_transactions.includes(cleanTx)) {
                    return sendJson(res, 400, { error: "رقم إشعار شام كاش هذا مستخدم مسبقاً!" });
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
                subscriber_type: data.subscriber_type || "مشترك",
                name: data.name,
                national_id: data.national_id || "",
                phone: data.phone,
                vehicle_category: data.vehicle_category,
                vehicles_count: count,
                shamcash_account: data.shamcash_account || data.phone,
                qr_image: data.qr_image || "",
                tx_id: cleanTx,
                total_paid: totalPaid,
                duration_days: durationDays,
                promo_discount_15_3months: isTop500,
                is_active: true
            };
            saveDB();

            syncToGoogleDrive({
                action: isFreeTrial ? "تجربة_مجانية_21_يوم" : "اشتراك_جديد",
                sub_id: newId,
                category: data.vehicle_category,
                name: data.name,
                phone: data.phone,
                tx_id: cleanTx,
                total_paid: totalPaid
            });

            const bonusMsg = isTop500 ? " 🎉 ومبروك! أنت ضمن أول 500 مشترك وحصلت على خصم 15% لأول 3 اشتراكات." : "";
            return sendJson(res, 200, {
                message: "تم تفعيل حساب (" + data.name + ") لمدة " + durationDays + " يوماً! رقم معرفك الخاص: " + newId + bonusMsg,
                assigned_id: newId,
                total_paid: totalPaid
            });
        }

        if (req.method === 'POST' && pathname === '/api/trips/add') {
            const sub = db.subscribers[parseInt(data.sub_id, 10)];
            if (!sub || !sub.is_active) {
                return sendJson(res, 403, { error: "رقم المعرف غير مشترك. يرجى تفعيل الاشتراك أو التجربة المجانية أولاً." });
            }
            if (!data.departure_time) {
                return sendJson(res, 400, { error: "يرجى تحديد تاريخ وساعة انطلاق الرحلة" });
            }
            if (data.qr_image) sub.qr_image = data.qr_image;

            db.trips.push({
                id: Date.now(),
                sub_id: sub.sub_id,
                driver_name: sub.name,
                driver_phone: sub.phone,
                shamcash_account: sub.shamcash_account,
                qr_image: sub.qr_image,
                vehicle_type: data.vehicle_type,
                origin: data.origin,
                origin_detail: data.origin_detail || "",
                destination: data.destination,
                destination_detail: data.destination_detail || "",
                departure_time: data.departure_time,
                available_seats: parseInt(data.available_seats, 10) || 3,
                base_price: parseFloat(data.base_price) || 100,
                light_parcel_price: parseFloat(data.light_parcel_price) || 50,
                price_per_kg: parseFloat(data.price_per_kg) || 10,
                rating: 5.0,
                rating_count: 0,
                status_alert: ""
            });
            saveDB();
            return sendJson(res, 201, { message: "تم نشر رحلتك وحفظ نقطة الانطلاق والموعد بنجاح!" });
        }

        if (req.method === 'POST' && pathname === '/api/trips/notify') {
            const tripId = parseInt(data.trip_id, 10);
            const subId = parseInt(data.sub_id, 10);
            const trip = db.trips.find(function(t) { return t.id === tripId && t.sub_id === subId; });
            if (!trip) {
                return sendJson(res, 403, { error: "الرحلة غير موجودة أو لا تملك صلاحية تعديلها" });
            }

            trip.status_alert = "🚨 الكابتن جاهز الآن وبدأ التحرك! يرجى التوجه لنقطة الانطلاق.";
            let notifiedCount = 0;
            db.bookings.forEach(function(b) {
                if (Number(b.trip_id) === tripId) {
                    b.trip_alert = "🚨 مرحباً " + b.customer_name + "، كابتن رحلتك (" + trip.origin + " ⬅️ " + trip.destination + ") جاهز الآن للانطلاق! يرجى التواجد في نقطة الانطلاق.";
                    notifiedCount++;
                }
            });
            saveDB();
            return sendJson(res, 200, {
                message: "تم إرسال تنبيه الانطلاق الخاص حصرياً لركاب هذه الرحلة (" + notifiedCount + " راكب)!"
            });
        }

        if (req.method === 'POST' && pathname === '/api/trips/delete') {
            const tripId = parseInt(data.trip_id, 10);
            const subId = parseInt(data.sub_id, 10);
            const initialLen = db.trips.length;
            db.trips = db.trips.filter(function(t) { return !(t.id === tripId && t.sub_id === subId); });
            if (db.trips.length === initialLen) {
                return sendJson(res, 403, { error: "لا تملك صلاحية حذف هذه الرحلة أو أنها محذوفة مسبقاً" });
            }
            saveDB();
            return sendJson(res, 200, { message: "تم حذف الرحلة من القائمة بنجاح!" });
        }

        if (req.method === 'POST' && pathname === '/api/trips/rate') {
            const trip = db.trips.find(function(t) { return t.id === parseInt(data.trip_id, 10); });
            if (!trip) return sendJson(res, 404, { error: "الرحلة غير موجودة" });

            const stars = Math.min(5, Math.max(1, parseInt(data.stars, 10) || 5));
            const currentRating = trip.rating || 5.0;
            const currentCount = trip.rating_count || 0;
            const newCount = currentCount + 1;
            trip.rating = Math.round((((currentRating * currentCount) + stars) / newCount) * 10) / 10;
            trip.rating_count = newCount;
            saveDB();
            return sendJson(res, 200, { message: "شكراً لتقييمك! أصبح تقييم السائق الآن: ⭐ " + trip.rating });
        }

        if (req.method === 'POST' && pathname === '/api/trips/book') {
            const trip = db.trips.find(function(t) { return t.id === parseInt(data.trip_id, 10); });
            if (!trip) return sendJson(res, 400, { error: "الرحلة غير موجودة أو انتهى وقتها" });
            if (data.booking_type === 'seat' && trip.available_seats <= 0) {
                return sendJson(res, 400, { error: "اكتملت المقاعد" });
            }
            if (!data.customer_phone) {
                return sendJson(res, 400, { error: "يرجى إدخال رقم هاتف الراكب" });
            }

            const isPaidShamCash = data.pay_method === 'shamcash';
            let cleanRef = "";
            if (isPaidShamCash) {
                if (!data.tx_reference) return sendJson(res, 400, { error: "يرجى إدخال رقم إشعار شام كاش" });
                cleanRef = String(data.tx_reference).trim().toUpperCase();
                if (db.used_transactions.includes(cleanRef)) {
                    return sendJson(res, 400, { error: "رقم الإشعار مستخدم مسبقاً!" });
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

            const promoKey = data.promo_code ? String(data.promo_code).trim().toUpperCase() : "";
            if (promoKey && promoCodes[promoKey]) {
                finalPrice = finalPrice * (1 - promoCodes[promoKey]);
            }

            if (data.booking_type === 'seat') trip.available_seats--;

            db.bookings.push({
                booking_id: db.bookings.length + 1,
                trip_id: trip.id,
                sub_id: trip.sub_id,
                customer_name: data.customer_name,
                customer_phone: data.customer_phone,
                location_url: data.location_url || "",
                location_note: data.location_note || "",
                type: bookingLabel,
                amount: finalPrice,
                is_paid: isPaidShamCash,
                payment_status: isPaidShamCash ? "✅ مدفوع شام كاش (" + cleanRef + ")" : "💵 كاش عند الركوب"
            });
            saveDB();

            syncToGoogleDrive({
                action: "حجز_جديد",
                driver: trip.driver_name,
                customer_name: data.customer_name,
                customer_phone: data.customer_phone,
                type: bookingLabel,
                amount: finalPrice,
                tx_reference: cleanRef || "كاش"
            });

            return sendJson(res, 200, {
                status: "تم تأكيد الحجز بنجاح",
                driver_name: trip.driver_name,
                driver_phone: trip.driver_phone,
                payment_info: isPaidShamCash ? "شام كاش (إشعار: " + cleanRef + ")" : "نقداً (كاش) للسائق",
                final_price: finalPrice
            });
        }

        if (req.method === 'POST' && pathname === '/api/orders/add') {
            if (!data.customer_name || !data.customer_phone || !data.details) {
                return sendJson(res, 400, { error: "يرجى إدخال الاسم ورقم الهاتف وتفاصيل الطلب" });
            }
            const newOrder = {
                id: Date.now(),
                sector: data.sector || "home_services",
                category: data.category || "طلب عام",
                province: data.province || "دمشق",
                area: data.area || "",
                customer_name: data.customer_name,
                customer_phone: data.customer_phone,
                details: data.details,
                prescription_image: data.prescription_image || "",
                location_url: data.location_url || "",
                status: "pending",
                provider_name: "",
                provider_phone: ""
            };
            db.service_orders.unshift(newOrder);
            saveDB();
            return sendJson(res, 201, { message: "تم إرسال طلبك بنجاح! سيصل إشعار للمندوبين والموزعين في محافظتك فوراً." });
        }

        if (req.method === 'POST' && pathname === '/api/orders/accept') {
            const sub = db.subscribers[parseInt(data.sub_id, 10)];
            if (!sub || !sub.is_active) {
                return sendJson(res, 403, { error: "يجب إدخال رقم معرف مشترك فعّال لقبول الطلبات" });
            }
            const order = db.service_orders.find(function(o) { return o.id === parseInt(data.order_id, 10); });
            if (!order) return sendJson(res, 404, { error: "الطلب غير موجود" });
            if (order.status === "accepted") return sendJson(res, 400, { error: "تم استلام هذا الطلب مسبقاً من قبل مزود آخر" });

            order.status = "accepted";
            order.provider_name = sub.name;
            order.provider_phone = sub.phone;
            saveDB();
            return sendJson(res, 200, { message: "تم حجز الطلب باسمك! يمكنك الآن التواصل مع العميل والتوجه لموقعه." });
        }

        if (req.method === 'POST' && pathname === '/api/orders/delete') {
            const orderId = parseInt(data.order_id, 10);
            if (!Number.isInteger(orderId)) return sendJson(res, 400, { error: "معرف الطلب غير صالح" });

            const beforeLen = db.service_orders.length;
            db.service_orders = db.service_orders.filter(function(o) { return o.id !== orderId; });
            if (db.service_orders.length === beforeLen) {
                return sendJson(res, 404, { error: "الطلب غير موجود" });
            }
            saveDB();
            return sendJson(res, 200, { message: "تم حذف الطلب بنجاح" });
        }

        return sendJson(res, 404, { error: "Not found" });
    });
});

const PORT = process.env.PORT || 8080;
server.listen(PORT, function() {
    console.log("🚀 سيرفر أبشروا المتكامل يعمل الآن على المنفذ: " + PORT);
});
