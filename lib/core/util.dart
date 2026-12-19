import 'package:flutter/material.dart';

import 'api.dart';

const _months = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const _weekdays = ['الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد']; // DateTime.weekday: 1 = الاثنين

String isoDate(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

DateTime dateOnly(DateTime d) => DateTime(d.year, d.month, d.day);

DateTime today() => dateOnly(DateTime.now());

/// «الأحد ١٤ ديسمبر 2026»
String prettyDate(DateTime d) => '${_weekdays[d.weekday - 1]} ${d.day} ${_months[d.month - 1]} ${d.year}';

String prettyIso(String iso) {
  try {
    return prettyDate(DateTime.parse(iso));
  } catch (_) {
    return iso;
  }
}

String errText(Object e) => e is ApiException ? e.message : 'حدث خطأ غير متوقع — حاول مجدداً.';

/// أخطاء الاتصال/الخادم (وليست رفضاً من الخادم): يصحّ تأجيل العملية.
bool isOfflineError(Object e) => e is ApiException && (e.statusCode == null || e.statusCode! >= 500);

void toast(BuildContext context, String message) {
  final m = ScaffoldMessenger.maybeOf(context);
  m?.hideCurrentSnackBar();
  m?.showSnackBar(SnackBar(content: Text(message)));
}

Future<bool> confirmDialog(BuildContext context, String title, String message, {String action = 'تأكيد', bool danger = false}) async {
  final r = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: Text(message),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('إلغاء')),
        TextButton(
          onPressed: () => Navigator.pop(ctx, true),
          child: Text(action, style: TextStyle(color: danger ? const Color(0xFFB5544B) : null)),
        ),
      ],
    ),
  );
  return r ?? false;
}
