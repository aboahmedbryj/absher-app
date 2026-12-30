-- 1. إضافة حقل المدينة والسعر الاسترشادي لملف المزود
ALTER TABLE provider_profiles 
ADD COLUMN city VARCHAR(100) NOT NULL DEFAULT 'دمشق',
ADD COLUMN indicative_price DECIMAL(10, 2) NULL;

-- 2. تحديث قيد التصنيفات ليشمل مواد البناء والخدمات العامة
ALTER TABLE provider_profiles 
DROP CONSTRAINT provider_profiles_service_category_check;

ALTER TABLE provider_profiles 
ADD CONSTRAINT provider_profiles_service_category_check 
CHECK (service_category IN ('intercity_ride', 'delivery', 'maintenance', 'building_materials'));

-- 3. تسريع البحث عن المزودين المتاحين حسب المدينة والقسم (Index)
CREATE INDEX idx_available_providers 
ON provider_profiles (city, service_category, is_online);
