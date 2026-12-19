import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

import 'core/auth.dart';
import 'screens/login_screen.dart';
import 'screens/shell.dart';
import 'theme.dart';

void main() {
  // أي خطأ غير ملتقَط يُسجَّل ولا يُسقط التطبيق.
  runZonedGuarded(() {
    WidgetsFlutterBinding.ensureInitialized();
    FlutterError.onError = (details) {
      FlutterError.presentError(details);
      debugPrint('FlutterError: ${details.exceptionAsString()}');
    };
    WidgetsBinding.instance.platformDispatcher.onError = (error, stack) {
      debugPrint('Unhandled: $error');
      return true;
    };
    if (kReleaseMode) {
      ErrorWidget.builder = (details) => const Material(
            color: Colors.white,
            child: Center(
              child: Padding(
                padding: EdgeInsets.all(24),
                child: Text('حدث خطأ في عرض هذه الشاشة — ارجع للخلف وحاول مجدداً.', textAlign: TextAlign.center, textDirection: TextDirection.rtl),
              ),
            ),
          );
    }
    runApp(const TahaAdminApp());
  }, (error, stack) {
    debugPrint('Zone error: $error');
  });
}

class TahaAdminApp extends StatefulWidget {
  const TahaAdminApp({super.key});

  @override
  State<TahaAdminApp> createState() => _TahaAdminAppState();
}

class _TahaAdminAppState extends State<TahaAdminApp> {
  final auth = AuthState();
  bool ready = false;

  @override
  void initState() {
    super.initState();
    auth.load().catchError((Object _) {}).whenComplete(() {
      if (mounted) setState(() => ready = true);
    });
  }

  @override
  void dispose() {
    auth.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    SystemChrome.setSystemUIOverlayStyle(SystemUiOverlayStyle.dark);
    return MaterialApp(
      title: 'مسجد طه — الإدارة',
      debugShowCheckedModeBanner: false,
      theme: buildTheme(),
      locale: const Locale('ar'),
      supportedLocales: const [Locale('ar')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      builder: (context, child) => Directionality(textDirection: TextDirection.rtl, child: child!),
      home: !ready
          ? const Scaffold(body: Center(child: CircularProgressIndicator(color: AppColors.primary)))
          : AnimatedBuilder(
              animation: auth,
              builder: (context, _) => auth.isLoggedIn
                  ? AdminShell(key: ValueKey(auth.user?.id), auth: auth)
                  : LoginScreen(auth: auth),
            ),
    );
  }
}
