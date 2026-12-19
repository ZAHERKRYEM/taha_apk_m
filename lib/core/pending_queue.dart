import 'dart:convert';

import 'package:flutter/foundation.dart' show ValueNotifier;
import 'package:shared_preferences/shared_preferences.dart';

import '../models.dart';
import 'api.dart';

/// طابور الحضور دون اتصال: ما فشل بسبب الشبكة يُحفظ محلياً ويُرسل لاحقاً تلقائياً
/// (نفس فكرة offline.js في الموقع). آخر حالة لكل (حلقة، يوم، طالب/أستاذ) هي المعتمدة.
class PendingQueue {
  static const _key = 'taha_pending_attendance';

  /// عدد العمليات المعلّقة (تعرضه الواجهة كشريط).
  static final ValueNotifier<int> count = ValueNotifier<int>(0);

  static Future<List<Map<String, dynamic>>> _read(SharedPreferences p) async {
    final raw = p.getString(_key);
    if (raw == null || raw.isEmpty) return [];
    try {
      return (jsonDecode(raw) as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    } catch (_) {
      return [];
    }
  }

  static Future<void> _write(SharedPreferences p, List<Map<String, dynamic>> ops) async {
    await p.setString(_key, jsonEncode(ops));
    count.value = ops.length;
  }

  static Future<void> refreshCount() async {
    final p = await SharedPreferences.getInstance();
    count.value = (await _read(p)).length;
  }

  /// studentId == null ⇒ حضور الأستاذ.
  static Future<void> push({required int circleId, required String date, int? studentId, required AttStatus status}) async {
    final p = await SharedPreferences.getInstance();
    final ops = await _read(p);
    ops.removeWhere((o) => o['c'] == circleId && o['d'] == date && o['s'] == studentId);
    ops.add({'c': circleId, 'd': date, 's': studentId, 'v': status.value});
    await _write(p, ops);
  }

  /// يرسل المعلّق؛ ما فشل بسبب الشبكة يبقى، وما رفضه الخادم (تاريخ مستقبلي…) يُحذف.
  static Future<void> flush(AdminApi api) async {
    final p = await SharedPreferences.getInstance();
    final ops = await _read(p);
    if (ops.isEmpty) {
      count.value = 0;
      return;
    }
    final remaining = <Map<String, dynamic>>[];
    // تجميع طلاب كل (حلقة، يوم) في طلب واحد
    final groups = <String, List<Map<String, dynamic>>>{};
    for (final o in ops) {
      groups.putIfAbsent('${o['c']}|${o['d']}', () => []).add(o);
    }
    var offline = false;
    for (final entry in groups.entries) {
      final list = entry.value;
      if (offline) {
        remaining.addAll(list);
        continue;
      }
      final circle = list.first['c'] as int;
      final date = list.first['d'] as String;
      try {
        final students = [
          for (final o in list.where((o) => o['s'] != null)) (studentId: o['s'] as int, status: statusFromValue(o['v'] as String?)!),
        ];
        if (students.isNotEmpty) await api.saveAttendance(circle, date, students);
        for (final o in list.where((o) => o['s'] == null)) {
          await api.saveTeacherAttendance(circle, date, statusFromValue(o['v'] as String?)!);
        }
      } on ApiException catch (e) {
        if (e.statusCode == null || e.statusCode! >= 500) {
          offline = true;
          remaining.addAll(list);
        }
        // 4xx: رفضه الخادم نهائياً — لا فائدة من إعادته
      }
    }
    await _write(p, remaining);
  }
}
