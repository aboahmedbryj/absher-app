package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"sync"
)

const AppCommissionRate = 0.10

type DriverWallet struct {
	DriverID   int     `json:"driver_id"`
	DriverName string  `json:"driver_name"`
	Balance    float64 `json:"balance"`
}

type Trip struct {
	ID             int     `json:"id"`
	DriverID       int     `json:"driver_id"`
	DriverName     string  `json:"driver_name"`
	Origin         string  `json:"origin"`
	Destination    string  `json:"destination"`
	AvailableSeats int     `json:"available_seats"`
	BasePrice      float64 `json:"base_price"`
	AcceptsParcels bool    `json:"accepts_parcels"`
}

type BookingRequest struct {
	TripID       int    `json:"trip_id"`
	CustomerName string `json:"customer_name"`
	BookingType  string `json:"booking_type"`
	PromoCode    string `json:"promo_code"`
}

// مخزن بيانات نظيف تماماً للإنتاج المباشر (بدون أي أسماء أو رحلات وهمية)
var (
	wallets = map[int]*DriverWallet{}
	trips   = []Trip{}

	promoCodes = map[string]float64{
		"ABSHIROU15": 0.15,
		"ABSHER10":   0.10,
	}

	mutex  sync.Mutex
	nextID = 1
)

// 1. جلب الرحلات المتاحة
func getTripsHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	mutex.Lock()
	defer mutex.Unlock()
	json.NewEncoder(w).Encode(trips)
}

// 2. حذف رحلة يدوياً
func deleteTripHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req struct {
		TripID   int `json:"trip_id"`
		DriverID int `json:"driver_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "بيانات غير صحيحة", http.StatusBadRequest)
		return
	}

	mutex.Lock()
	defer mutex.Unlock()

	found := false
	updatedTrips := []Trip{}
	for _, t := range trips {
		if t.ID == req.TripID && (req.DriverID == 0 || t.DriverID == req.DriverID) {
			found = true
			continue
		}
		updatedTrips = append(updatedTrips, t)
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if !found {
		w.WriteHeader(http.StatusNotFound)
		json.NewEncoder(w).Encode(map[string]string{"error": "الرحلة غير موجودة أو تم حذفها مسبقاً"})
		return
	}

	trips = updatedTrips
	json.NewEncoder(w).Encode(map[string]string{"message": "تم حذف الرحلة بنجاح"})
}

// 3. شحن محفظة الكابتن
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

// 4. تنفيذ الحجز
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

	finalPrice := selectedTrip.BasePrice
	if req.BookingType == "parcel" {
		finalPrice = selectedTrip.BasePrice * 0.50
	}

	discountAmount := 0.0
	if discountRate, ok := promoCodes[req.PromoCode]; ok {
		discountAmount = finalPrice * discountRate
		finalPrice -= discountAmount
	}

	companyCommission := selectedTrip.BasePrice * AppCommissionRate
	driverWallet, exists := wallets[selectedTrip.DriverID]
	if !exists || driverWallet.Balance < companyCommission {
		http.Error(w, "عذراً، محفظة الكابتن لا تكفي لتأكيد الحجز حالياً", http.StatusPaymentRequired)
		return
	}

	driverWallet.Balance -= companyCommission
	if req.BookingType == "seat" {
		selectedTrip.AvailableSeats--
	}

	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"status":             "تم تأكيد الحجز بنجاح",
		"customer_name":      req.CustomerName,
		"final_price_cash":   finalPrice,
		"discount_applied":   discountAmount,
		"company_commission": companyCommission,
		"driver_new_balance": driverWallet.Balance,
	})
}

func main() {
	http.HandleFunc("/api/trips", getTripsHandler)
	http.HandleFunc("/api/trips/delete", deleteTripHandler)
	http.HandleFunc("/api/wallet/topup", topupWalletHandler)
	http.HandleFunc("/api/trips/book", bookTripHandler)

	port := ":8080"
	fmt.Println("====================================================")
	fmt.Println("🚀 سيرفر تطبيق أبشروا المالي (Faradoramastech) يعمل الآن!")
	fmt.Println("📡 الرابط المحلي: http://localhost" + port)
	fmt.Println("====================================================")

	log.Fatal(http.ListenAndServe(port, nil))
}
