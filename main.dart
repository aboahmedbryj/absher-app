import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

const String kAbshirouBaseUrl = 'http://10.0.2.2:8080'; // غيّرها إلى رابط سيرفر Faradoramastech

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
  final String passengerPhone = ''; // يُحدّث بعد أول حجز أو اشتراك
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
    client.send().then((res) {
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
          IconButton(icon: const Icon(Icons.account_balance_wallet_outlined, color: Colors.white), tooltip: 'الاشتراكات', onPressed: () {}),
          IconButton(icon: const Icon(Icons.notifications_none, color: Colors.white), tooltip: 'الإشعارات', onPressed: () {}),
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
          Padding(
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
                  title: 'سفر وأمانات بين المحافظات',
                  subtitle: 'احجز مقعدك أو أرسل طردك مع تنبيه انطلاق فوري',
                  icon: Icons.directions_car_filled,
                  color: const Color(0xFF1565C0),
                  isActive: true,
                  onTap: () {},
                ),
                const SizedBox(height: 12),
                _buildServiceCard(
                  context,
                  title: 'مقاضي، غاز وصيانة منزلية',
                  subtitle: 'جرة غاز، صيدلية، سوبر ماركت، وفنيون معتمدون',
                  icon: Icons.shopping_bag_rounded,
                  color: const Color(0xFF2E7D32),
                  isActive: true,
                  onTap: () {},
                ),
                const SizedBox(height: 12),
                _buildServiceCard(
                  context,
                  title: 'شاحنات ومواد بناء وورش',
                  subtitle: 'أفراد وشركات • اشتراك المندوبين والمزودين والورش',
                  icon: Icons.local_shipping_rounded,
                  color: const Color(0xFFE65100),
                  isActive: true,
                  onTap: () {},
                ),
                const Spacer(),
                const Center(
                  child: Column(
                    children: [
                      Text('تطوير وتشغيل', style: TextStyle(fontSize: 11, color: Colors.grey)),
                      Text('Faradoramastech للتجارة والحلول الذكية', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF0D47A1))),
                    ],
                  ),
                ),
                const SizedBox(height: 8),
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
                  Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.black87)),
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
