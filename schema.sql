-- 1. جدول المستخدمين (عملاء ومزودي خدمات)
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    phone_number VARCHAR(20) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) CHECK (role IN ('customer', 'provider', 'admin')) NOT NULL,
    is_verified BOOLEAN DEFAULT FALSE,
    wallet_balance DECIMAL(10, 2) DEFAULT 0.00,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. جدول ملفات مزودي الخدمات (مُحدّث بالمدينة، السعر الاسترشادي، ومواد البناء)
CREATE TABLE provider_profiles (
    provider_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    service_category VARCHAR(30) CHECK (service_category IN ('intercity_ride', 'delivery', 'maintenance', 'building_materials')) NOT NULL,
    sub_specialty VARCHAR(100),
    city VARCHAR(100) NOT NULL DEFAULT 'دمشق',
    indicative_price DECIMAL(10, 2) NULL,
    vehicle_plate VARCHAR(30),
    rating_avg DECIMAL(3, 2) DEFAULT 5.00,
    is_online BOOLEAN DEFAULT FALSE
);

-- فهرس لتسريع البحث عن المزودين المتاحين حسب المدينة والقسم
CREATE INDEX idx_available_providers 
ON provider_profiles (city, service_category, is_online);

-- 3. جدول رحلات النقل التشاركي بين المدن
CREATE TABLE intercity_trips (
    trip_id SERIAL PRIMARY KEY,
    driver_id INT REFERENCES users(id) ON DELETE CASCADE,
    origin_city VARCHAR(100) NOT NULL,
    destination_city VARCHAR(100) NOT NULL,
    departure_time TIMESTAMP NOT NULL,
    available_seats INT NOT NULL,
    accepts_parcels BOOLEAN DEFAULT TRUE,
    price_per_seat DECIMAL(10, 2) NOT NULL,
    status VARCHAR(20) DEFAULT 'scheduled'
);

-- 4. جدول الطلبات الموحد (مُحدّث ليشمل طلبات مواد البناء)
CREATE TABLE orders (
    order_id SERIAL PRIMARY KEY,
    customer_id INT REFERENCES users(id),
    provider_id INT REFERENCES users(id) NULL,
    trip_id INT REFERENCES intercity_trips(trip_id) NULL,
    order_type VARCHAR(30) CHECK (order_type IN ('seat_booking', 'parcel', 'groceries', 'maintenance', 'building_materials')) NOT NULL,
    pickup_location TEXT NOT NULL,
    dropoff_location TEXT NOT NULL,
    details_json JSONB,
    total_price DECIMAL(10, 2) NOT NULL,
    app_commission DECIMAL(10, 2) NOT NULL,
    status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. جدول الحركات المالية والمحفظة
CREATE TABLE wallet_transactions (
    transaction_id SERIAL PRIMARY KEY,
    user_id INT REFERENCES users(id),
    amount DECIMAL(10, 2) NOT NULL,
    type VARCHAR(30) CHECK (type IN ('topup', 'commission_deduction', 'refund')) NOT NULL,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
