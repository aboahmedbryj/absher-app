import 'package:flutter/material.dart';

void main() {
  runApp(const AbsherSuperApp());
}

class AbsherSuperApp extends StatelessWidget {
  const AbsherSuperApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'أبشر - Absher',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        primaryColor: const Color(0xFF0D47A1), // أزرق ملكي يعطي ثقة وأمان
        scaffoldBackgroundColor: const Color(0xFFF5F7FA),
        fontFamily: 'Cairo', // خط عربي واضح وخفيف
      ),
      // ضبط اتجاه التطبيق من اليمين لليسار (عربي)
      home: const Directionality(
        textDirection: TextDirection.rtl,
        child: HomeScreen(),
      ),
    );
  }
}

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        backgroundColor: const Color(0xFF0D47A1),
        elevation: 0,
        title: const Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'أبشر',
              style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold, color: Colors.white),
            ),
            Text(
              'نوصلك، نخدمك، ونريح بالك',
              style: TextStyle(fontSize: 12, color: Colors.white70),
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.account_balance_wallet_outlined, color: Colors.white),
            tooltip: 'المحفظة',
            onPressed: () {},
          ),
          IconButton(
            icon: const Icon(Icons.notifications_none, color: Colors.white),
            tooltip: 'الإشعارات',
            onPressed: () {},
          ),
        ],
      ),
      body: Stack(
        children: [
          // 1. علامة مائية في الخلفية باسم شركتك (شفافية خفيفة جداً)
          Center(
            child: Opacity(
              opacity: 0.04,
              child: Transform.rotate(
                angle: -0.3,
                child: const Text(
                  'FARADORAMASTECH',
                  style: TextStyle(
                    fontSize: 36,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 3,
                    color: Color(0xFF0D47A1),
                  ),
                ),
              ),
            ),
          ),

          // 2. محتوى الشاشة الرئيسي
          Padding(
            padding: const EdgeInsets.all(16.0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'كيف نقدر نخدمك اليوم؟',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: Color(0xFF1A237E)),
                ),
                const SizedBox(height: 16),

                // القسم الأول: النقل التشاركي وشحن الأمانات (مُفعّل)
                _buildServiceCard(
                  context,
                  title: 'سفر وأمانات بين المحافظات',
                  subtitle: 'احجز مقعدك مع مسافرين موثوقين أو أرسل طردك بأمان',
                  icon: Icons.directions_car_filled,
                  color: const Color(0xFF1565C0),
                  isActive: true,
                  onTap: () {
                    // الانتقال لشاشة حجز الرحلات
                  },
                ),
                const SizedBox(height: 12),

                // القسم الثاني: المقاضي والأدوية (قريباً - المرحلة الثانية)
                _buildServiceCard(
                  context,
                  title: 'المقاضي المجمعة والأدوية',
                  subtitle: 'خبز، صيدلية، وخضار في مشوار واحد لباب بيتك',
                  icon: Icons.shopping_bag_rounded,
                  color: const Color(0xFF2E7D32),
                  isActive: false,
                  onTap: () {},
                ),
                const SizedBox(height: 12),

                // القسم الثالث: الصيانة المنزلية (قريباً - المرحلة الثالثة)
                _buildServiceCard(
                  context,
                  title: 'فزعة للصيانة المنزلية',
                  subtitle: 'كهربائي، سباك، وفنيين معتمدين بأسعار محددة',
                  icon: Icons.handyman_rounded,
                  color: const Color(0xFFE65100),
                  isActive: false,
                  onTap: () {},
                ),

                const Spacer(),

                // 3. توقيع الشركة في أسفل الشاشة
                const Center(
                  child: Column(
                    children: [
                      Text(
                        'تطوير وتشغيل',
                        style: TextStyle(fontSize: 11, color: Colors.grey),
                      ),
                      Text(
                        'Faradoramastech للتجارة والحلول الذكية',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.bold,
                          color: Color(0xFF0D47A1),
                        ),
                      ),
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

  // دالة بناء بطاقة الخدمة بتصميم خفيف وسريع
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
          border: Border.all(color: isActive ? color.withOpacity(0.3) : Colors.grey.shade300),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.04),
              blurRadius: 8,
              offset: const Offset(0, 3),
            ),
          ],
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: isActive ? color.withOpacity(0.1) : Colors.grey.shade200,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(icon, size: 32, color: isActive ? color : Colors.grey),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          title,
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                            color: isActive ? Colors.black87 : Colors.grey.shade600,
                          ),
                        ),
                      ),
                      if (!isActive)
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: Colors.amber.shade100,
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: const Text(
                            'قريباً',
                            style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.brown),
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    subtitle,
                    style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
