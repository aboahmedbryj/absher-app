import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

const String kLiveAppUrl = 'https://onrender.com';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const AbshirouLiveApp());
}

class AbshirouLiveApp extends StatelessWidget {
  const AbshirouLiveApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'أبشروا - Abshirou',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        primaryColor: const Color(0xFF0D47A1),
        scaffoldBackgroundColor: const Color(0xFF0F172A),
      ),
      home: const LiveWebViewScreen(),
    );
  }
}

class LiveWebViewScreen extends StatefulWidget {
  const LiveWebViewScreen({super.key});

  @override
  State<LiveWebViewScreen> createState() => _LiveWebViewScreenState();
}

class _LiveWebViewScreenState extends State<LiveWebViewScreen> {
  late final WebViewController _controller;
  bool isLoading = true;
  bool hasError = false;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFFF8FAFC))
      ..setNavigationDelegate(
        NavigationDelegate(
          onPageStarted: (_) {
            if (mounted) setState(() { isLoading = true; hasError = false; });
          },
          onPageFinished: (_) {
            if (mounted) setState(() => isLoading = false);
          },
          onWebResourceError: (_) {
            if (mounted) setState(() { isLoading = false; hasError = true; });
          },
          onNavigationRequest: (NavigationRequest request) async {
            final url = request.url;
            // فتح روابط واتساب والاتصال الهاتفي والخرائط خارج التطبيق بسلاسة
            if (url.startsWith('tel:') ||
                url.startsWith('whatsapp:') ||
                url.contains('wa.me') ||
                url.contains('https://google.com')) {
              final uri = Uri.parse(url);
              if (await canLaunchUrl(uri)) {
                await launchUrl(uri, mode: LaunchMode.externalApplication);
              }
              return NavigationDecision.prevent;
            }
            return NavigationDecision.navigate;
          },
        ),
      )
      ..loadRequest(Uri.parse(kLiveAppUrl));
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        if (await _controller.canGoBack()) {
          await _controller.goBack();
        }
      },
      child: Scaffold(
        body: SafeArea(
          child: Stack(
            children: [
              if (!hasError)
                WebViewWidget(controller: _controller)
              else
                Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24.0),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const Icon(Icons.wifi_off_rounded, size: 64, color: Colors.amber),
                        const SizedBox(height: 16),
                        const Text(
                          'تعذر الاتصال بالسيرفر، تأكد من اتصال الإنترنت',
                          textAlign: TextAlign.center,
                          style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold),
                        ),
                        const SizedBox(height: 16),
                        ElevatedButton.icon(
                          style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488)),
                          onPressed: () => _controller.reload(),
                          icon: const Icon(Icons.refresh, color: Colors.white),
                          label: const Text('إعادة المحاولة', style: TextStyle(color: Colors.white)),
                        ),
                      ],
                    ),
                  ),
                ),
              if (isLoading)
                Container(
                  color: const Color(0xFF0F172A),
                  child: const Center(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        CircularProgressIndicator(color: Colors.amber),
                        SizedBox(height: 16),
                        Text('جاري تحميل تطبيق أبشروا...', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
                        SizedBox(height: 6),
                        Text('Faradoramastech للتجارة والحلول الذكية', style: TextStyle(color: Colors.white70, fontSize: 12)),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
