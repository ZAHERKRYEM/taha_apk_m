import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// ألوان وتنسيق الموقع نفسه — منسوخة من halaqat/static/halaqat/css/style.css
/// (تصميم مستوحى من ألوان شعار مسجد طه)
class AppColors {
  static const primary = Color(0xFFB17F4A);
  static const primaryDark = Color(0xFF8C5F33);
  static const primaryDeep = Color(0xFF6E4A28);
  static const ink = Color(0xFF4A3420);
  static const bg = Color(0xFFFAF7F2);
  static const bgAlt = Color(0xFFF1E9DD);
  static const accentLight = Color(0xFFE8D5B7);
  static const muted = Color(0xFF9C8A71);

  static const success = Color(0xFF5A9367);
  static const successBg = Color(0xFFE7F0E9);
  static const warning = Color(0xFFD9A441);
  static const warningBg = Color(0xFFFAF0DC);
  static const error = Color(0xFFB5544B);
  static const errorBg = Color(0xFFF6E7E5);
  static const late = Color(0xFFC9752F);
  static const lateBg = Color(0xFFFBEBDD);

  static const shadow = Color(0x404A3420); // rgba(74, 52, 32, 0.25)

  /// خلفية زخرفية خفيفة (arch-pattern في الموقع): دوائر بشفافية 5%
  static const patternOpacity = 0.05;
}

/// ظل البطاقات: 0 10px 30px -12px rgba(74,52,32,.25)
List<BoxShadow> cardShadow() => const [
      BoxShadow(offset: Offset(0, 10), blurRadius: 30, spreadRadius: -12, color: AppColors.shadow),
    ];

const double _kRadius = 14;

ThemeData buildTheme() {
  const font = 'Dubai';
  final base = ThemeData(
    useMaterial3: true,
    fontFamily: font,
    scaffoldBackgroundColor: AppColors.bg,
    colorScheme: ColorScheme.fromSeed(
      seedColor: AppColors.primary,
      primary: AppColors.primary,
      primaryContainer: AppColors.accentLight,
      secondary: AppColors.primaryDark,
      surface: Colors.white,
      error: AppColors.error,
    ),
  );

  return base.copyWith(
    appBarTheme: const AppBarTheme(
      backgroundColor: Colors.transparent,
      foregroundColor: AppColors.primaryDeep,
      elevation: 0,
      centerTitle: false,
      titleSpacing: 0,
      systemOverlayStyle: SystemUiOverlayStyle.dark,
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(_kRadius),
        side: const BorderSide(color: AppColors.accentLight),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: AppColors.accentLight),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: AppColors.accentLight),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: const BorderSide(color: AppColors.primary, width: 1.6),
      ),
      labelStyle: const TextStyle(color: AppColors.muted, fontSize: 14),
      floatingLabelStyle: const TextStyle(color: AppColors.primaryDark, fontSize: 13),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: AppColors.primary,
        foregroundColor: Colors.white,
        minimumSize: const Size.fromHeight(52),
        elevation: 0,
        textStyle: const TextStyle(fontFamily: font, fontSize: 16, fontWeight: FontWeight.w700),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: AppColors.primaryDeep,
      contentTextStyle: const TextStyle(fontFamily: font, color: Colors.white, fontSize: 14),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    ),
    dividerTheme: const DividerThemeData(color: AppColors.accentLight, thickness: 1),
  );
}
