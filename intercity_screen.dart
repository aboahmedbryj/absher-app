import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

const String kBaseUrl = 'https://onrender.com';

class IntercityScreen extends StatefulWidget {
  const IntercityScreen({super.key});

  @override
  State<IntercityScreen> createState() => _IntercityScreenState();
}

class _IntercityScreenState extends State<IntercityScreen> with SingleTickerProviderStateMixin {
  late TabController _tabController;
  String selectedOrigin = 'دمشق';
  String selectedDestination = 'دير الزور';
  bool acceptsParcels = true;
  bool isLoadingTrips = true;
  List<dynamic> liveTrips = [];

  final List<String> cities = [
    'دمشق', 'ريف دمشق', 'حلب', 'حمص', 'حماة', 'اللاذقية', 'طرطوس',
    'إدلب', 'دير الزور', 'الرقة', 'الحسكة', 'درعا', 'السويداء', 'القنيطرة'
  ];

  // متحكمات نشر رحلة للكابتن
  final TextEditingController _drvSubIdCtrl = TextEditingController();
  final TextEditingController _drvPhoneCtrl = TextEditingController();
  final TextEditingController _drvPlateCtrl = TextEditingController();
  final TextEditingController _origDetCtrl = TextEditingController();
  final TextEditingController _destDetCtrl = TextEditingController();
  final TextEditingController _seatsCtrl = TextEditingController(text: '3');
  final TextEditingController _priceCtrl = TextEditingController(text: '100');

  // متحكمات بوابة أمن الكراج
  final TextEditingController _garageIdCtrl = TextEditingController();
  final TextEditingController _garagePlateCtrl = TextEditingController();
  Map<String, dynamic>? _garageManifestData;
  bool _isSearchingGarage = false;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    _fetchLiveTrips();
  }

  Future<void> _fetchLiveTrips() async {
    setState(() => isLoadingTrips = true);
    try {
      final res = await http.get(Uri.parse('$kBaseUrl/api/init'));
      if (res.statusCode == 200) {
        final data = jsonDecode(utf8.decode(res.bodyBytes));
        setState(() {
          liveTrips = data['trips'] ?? [];
        });
      }
    } catch (_) {}
    if (mounted) setState(() => isLoadingTrips = false);
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: const Color(0xFF0D47A1),
          title: const Text('سفر، أمانات، وأمن الكراج', style: TextStyle(color: Colors.white, fontSize: 17)),
          iconTheme: const IconThemeData(color: Colors.white),
          bottom: TabBar(
            controller: _tabController,
            indicatorColor: Colors.amber,
            labelColor: Colors.white,
            unselectedLabelColor: Colors.white70,
            tabs: const [
              Tab(icon: Icon(Icons.search), text: 'الرحلات والحجز'),
              Tab(icon: Icon(Icons.add_road), text: 'الكابتن والكشف'),
              Tab(icon: Icon(Icons.security), text: 'أمن الكراج (مجاني)'),
            ],
          ),
        ),
        body: TabBarView(
          controller: _tabController,
          children: [
            _buildPassengerTab(),
            _buildDriverTab(),
            _buildGarageSecurityTab(),
          ],
        ),
      ),
    );
  }
  Widget _buildPassengerTab() {
    final filtered = liveTrips.where((t) =>
      (t['origin'] == selectedOrigin) && (t['destination'] == selectedDestination)
    ).toList();

    return Padding(
      padding: const EdgeInsets.all(14.0),
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.05), blurRadius: 6)],
            ),
            child: Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<String>(
                    value: selectedOrigin,
                    decoration: const InputDecoration(labelText: 'من محافظة', border: OutlineInputBorder()),
                    items: cities.map((c) => DropdownMenuItem(value: c, child: Text(c))).toList(),
                    onChanged: (val) => setState(() => selectedOrigin = val!),
                  ),
                ),
                const Padding(
                  padding: EdgeInsets.symmetric(horizontal: 6),
                  child: Icon(Icons.arrow_forward, color: Color(0xFF0D47A1)),
                ),
                Expanded(
                  child: DropdownButtonFormField<String>(
                    value: selectedDestination,
                    decoration: const InputDecoration(labelText: 'إلى محافظة', border: OutlineInputBorder()),
                    items: cities.map((c) => DropdownMenuItem(value: c, child: Text(c))).toList(),
                    onChanged: (val) => setState(() => selectedDestination = val!),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          Expanded(
            child: isLoadingTrips
                ? const Center(child: CircularProgressIndicator())
                : filtered.isEmpty
                    ? Center(
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Text('لا توجد رحلات منشورة حالياً على هذا الخط.', style: TextStyle(color: Colors.grey)),
                            const SizedBox(height: 8),
                            ElevatedButton.icon(
                              onPressed: _fetchLiveTrips,
                              icon: const Icon(Icons.refresh),
                              label: const Text('تحديث القائمة'),
                            ),
                          ],
                        ),
                      )
                    : ListView.builder(
                        itemCount: filtered.length,
                        itemBuilder: (context, index) {
                          final trip = filtered[index];
                          return Card(
                            margin: const EdgeInsets.only(bottom: 12),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            child: Padding(
                              padding: const EdgeInsets.all(14.0),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text('${trip['driver_name']} (${trip['vehicle_type'] ?? 'باص'})', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                                            Text('${trip['origin_detail'] ?? ''} ⬅️ ${trip['destination_detail'] ?? ''}', style: const TextStyle(fontSize: 12, color: Colors.blueGrey)),
                                          ],
                                        ),
                                      ),
                                      Text('${trip['base_price']} ل.س', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: Color(0xFF2E7D32))),
                                    ],
                                  ),
                                  if (trip['garage_approved'] == true)
                                    Container(
                                      margin: const EdgeInsets.only(top: 6),
                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                      decoration: BoxDecoration(color: Colors.green.shade100, borderRadius: BorderRadius.circular(6)),
                                      child: const Text('🛡️ كشف الرحلة معتمد من أمن الكراج', style: TextStyle(fontSize: 11, color: Colors.green, fontWeight: FontWeight.bold)),
                                    ),
                                  const Divider(height: 18),
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      Text('🕒 ${String(trip['departure_time']).replaceAll('T', ' ')}', style: const TextStyle(fontSize: 12)),
                                      Text('💺 متاح ${trip['available_seats']} مقاعد', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                                    ],
                                  ),
                                  const SizedBox(height: 10),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: ElevatedButton.icon(
                                          style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D47A1)),
                                          icon: const Icon(Icons.event_seat, color: Colors.white, size: 18),
                                          label: const Text('حجز مقعد', style: TextStyle(color: Colors.white)),
                                          onPressed: () => _showBookingDialog(context, 'seat', trip),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: OutlinedButton.icon(
                                          icon: const Icon(Icons.inventory_2_outlined, size: 18),
                                          label: const Text('إرسال أمانة'),
                                          onPressed: () => _showBookingDialog(context, 'light_parcel', trip),
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
          ),
        ],
      ),
    );
  }
  // 2. واجهة الكابتن لنشر رحلة ونسخ كشف الركاب لأمن الكراج
  Widget _buildDriverTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Colors.amber.shade50, borderRadius: BorderRadius.circular(10), border: Border.all(color: Colors.amber)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('📋 استخراج ونسخ كشف الركاب لأمن الكراج', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                const SizedBox(height: 6),
                const Text('أدخل رقم لوحة سيارتك لنسخ قائمة الركاب كاملة (الأسماء + الرقم الوطني + الدفع) وتقديمها لأمن الكراج:', style: TextStyle(fontSize: 12)),
                const SizedBox(height: 8),
                TextField(
                  controller: _drvPlateCtrl,
                  decoration: const InputDecoration(labelText: 'رقم لوحة السيارة', border: OutlineInputBorder(), filled: true, fillColor: Colors.white),
                ),
                const SizedBox(height: 8),
                ElevatedButton.icon(
                  style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D47A1)),
                  icon: const Icon(Icons.copy, color: Colors.white),
                  label: const Text('نسخ كشف الركاب لأمن الكراج 📋', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                  onPressed: _copyDriverManifest,
                ),
              ],
            ),
          ),
          const Divider(height: 28),
          const Text('🚐 نشر رحلة جديدة:', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(child: TextField(controller: _drvSubIdCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'رقم المعرف السري (ID)', border: OutlineInputBorder()))),
              const SizedBox(width: 8),
              Expanded(child: TextField(controller: _drvPhoneCtrl, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'رقم هاتفك', border: OutlineInputBorder()))),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  value: selectedOrigin,
                  decoration: const InputDecoration(labelText: 'من محافظة', border: OutlineInputBorder()),
                  items: cities.map((c) => DropdownMenuItem(value: c, child: Text(c))).toList(),
                  onChanged: (val) => setState(() => selectedOrigin = val!),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: DropdownButtonFormField<String>(
                  value: selectedDestination,
                  decoration: const InputDecoration(labelText: 'إلى محافظة', border: OutlineInputBorder()),
                  items: cities.map((c) => DropdownMenuItem(value: c, child: Text(c))).toList(),
                  onChanged: (val) => setState(() => selectedDestination = val!),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          TextField(controller: _origDetCtrl, decoration: const InputDecoration(labelText: 'نقطة الانطلاق التفصيلية (القرية/الكراج) *', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          TextField(controller: _destDetCtrl, decoration: const InputDecoration(labelText: 'نقطة الوصول التفصيلية *', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(child: TextField(controller: _seatsCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'عدد المقاعد', border: OutlineInputBorder()))),
              const SizedBox(width: 8),
              Expanded(child: TextField(controller: _priceCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'سعر المقعد (ليرة)', border: OutlineInputBorder()))),
            ],
          ),
          const SizedBox(height: 14),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF2E7D32), padding: const EdgeInsets.symmetric(vertical: 14)),
            onPressed: _publishTripApi,
            child: const Text('📢 نشر الرحلة الآن', style: TextStyle(fontSize: 16, color: Colors.white, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }

  // 3. بوابة أمن الكراج المجانية
  Widget _buildGarageSecurityTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Colors.blue.shade50, borderRadius: BorderRadius.circular(10), border: Border.all(color: Colors.blue.shade200)),
            child: const Text(
              '🛡️ بوابة أمن الكراج (اشتراك مجاني مدى الحياة)\nخاص بموظفي أمن الكراجات لتدقيق كشوفات السيارات والركاب واعتمادها إلكترونياً.',
              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Color(0xFF0D47A1)),
            ),
          ),
          const SizedBox(height: 12),
          TextField(controller: _garageIdCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'رقم معرف أمن الكراج (ID)', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          TextField(controller: _garagePlateCtrl, decoration: const InputDecoration(labelText: 'أدخل رقم لوحة السيارة للبحث *', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          ElevatedButton.icon(
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D47A1), padding: const EdgeInsets.symmetric(vertical: 12)),
            icon: const Icon(Icons.search, color: Colors.white),
            label: const Text('جلب كشف ركاب السيارة', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
            onPressed: _searchGarageManifestApi,
          ),
          const SizedBox(height: 16),
          if (_isSearchingGarage) const Center(child: CircularProgressIndicator()),
          if (_garageManifestData != null) ...[
            Card(
              elevation: 3,
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('🚐 الكابتن: ${_garageManifestData!['trip']['driver_name']}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                    Text('خط السير: ${_garageManifestData!['trip']['origin']} ⬅️ ${_garageManifestData!['trip']['destination']}'),
                    Text('إجمالي الركاب: ${_garageManifestData!['total']}', style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.teal)),
                    const Divider(),
                    ...(_garageManifestData!['passengers'] as List).map((p) => Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Text('${p['num']}. ${p['name']} | الوطني: ${p['national_id']} | ${p['payment_status']}', style: const TextStyle(fontSize: 13)),
                    )),
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(backgroundColor: Colors.green),
                        icon: const Icon(Icons.verified, color: Colors.white),
                        label: const Text('اعتماد وختم الكشف إلكترونياً 🛡️', style: TextStyle(color: Colors.white)),
                        onPressed: () => _approveManifestApi(_garageManifestData!['trip']['id']),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
  Future<void> _copyDriverManifest() async {
    final plate = _drvPlateCtrl.text.trim();
    if (plate.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('أدخل رقم لوحة السيارة أولاً')));
      return;
    }
    try {
      final res = await http.post(
        Uri.parse('$kBaseUrl/api/garage/manifest'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'vehicle_plate': plate}),
      );
      final data = jsonDecode(utf8.decode(res.bodyBytes));
      if (res.statusCode != 200) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(data['error'] ?? 'لا توجد رحلة مطابقة')));
        return;
      }
      final t = data['trip'];
      final list = data['passengers'] as List;
      final buffer = StringBuffer()
        ..writeln('📋 كشف ركاب رحلة - تطبيق أبشروا')
        ..writeln('السائق: ${t['driver_name']} | اللوحة: $plate')
        ..writeln('خط السير: من ${t['origin']} إلى ${t['destination']}')
        ..writeln('-------------------------');
      for (var p in list) {
        buffer.writeln('${p['num']}. الاسم: ${p['name']} | الوطني: ${p['national_id']} | هاتف: ${p['phone']} | ${p['payment_status']}');
      }
      await Clipboard.setData(ClipboardData(text: buffer.toString()));
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('📋 تم نسخ كشف الركاب الرسمي للحافظة! الصقه في واتساب أو قدمه لأمن الكراج.')));
    } catch (_) {}
  }

  Future<void> _publishTripApi() async {
    if (_drvSubIdCtrl.text.isEmpty || _drvPhoneCtrl.text.isEmpty || _origDetCtrl.text.isEmpty || _destDetCtrl.text.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('يرجى تعبئة جميع الحقول الإلزامية')));
      return;
    }
    final departure = DateTime.now().add(const Duration(hours: 2)).toIso8601String().substring(0, 16);
    final res = await http.post(
      Uri.parse('$kBaseUrl/api/trips/add'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'sub_id': _drvSubIdCtrl.text.trim(),
        'driver_phone': _drvPhoneCtrl.text.trim(),
        'vehicle_plate': _drvPlateCtrl.text.trim(),
        'origin': selectedOrigin,
        'destination': selectedDestination,
        'origin_detail': _origDetCtrl.text.trim(),
        'destination_detail': _destDetCtrl.text.trim(),
        'departure_time': departure,
        'available_seats': _seatsCtrl.text.trim(),
        'base_price': _priceCtrl.text.trim(),
      }),
    );
    final data = jsonDecode(utf8.decode(res.bodyBytes));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(data['message'] ?? data['error'] ?? '')));
    if (res.statusCode == 201) _fetchLiveTrips();
  }

  Future<void> _searchGarageManifestApi() async {
    if (_garagePlateCtrl.text.trim().isEmpty) return;
    setState(() => _isSearchingGarage = true);
    try {
      final res = await http.post(
        Uri.parse('$kBaseUrl/api/garage/manifest'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'vehicle_plate': _garagePlateCtrl.text.trim()}),
      );
      final data = jsonDecode(utf8.decode(res.bodyBytes));
      if (res.statusCode == 200) {
        setState(() => _garageManifestData = data);
      } else {
        setState(() => _garageManifestData = null);
        if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(data['error'] ?? 'غير موجود')));
      }
    } catch (_) {}
    if (mounted) setState(() => _isSearchingGarage = false);
  }

  Future<void> _approveManifestApi(dynamic tripId) async {
    if (_garageIdCtrl.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('أدخل رقم معرف أمن الكراج (ID) أولاً')));
      return;
    }
    final res = await http.post(
      Uri.parse('$kBaseUrl/api/garage/approve'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'trip_id': tripId, 'sub_id': _garageIdCtrl.text.trim()}),
    );
    final data = jsonDecode(utf8.decode(res.bodyBytes));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(data['message'] ?? data['error'] ?? '')));
  }

  void _showBookingDialog(BuildContext context, String bookingType, Map<String, dynamic> trip) {
    final nameCtrl = TextEditingController();
    final natIdCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final txRefCtrl = TextEditingController();
    String payMethod = 'cash';

    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) => AlertDialog(
          title: Text(bookingType == 'seat' ? '🎫 حجز مقعد مع ${trip['driver_name']}' : '📦 إرسال أمانة'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'الاسم الثلاثي الكامل *')),
                TextField(controller: natIdCtrl, decoration: const InputDecoration(labelText: 'الرقم الوطني (لكشف الكراج) *')),
                TextField(controller: phoneCtrl, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'رقم الهاتف *')),
                const SizedBox(height: 8),
                DropdownButtonFormField<String>(
                  value: payMethod,
                  decoration: const InputDecoration(labelText: 'طريقة الدفع'),
                  items: const [
                    DropdownMenuItem(value: 'cash', child: Text('💵 كاش عند الوصول / في المكتب')),
                    DropdownMenuItem(value: 'shamcash', child: Text('💳 تحويل شام كاش مسبق')),
                  ],
                  onChanged: (val) => setModalState(() => payMethod = val!),
                ),
                if (payMethod == 'shamcash')
                  TextField(controller: txRefCtrl, decoration: const InputDecoration(labelText: 'كود / رقم حوالة شام كاش *')),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('إلغاء')),
            ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D47A1)),
              onPressed: () async {
                final res = await http.post(
                  Uri.parse('$kBaseUrl/api/trips/book'),
                  headers: {'Content-Type': 'application/json'},
                  body: jsonEncode({
                    'trip_id': trip['id'],
                    'booking_type': bookingType,
                    'customer_name': nameCtrl.text.trim(),
                    'national_id': natIdCtrl.text.trim(),
                    'customer_phone': phoneCtrl.text.trim(),
                    'pay_method': payMethod,
                    'tx_reference': txRefCtrl.text.trim(),
                  }),
                );
                final data = jsonDecode(utf8.decode(res.bodyBytes));
                if (!ctx.mounted) return;
                Navigator.pop(ctx);
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text(res.statusCode == 200 ? '✅ ${data['status']} | ${data['payment_info']}' : '❌ ${data['error']}')),
                );
                if (res.statusCode == 200) _fetchLiveTrips();
              },
              child: const Text('تأكيد الحجز', style: TextStyle(color: Colors.white)),
            ),
          ],
        ),
      ),
    );
  }
}

