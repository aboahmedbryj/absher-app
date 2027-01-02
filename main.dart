import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'intercity_screen.dart';

const String kAbshirouBaseUrl = 'https://onrender.com';

void main() {
  runApp(const AbsherSuperApp());
}

class AbsherSuperApp extends StatelessWidget {
  const AbsherSuperApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'أبشروا - Abshirou',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        primaryColor: const Color(0xFF0D47A1),
        scaffoldBackgroundColor: const Color(0xFFF5F7FA),
        fontFamily: 'Cairo',
      ),
      home: const Directionality(
        textDirection: TextDirection.rtl,
        child: HomeScreen(),
      ),
    );
  }
}

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final String passengerPhone = '';
  StreamSubscription<String>? _sseSub;
  String? _activeTripAlert;
  int? _activeBookingId;
  bool _alertAcked = false;

  @override
  void initState() {
    super.initState();
    _connectPassengerSse();
  }

  void _connectPassengerSse() {
    final phone = passengerPhone.trim();
    if (phone.isEmpty) return;
    final client = http.Client();
    final req = http.Request('GET', Uri.parse('$kAbshirouBaseUrl/api/events?phone=${Uri.encodeComponent(phone)}'));
    client.send(req).then((res) {
      String currentEvent = '';
      _sseSub = res.stream.transform(utf8.decoder).transform(const LineSplitter()).listen((line) {
        if (line.startsWith('event: ')) {
          currentEvent = line.substring(7).trim();
        } else if (line.startsWith('data: ') && currentEvent == 'trip_alert') {
          try {
            final data = jsonDecode(line.substring(6)) as Map<String, dynamic>;
            if (!mounted) return;
            setState(() {
              _activeTripAlert = data['message']?.toString();
              _activeBookingId = (data['booking_id'] as num?)?.toInt();
              _alertAcked = false;
            });
          } catch (_) {}
        }
      });
    }).catchError((_) {});
  }

  Future<void> _ackTripAlert() async {
    if (_activeBookingId == null || passengerPhone.trim().isEmpty) return;
    final res = await http.post(
      Uri.parse('$kAbshirouBaseUrl/api/bookings/ack'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'booking_id': _activeBookingId, 'customer_phone': passengerPhone.trim()}),
    );
    if (res.statusCode == 200 && mounted) {
      setState(() => _alertAcked = true);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('✅ تم تأكيد استلام التنبيه وإبلاغ الكابتن')),
      );
    }
  }

  @override
  void dispose() {
    _sseSub?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        backgroundColor: const Color(0xFF0D47A1),
        elevation: 0,
        title: const Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('أبشروا', style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold, color: Colors.white)),
            Text('نوصلك، نخدمك، ونريح بالك', style: TextStyle(fontSize: 12, color: Colors.white70)),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.card_membership, color: Colors.white),
            tooltip: 'الاشتراكات والنقاط',
            onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SubscriptionAndDashboardScreen())),
          ),
        ],
      ),
      body: Stack(
        children: [
          Center(
            child: Opacity(
              opacity: 0.04,
              child: Transform.rotate(
                angle: -0.3,
                child: const Text('FARADORAMASTECH', style: TextStyle(fontSize: 36, fontWeight: FontWeight.w900, letterSpacing: 3, color: Color(0xFF0D47A1))),
              ),
            ),
          ),
          SingleChildScrollView(
            padding: const EdgeInsets.all(16.0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (_activeTripAlert != null) ...[
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    margin: const EdgeInsets.only(bottom: 12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF3C7),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFFF59E0B), width: 1.5),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(_activeTripAlert!, style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF92400E))),
                        const SizedBox(height: 8),
                        _alertAcked
                            ? const Text('✅ تم تأكيد الاستلام وإبلاغ الكابتن', style: TextStyle(color: Color(0xFF15803D), fontWeight: FontWeight.bold))
                            : ElevatedButton(
                                onPressed: _ackTripAlert,
                                style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF15803D)),
                                child: const Text('وصلني التنبيه / متوجه الآن', style: TextStyle(color: Colors.white)),
                              ),
                      ],
                    ),
                  ),
                ],
                const Text('كيف نقدر نخدمك اليوم؟', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: Color(0xFF1A237E))),
                const SizedBox(height: 14),
                _buildServiceCard(
                  context,
                  title: 'سفر، أمانات، وبوابة أمن الكراج',
                  subtitle: 'احجز مقعدك بشام كاش أو كاش • كشف ركاب الكراج المجاني',
                  icon: Icons.directions_car_filled,
                  color: const Color(0xFF1565C0),
                  isActive: true,
                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const IntercityScreen())),
                ),
                const SizedBox(height: 12),
                _buildServiceCard(
                  context,
                  title: 'البحث الذكي عن عمال ومهنيين ومكاتب',
                  subtitle: 'معلم دهان، نجار، تنظيف، مهندس، محامي، مواد بناء (الأقرب إليك)',
                  icon: Icons.search_rounded,
                  color: const Color(0xFF2E7D32),
                  isActive: true,
                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SmartServicesSearchScreen())),
                ),
                const SizedBox(height: 12),
                _buildServiceCard(
                  context,
                  title: 'اشتراك جديد ولوحة المشترك والنقاط',
                  subtitle: 'عامل (20 ل.س)، مهني (50 ل.س)، أمن كراج (مجاني) • الشهر المجاني',
                  icon: Icons.verified_user_rounded,
                  color: const Color(0xFFE65100),
                  isActive: true,
                  onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SubscriptionAndDashboardScreen())),
                ),
                const SizedBox(height: 24),
                const Center(
                  child: Column(
                    children: [
                      Text('خدمة تطبيق أبشروا مفعّلة في سوريا وقريباً عالمياً 🌍', style: TextStyle(fontSize: 11, color: Colors.teal, fontWeight: FontWeight.bold)),
                      SizedBox(height: 4),
                      Text('Faradoramastech للتجارة والحلول الذكية', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF0D47A1))),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
  Widget _buildServiceCard(
    BuildContext context, {
    required String title,
    required String subtitle,
    required IconData icon,
    required Color color,
    required bool isActive,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: isActive ? onTap : null,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: isActive ? color.withValues(alpha: 0.3) : Colors.grey.shade300),
          boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.04), blurRadius: 8, offset: const Offset(0, 3))],
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(12)),
              child: Icon(icon, size: 32, color: color),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.black87)),
                  const SizedBox(height: 4),
                  Text(subtitle, style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// شاشة البحث الذكي عن عمال ومهنيين ومكاتب بناء
class SmartServicesSearchScreen extends StatefulWidget {
  const SmartServicesSearchScreen({super.key});

  @override
  State<SmartServicesSearchScreen> createState() => _SmartServicesSearchScreenState();
}

class _SmartServicesSearchScreenState extends State<SmartServicesSearchScreen> {
  final List<String> provinces = [
    'الكل', 'دمشق', 'ريف دمشق', 'حلب', 'حمص', 'حماة', 'اللاذقية', 'طرطوس',
    'إدلب', 'دير الزور', 'الرقة', 'الحسكة', 'درعا', 'السويداء', 'القنيطرة'
  ];

  String selectedProv = 'الكل';
  final TextEditingController areaCtrl = TextEditingController();
  final TextEditingController searchCtrl = TextEditingController();
  List<dynamic> providers = [];
  bool isLoading = true;

  @override
  void initState() {
    super.initState();
    _fetchProviders();
  }

  Future<void> _fetchProviders() async {
    setState(() => isLoading = true);
    try {
      final params = <String, String>{};
      if (selectedProv != 'الكل') params['province'] = selectedProv;
      if (areaCtrl.text.trim().isNotEmpty) params['area'] = areaCtrl.text.trim();
      if (searchCtrl.text.trim().isNotEmpty) params['specialty'] = searchCtrl.text.trim();

      final uri = Uri.parse('$kAbshirouBaseUrl/api/providers/available').replace(queryParameters: params);
      final res = await http.get(uri);
      if (res.statusCode == 200) {
        final data = jsonDecode(utf8.decode(res.bodyBytes));
        setState(() => providers = data['providers'] ?? []);
      }
    } catch (_) {}
    if (mounted) setState(() => isLoading = false);
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: const Color(0xFF2E7D32),
          title: const Text('البحث الذكي عن عمال ومهنيين', style: TextStyle(color: Colors.white, fontSize: 17)),
          iconTheme: const IconThemeData(color: Colors.white),
        ),
        body: Padding(
          padding: const EdgeInsets.all(14.0),
          child: Column(
            children: [
              TextField(
                controller: searchCtrl,
                onChanged: (_) => _fetchProviders(),
                decoration: const InputDecoration(
                  labelText: 'بحث ذكي (دهان، نجار، تنظيف، محامي، مهندس، إسمنت...)',
                  prefixIcon: Icon(Icons.search),
                  border: OutlineInputBorder(),
                  filled: true,
                  fillColor: Colors.white,
                ),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      value: selectedProv,
                      decoration: const InputDecoration(labelText: 'المحافظة', border: OutlineInputBorder(), filled: true, fillColor: Colors.white),
                      items: provinces.map((p) => DropdownMenuItem(value: p, child: Text(p))).toList(),
                      onChanged: (val) {
                        setState(() => selectedProv = val!);
                        _fetchProviders();
                      },
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: areaCtrl,
                      onChanged: (_) => _fetchProviders(),
                      decoration: const InputDecoration(labelText: 'المنطقة / القرية', border: OutlineInputBorder(), filled: true, fillColor: Colors.white),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Expanded(
                child: isLoading
                    ? const Center(child: CircularProgressIndicator())
                    : providers.isEmpty
                        ? const Center(child: Text('لا يوجد مزودون متصلون حالياً ضمن هذا البحث.', style: TextStyle(color: Colors.grey)))
                        : ListView.builder(
                            itemCount: providers.length,
                            itemBuilder: (ctx, i) {
                              final p = providers[i];
                              return Card(
                                margin: const EdgeInsets.only(bottom: 10),
                                child: ListTile(
                                  leading: const CircleAvatar(backgroundColor: Color(0xFF2E7D32), child: Icon(Icons.person, color: Colors.white)),
                                  title: Text('${p['name']} ${p['sub_specialty'] != null && p['sub_specialty'] != '' ? '(${p['sub_specialty']})' : ''}', style: const TextStyle(fontWeight: FontWeight.bold)),
                                  subtitle: Text('📍 ${p['province']} ${p['area'] ?? ''} • 📞 ${p['phone']}\n⭐ ${p['rating']}'),
                                  isThreeLine: true,
                                ),
                              );
                            },
                          ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// شاشة الاشتراك الجديد ولوحة المشترك والنقاط
class SubscriptionAndDashboardScreen extends StatefulWidget {
  const SubscriptionAndDashboardScreen({super.key});

  @override
  State<SubscriptionAndDashboardScreen> createState() => _SubscriptionAndDashboardScreenState();
}

class _SubscriptionAndDashboardScreenState extends State<SubscriptionAndDashboardScreen> with SingleTickerProviderStateMixin {
  late TabController _tabCtrl;

  // متحكمات الاشتراك الجديد
  final TextEditingController _nameCtrl = TextEditingController();
  final TextEditingController _phoneCtrl = TextEditingController();
  final TextEditingController _natIdCtrl = TextEditingController();
  final TextEditingController _areaCtrl = TextEditingController();
  final TextEditingController _specCtrl = TextEditingController();
  final TextEditingController _inviteByCtrl = TextEditingController();
  final TextEditingController _txIdCtrl = TextEditingController();

  String selectedProv = 'دمشق';
  String selectedCat = 'worker';
  String planMode = 'free21';
  bool acceptedTerms = false;

  // متحكمات لوحة المشترك
  final TextEditingController _dashIdCtrl = TextEditingController();
  final TextEditingController _dashPhoneCtrl = TextEditingController();
  bool isLoggedIn = false;

  final List<String> provinces = [
    'دمشق', 'ريف دمشق', 'حلب', 'حمص', 'حماة', 'اللاذقية', 'طرطوس',
    'إدلب', 'دير الزور', 'الرقة', 'الحسكة', 'درعا', 'السويداء', 'القنيطرة'
  ];

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 2, vsync: this);
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: const Color(0xFFE65100),
          title: const Text('الاشتراكات ولوحة النقاط', style: TextStyle(color: Colors.white, fontSize: 17)),
          iconTheme: const IconThemeData(color: Colors.white),
          bottom: TabBar(
            controller: _tabCtrl,
            indicatorColor: Colors.white,
            labelColor: Colors.white,
            unselectedLabelColor: Colors.white70,
            tabs: const [
              Tab(icon: Icon(Icons.person_add), text: 'اشتراك جديد'),
              Tab(icon: Icon(Icons.dashboard), text: 'لوحتي والنقاط'),
            ],
          ),
        ),
        body: TabBarView(
          controller: _tabCtrl,
          children: [
            _buildRegisterTab(),
            _buildDashboardTab(),
          ],
        ),
      ),
    );
  }

  Widget _buildRegisterTab() {
    final isGarage = selectedCat == 'garage_security';
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(controller: _nameCtrl, decoration: const InputDecoration(labelText: 'الاسم الكامل أو اسم الورشة / المكتب *', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          TextField(controller: _phoneCtrl, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'رقم الهاتف *', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          TextField(controller: _natIdCtrl, decoration: const InputDecoration(labelText: 'الرقم الوطني (محفوظ بسرية للتوثيق)', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<String>(
                  value: selectedProv,
                  decoration: const InputDecoration(labelText: 'المحافظة', border: OutlineInputBorder()),
                  items: provinces.map((p) => DropdownMenuItem(value: p, child: Text(p))).toList(),
                  onChanged: (v) => setState(() => selectedProv = v!),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(child: TextField(controller: _areaCtrl, decoration: const InputDecoration(labelText: 'المنطقة / القرية', border: OutlineInputBorder()))),
            ],
          ),
          const SizedBox(height: 10),
          DropdownButtonFormField<String>(
            value: selectedCat,
            decoration: const InputDecoration(labelText: 'الفئة الرئيسية للاشتراك', border: OutlineInputBorder()),
            items: const [
              DropdownMenuItem(value: 'worker', child: Text('👷 عمال وورشات (دهان، نجارة، تنظيف) - 20 ل.س/شهر')),
              DropdownMenuItem(value: 'professional', child: Text('🎓 مهنيون (مهندس، محامي، محاسب) - 50 ل.س/شهر')),
              DropdownMenuItem(value: 'garage_security', child: Text('🛡️ أمن الكراج / موظف كراج (مجاني مدى الحياة)')),
              DropdownMenuItem(value: 'private_car', child: Text('🚗 سيارة خاصة / تكسي (250 ل.س/شهر)')),
              DropdownMenuItem(value: 'bus_11', child: Text('🚐 باص 11 راكب (400 ل.س/شهر)')),
              DropdownMenuItem(value: 'pullman_bus', child: Text('🚌 باص بولمان كبير (600 ل.س/شهر)')),
              DropdownMenuItem(value: 'construction_office', child: Text('🏗️ مكتب مواد بناء وورش (700 ل.س/شهر)')),
            ],
            onChanged: (v) => setState(() => selectedCat = v!),
          ),
          const SizedBox(height: 10),
          TextField(controller: _specCtrl, decoration: const InputDecoration(labelText: 'التخصص الدقيق / المهنة أو رقم لوحة الباص', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          TextField(controller: _inviteByCtrl, decoration: const InputDecoration(labelText: 'كود الدعوة (اختياري - مثال: INV-12345)', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          if (!isGarage) ...[
            DropdownButtonFormField<String>(
              value: planMode,
              decoration: const InputDecoration(labelText: 'نوع الباقة', border: OutlineInputBorder()),
              items: const [
                DropdownMenuItem(value: 'free21', child: Text('🎁 الشهر الأول مجاناً للجميع (0 ليرة)')),
                DropdownMenuItem(value: 'paid30', child: Text('💳 اشتراك شهري 30 يوماً (شام كاش)')),
              ],
              onChanged: (v) => setState(() => planMode = v!),
            ),
            if (planMode == 'paid30') ...[
              const SizedBox(height: 10),
              TextField(controller: _txIdCtrl, decoration: const InputDecoration(labelText: 'رقم إشعار تحويل شام كاش *', border: OutlineInputBorder())),
            ],
          ],
          CheckboxListTile(
            title: const Text('أوافق على شروط الاستخدام وإخلاء المسؤولية وسياسة الخصوصية', style: TextStyle(fontSize: 12)),
            value: acceptedTerms,
            onChanged: (v) => setState(() => acceptedTerms = v ?? false),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF2E7D32), padding: const EdgeInsets.symmetric(vertical: 14)),
            onPressed: _submitSubscriptionApi,
            child: const Text('✅ تفعيل الاشتراك الآن', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }

  Widget _buildDashboardTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(controller: _dashIdCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'رقم المعرف السري الخاص (ID)', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          TextField(controller: _dashPhoneCtrl, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'رقم هاتفك المسجل', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D47A1)),
                  onPressed: () {
                    if (_dashIdCtrl.text.isEmpty || _dashPhoneCtrl.text.isEmpty) return;
                    setState(() => isLoggedIn = true);
                  },
                  child: const Text('دخول للوحة التحكم 🔓', style: TextStyle(color: Colors.white)),
                ),
              ),
              const SizedBox(width: 8),
              ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: Colors.green),
                onPressed: () => _setOnlineApi(true),
                child: const Text('🟢 متاح', style: TextStyle(color: Colors.white)),
              ),
              const SizedBox(width: 4),
              ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
                onPressed: () => _setOnlineApi(false),
                child: const Text('🔴 مشغول', style: TextStyle(color: Colors.white)),
              ),
            ],
          ),
          if (isLoggedIn) ...[
            const SizedBox(height: 16),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: Colors.red.shade50, borderRadius: BorderRadius.circular(10), border: Border.all(color: Colors.red.shade300)),
              child: Text(
                '⚠️ رقم المعرف السري الخاص بك (ID): ${_dashIdCtrl.text}\nاحفظه جيداً في مكان آمن ولا تشاركه مع أي شخص أبداً لأنه مفتاح حسابك!',
                style: const TextStyle(color: Colors.red, fontWeight: FontWeight.bold, fontSize: 13),
              ),
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: Colors.teal.shade50, borderRadius: BorderRadius.circular(10), border: Border.all(color: Colors.teal)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('🎁 كود الدعوة والمشاركة العام: INV-${_dashIdCtrl.text}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                  const SizedBox(height: 6),
                  const Text('شارك كود دعوتك مع أصدقائك؛ كل 50 مسجلاً حقيقياً يمنحونك شهراً مجانياً مرناً تفعّله متى ما شئت!', style: TextStyle(fontSize: 12)),
                  const SizedBox(height: 8),
                  OutlinedButton.icon(
                    icon: const Icon(Icons.copy),
                    label: const Text('نسخ كود الدعوة للمشاركة 📋'),
                    onPressed: () {
                      Clipboard.setData(ClipboardData(text: 'INV-${_dashIdCtrl.text}'));
                      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('تم نسخ كود الدعوة!')));
                    },
                  ),
                  const SizedBox(height: 8),
                  ElevatedButton.icon(
                    style: ElevatedButton.styleFrom(backgroundColor: Colors.teal),
                    icon: const Icon(Icons.card_giftcard, color: Colors.white),
                    label: const Text('تفعيل شهري المجاني (30 يوماً) الآن 🎁', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                    onPressed: _activateFreeMonthApi,
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _submitSubscriptionApi() async {
    final res = await http.post(
      Uri.parse('$kAbshirouBaseUrl/api/subscribe'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'accepted_terms': acceptedTerms,
        'name': _nameCtrl.text.trim(),
        'phone': _phoneCtrl.text.trim(),
        'national_id': _natIdCtrl.text.trim(),
        'province': selectedProv,
        'area': _areaCtrl.text.trim(),
        'vehicle_category': selectedCat,
        'sub_specialty': _specCtrl.text.trim(),
        'vehicle_plate': _specCtrl.text.trim(),
        'invited_by_code': _inviteByCtrl.text.trim().toUpperCase(),
        'plan_mode': planMode,
        'tx_id': _txIdCtrl.text.trim(),
      }),
    );
    final data = jsonDecode(utf8.decode(res.bodyBytes));
    if (!mounted) return;
    if (res.statusCode == 200) {
      setState(() {
        _dashIdCtrl.text = data['assigned_id'].toString();
        _dashPhoneCtrl.text = _phoneCtrl.text.trim();
        isLoggedIn = true;
      });
      _tabCtrl.animateTo(1);
    }
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(data['message'] ?? data['error'] ?? '')));
  }

  Future<void> _setOnlineApi(bool isOnline) async {
    if (_dashIdCtrl.text.isEmpty || _dashPhoneCtrl.text.isEmpty) return;
    final res = await http.post(
      Uri.parse('$kAbshirouBaseUrl/api/subscriber/status'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'sub_id': _dashIdCtrl.text.trim(), 'phone': _dashPhoneCtrl.text.trim(), 'is_online': isOnline}),
    );
    final data = jsonDecode(utf8.decode(res.bodyBytes));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(data['message'] ?? data['error'] ?? '')));
  }

  Future<void> _activateFreeMonthApi() async {
    final res = await http.post(
      Uri.parse('$kAbshirouBaseUrl/api/subscriber/activate-free-month'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'sub_id': _dashIdCtrl.text.trim(), 'phone': _dashPhoneCtrl.text.trim()}),
    );
    final data = jsonDecode(utf8.decode(res.bodyBytes));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(data['message'] ?? data['error'] ?? '')));
  }
}


