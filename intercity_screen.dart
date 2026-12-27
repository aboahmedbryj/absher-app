import 'package:flutter/material.dart';

class IntercityScreen extends StatefulWidget {
  const IntercityScreen({super.key});

  @override
  State<IntercityScreen> createState() => _IntercityScreenState();
}

class _IntercityScreenState extends State<IntercityScreen> with SingleTickerProviderStateMixin {
  late TabController _tabController;
  String selectedOrigin = 'دير الزور';
  String selectedDestination = 'دمشق';
  bool acceptsParcels = true;

  // قائمة المدن الرئيسية
  final List<String> cities = [
    'دير الزور',
    'دمشق',
    'حلب',
    'حمص',
    'حماة',
    'اللاذقية',
    'طرطوس',
    'الرقة',
    'الحسكة',
  ];

  // بيانات تجريبية لرحلات متاحة
  final List<Map<String, dynamic>> sampleTrips = [
    {
      'driver': 'أبو أحمد العلي',
      'rating': 4.9,
      'car': 'كيا سيراتو 2018',
      'time': 'غداً - 07:00 صباحاً',
      'seats': 3,
      'parcels': true,
      'price': '150,000 ل.س',
    },
    {
      'driver': 'محمود الخلف',
      'rating': 4.8,
      'car': 'هيونداي النترا',
      'time': 'غداً - 09:30 صباحاً',
      'seats': 2,
      'parcels': true,
      'price': '160,000 ل.س',
    },
  ];

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(
          backgroundColor: const Color(0xFF0D47A1),
          title: const Text('سفر وأمانات بين المحافظات', style: TextStyle(color: Colors.white, fontSize: 18)),
          iconTheme: const IconThemeData(color: Colors.white),
          bottom: TabBar(
            controller: _tabController,
            indicatorColor: Colors.amber,
            labelColor: Colors.white,
            unselectedLabelColor: Colors.white70,
            tabs: const [
              Tab(icon: Icon(Icons.search), text: 'أبحث عن رحلة / شحن طرد'),
              Tab(icon: Icon(Icons.add_road), text: 'أعلن عن رحلتك (كابتن)'),
            ],
          ),
        ),
        body: TabBarView(
          controller: _tabController,
          children: [
            _buildPassengerTab(),
            _buildDriverTab(),
          ],
        ),
      ),
    );
  }

  // 1. واجهة المسافر أو مرسل الطرد
  Widget _buildPassengerTab() {
    return Padding(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.05), blurRadius: 6)],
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
                  padding: EdgeInsets.symmetric(horizontal: 8),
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
          const SizedBox(height: 16),
          Expanded(
            child: ListView.builder(
              itemCount: sampleTrips.length,
              itemBuilder: (context, index) {
                final trip = sampleTrips[index];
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
                            Row(
                              children: [
                                const CircleAvatar(
                                  backgroundColor: Color(0xFF0D47A1),
                                  child: Icon(Icons.person, color: Colors.white),
                                ),
                                const SizedBox(width: 10),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(trip['driver'], style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                                    Text('${trip['car']} • ⭐ ${trip['rating']}', style: const TextStyle(fontSize: 12, color: Colors.grey)),
                                  ],
                                ),
                              ],
                            ),
                            Text(
                              trip['price'],
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Color(0xFF2E7D32)),
                            ),
                          ],
                        ),
                        const Divider(height: 20),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text('🕒 ${trip['time']}', style: const TextStyle(fontSize: 13)),
                            Text('💺 متاح ${trip['seats']} مقاعد', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold)),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: ElevatedButton.icon(
                                style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D47A1)),
                                icon: const Icon(Icons.event_seat, color: Colors.white, size: 18),
                                label: const Text('حجز مقعد', style: TextStyle(color: Colors.white)),
                                onPressed: () => _showBookingDialog(context, 'حجز مقعد', trip['driver']),
                              ),
                            ),
                            const SizedBox(width: 8),
                            if (trip['parcels'])
                              Expanded(
                                child: OutlinedButton.icon(
                                  icon: const Icon(Icons.inventory_2_outlined, size: 18),
                                  label: const Text('إرسال أمانة/طرد'),
                                  onPressed: () => _showBookingDialog(context, 'إرسال أمانة/طرد', trip['driver']),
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

  // 2. واجهة الكابتن لإضافة رحلة جديدة
  Widget _buildDriverTab() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text('أدخل تفاصيل رحلتك القادمة لاستقبال الركاب والأمانات:', style: TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 16),
          DropdownButtonFormField<String>(
            value: selectedOrigin,
            decoration: const InputDecoration(labelText: 'محافظة الانطلاق', border: OutlineInputBorder()),
            items: cities.map((c) => DropdownMenuItem(value: c, child: Text(c))).toList(),
            onChanged: (val) => setState(() => selectedOrigin = val!),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: selectedDestination,
            decoration: const InputDecoration(labelText: 'محافظة الوصول', border: OutlineInputBorder()),
            items: cities.map((c) => DropdownMenuItem(value: c, child: Text(c))).toList(),
            onChanged: (val) => setState(() => selectedDestination = val!),
          ),
          const SizedBox(height: 12),
          TextFormField(
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(labelText: 'عدد المقاعد الفارغة', border: OutlineInputBorder()),
          ),
          const SizedBox(height: 12),
          TextFormField(
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(labelText: 'سعر المقعد الواحد', border: OutlineInputBorder()),
          ),
          const SizedBox(height: 8),
          SwitchListTile(
            title: const Text('أقبل نقل الطرود والأمانات الخفيفة'),
            value: acceptsParcels,
            activeColor: const Color(0xFF0D47A1),
            onChanged: (val) => setState(() => acceptsParcels = val),
          ),
          const SizedBox(height: 16),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF2E7D32),
              padding: const EdgeInsets.symmetric(vertical: 14),
            ),
            onPressed: () {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('تم نشر رحلتك بنجاح في تطبيق أبشر!')),
              );
            },
            child: const Text(
              'نشر الرحلة الآن',
              style: TextStyle(fontSize: 16, color: Colors.white, fontWeight: FontWeight.bold),
            ),
          ),
        ],
      ),
    );
  }

  // نافذة تأكيد الحجز السريع
  void _showBookingDialog(BuildContext context, String type, String driverName) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('تأكيد طلب: $type'),
        content: Text('سيتم إرسال طلبك فوراً إلى الكابتن ($driverName) وتزويدك برقم التواصل وموقع التجمع.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('إلغاء')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D47A1)),
            onPressed: () {
              Navigator.pop(ctx);
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('أبشر! تم إرسال طلبك للكابتن بنجاح.')),
              );
            },
            child: const Text('تأكيد الطلب', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
  }
}
