import 'package:flutter/material.dart';

import '../models.dart';
import '../theme.dart';
import 'status_pills.dart';

/// شريط «الحضور السابق مباشرة»: نقاط ملونة لأيام الدوام + النسبة
/// (نفس فكرة شريط آخر 10 جلسات في الموقع، بثلاثة أسابيع مدموجة)
class WeekStrip extends StatelessWidget {
  final List<HistoryCell> cells;
  final int? rate;

  const WeekStrip({super.key, required this.cells, required this.rate});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            reverse: true, // أحدث يوم في أقصى اليمين (RTL)
            child: Row(
              children: [
                for (final c in cells)
                  Container(
                    width: 12,
                    height: 12,
                    margin: const EdgeInsets.symmetric(horizontal: 1.5),
                    decoration: BoxDecoration(
                      color: c.status == null
                          ? AppColors.bgAlt
                          : statusColors[c.status!]!.main.withValues(alpha: .85),
                      shape: BoxShape.circle,
                    ),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(width: 8),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
          decoration: BoxDecoration(
            color: rate == null ? AppColors.bgAlt : AppColors.successBg,
            borderRadius: BorderRadius.circular(20),
          ),
          child: Text(
            rate == null ? '—' : '$rate٪',
            textDirection: TextDirection.ltr,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w700,
              color: rate == null ? AppColors.muted : AppColors.success,
            ),
          ),
        ),
      ],
    );
  }
}
