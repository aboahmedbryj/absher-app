    function confirmBooking() {
        fetch('/api/trips/book', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                trip_id: document.getElementById('selectedTripId').value,
                customer_name: document.getElementById('custName').value,
                customer_phone: document.getElementById('custPhone').value,
                booking_type: document.getElementById('bookType').value,
                weight_kg: document.getElementById('parcelWeight').value,
                pay_method: document.getElementById('payMethod').value,
                tx_reference: document.getElementById('txReference').value,
                promo_code: document.getElementById('promoCode').value
            })
        }).then(function(r) { return r.json().then(function(d) { return { ok: r.ok, d: d }; }); })
        .then(function(res) {
            var b = document.getElementById('bookResult'); b.style.display = 'block';
            b.style.background = res.ok ? '#dcfce7' : '#fee2e2';
            b.innerHTML = res.ok
                ? '✅ <b>' + res.d.status + '</b><br>السائق: ' + res.d.driver_name + ' (' + res.d.driver_phone + ')<br>المبلغ: ' + res.d.final_price + ' ل.س (' + res.d.payment_info + ')'
                : '❌ ' + res.d.error;
            if (res.ok) loadTrips();
        });
    }

    function submitRating() {
        fetch('/api/trips/rate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                trip_id: document.getElementById('rateTripId').value,
                stars: document.getElementById('rateStars').value
            })
        }).then(function(r) { return r.json(); }).then(function(res) {
            alert(res.message || res.error || 'شكراً لتقييمك!');
            document.getElementById('ratingForm').style.display = 'none';
        });
    }
