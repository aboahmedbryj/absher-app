package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"sync"
)

// نسبة عمولة الشركة (10%) - يمكن تعديلها بسهولة
const AppCommissionRate = 0.10

// هيكل بيانات الكابتن ومحفظته
type DriverWallet struct {
	DriverID   int     `json:"driver_id"`
	DriverName string  `json:"driver_name"`
	Balance    float64 `json:"balance"` // الرصيد المشحون مسبقاً
}

// هيكل بيانات الرحلة
type Trip struct {
	ID             int     `json:"id"`
	DriverID       int     `json:"driver_id"`
	DriverName     string  `json:"driver_name"`
	Origin         string  `json:"origin"`
	Destination    string  `json:"destination"`
	AvailableSeats int     `json:"available_seats"`
	BasePrice      float64 `json:"base_price"` // السعر الأساسي للمقعد
	AcceptsParcels bool    `json:"accepts_parcels"`
}

// طلب حجز جديد مع إمكانية إضافة كود خصم
type BookingRequest struct {
	TripID      int    `json:"trip_id"`
	CustomerName string `json:"customer_name"`
	BookingType string `json:"booking_type"` // "seat" أو "parcel"
	PromoCode   string `json:"promo_code"`   // كود خصم اختياري
}

// مخزن البيانات المحلي للتجربة على اللابتوب
var (
	wallets = map[int]*DriverWallet{
		101: {DriverID: 101, DriverName: "أبو أحمد العلي", Balance: 50000}, // رصيد تجريبي 50 ألف
	}

	trips = []Trip{
		{ID: 1, DriverID: 101, DriverName: "أبو أحمد العلي", Origin: "دير الزور", Destination: "دمشق", AvailableSeats: 3, BasePrice: 150000, AcceptsParcels: true},
	}

	// أكواد الخصم الترويجية المتاحة
	promoCodes = map[string]float64{
		"ABSHER10": 0.10, // خصم 10% للعميل
		"WELCOME":  0.15, // خصم 15% لأول رحلة
	}

	mutex  sync.Mutex
	nextID = 2
)

// 1. جلب الرحلات المتاحة
func getTripsHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	mutex.Lock()
	defer mutex.Unlock()
	json.NewEncoder(w).Encode(trips)
}

// 2. شحن محفظة الكابتن (عبر الإدارة أو الوكلاء)
func topupWalletHandler(w http.ResponseWriter, r *http.Request) {
	var req struct {
		DriverID int     `json:"driver_id"`
		Amount   float64 `json:"amount"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "بيانات غير صحيحة", http.StatusBadRequest)
		return
	}

	mutex.Lock()
	defer mutex.Unlock()

	wallet, exists := wallets[req.DriverID]
	if !exists {
		http.Error(w, "الكابتن غير موجود", http.StatusNotFound)
		return
	}

	wallet.Balance += req.Amount
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"message":     "تم شحن المحفظة بنجاح",
		"new_balance": wallet.Balance,
	})
}

// 3. تنفيذ الحجز وحساب التسعير والخصومات واقتطاع العمولة تلقائياً
func bookTripHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req BookingRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "خطأ في قراءة الطلب", http.StatusBadRequest)
		return
	}

	mutex.Lock()
	defer mutex.Unlock()

	// البحث عن الرحلة
	var selectedTrip *Trip
	for i := range trips {
		if trips[i].ID == req.TripID {
			selectedTrip = &trips[i]
			break
		}
	}

	if selectedTrip == nil || selectedTrip.AvailableSeats <= 0 {
		http.Error(w, "الرحلة غير متاحة أو اكتملت المقاعد", http.StatusBadRequest)
		return
	}

	// حساب السعر الأساسي (الطرد يكلف 50% من سعر المقعد كمثال)
	finalPrice := selectedTrip.BasePrice
	if req.BookingType == "parcel" {
		finalPrice = selectedTrip.BasePrice * 0.50
	}

	// تطبيق كود الخصم إن وجد
	discountAmount := 0.0
	if discountRate, ok := promoCodes[req.PromoCode]; ok {
		discountAmount = finalPrice * discountRate
		finalPrice -= discountAmount
	}

	// حساب عمولة الشركة (10% من السعر الأساسي)
	companyCommission := selectedTrip.BasePrice * AppCommissionRate

	// التحقق من وجود رصيد كافٍ في محفظة الكابتن لتغطية العمولة
	driverWallet := wallets[selectedTrip.DriverID]
	if driverWallet.Balance < companyCommission {
		http.Error(w, "عذراً، محفظة الكابتن لا تكفي لتأكيد الحجز حالياً", http.StatusPaymentRequired)
		return
	}

	// خصم العمولة من محفظة الكابتن وتقليل المقاعد المتاحة
	driverWallet.Balance -= companyCommission
	if req.BookingType == "seat" {
		selectedTrip.AvailableSeats--
	}

	// إرسال الفاتورة النهائية للعميل والكابتن
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"status":             "تم تأكيد الحجز بنجاح",
		"customer_name":      req.CustomerName,
		"final_price_cash":   finalPrice,       // المبلغ الذي يدفعه العميل كاش للكابتن
		"discount_applied":   discountAmount,   // قيمة الخصم
		"company_commission": companyCommission, // العمولة التي دخلت حساب شركتك
		"driver_new_balance": driverWallet.Balance,
	})
}

func main() {
	http.HandleFunc("/api/trips", getTripsHandler)
	http.HandleFunc("/api/wallet/topup", topupWalletHandler)
	http.HandleFunc("/api/trips/book", bookTripHandler)

	port := ":8080"
	fmt.Println("====================================================")
	fmt.Println("🚀 سيرفر تطبيق أبشر المالي (Faradoramastech) يعمل الآن!")
	fmt.Println("💰 نظام المحفظة والخصومات والعمولات مُفعّل (10%)")
	fmt.Println("📡 الرابط المحلي: http://localhost" + port)
	fmt.Println("====================================================")

	log.Fatal(http.ListenAndServe(port, nil))
}
