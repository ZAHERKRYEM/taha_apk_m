import 'package:flutter/material.dart';

import '../models.dart';
import '../theme.dart';

/// ألوان حالات الحضور — منسوخة من متغيرات الموقع (success/late/warning/error)
class StatusColor {
  final Color main, bg;
  const StatusColor(this.main, this.bg);
}

const statusColors = <AttStatus, StatusColor>{
  AttStatus.present: StatusColor(AppColors.success, AppColors.successBg),
  AttStatus.late: StatusColor(AppColors.late, AppColors.lateBg),
  AttStatus.excused: StatusColor(AppColors.warning, AppColors.warningBg),
  AttStatus.absent: StatusColor(AppColors.error, AppColors.errorBg),
};

/// أزرار الحالة الأربعة — تُحفظ فوراً عند اللمس (نفس سلوك الموقع بلا زر حفظ)
class StatusPills extends StatelessWidget {
  final AttStatus? current;
  final ValueChanged<AttStatus> onSelect;
  final bool compact;

  const StatusPills({super.key, required this.current, required this.onSelect, this.compact = false});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final s in AttStatus.values) ...[
          if (compact)
            _Pill(status: s, selected: current == s, compact: compact, onTap: () => onSelect(s))
          else
            Expanded(child: _Pill(status: s, selected: current == s, onTap: () => onSelect(s))),
          if (s != AttStatus.absent) const SizedBox(width: 6),
        ],
      ],
    );
  }
}

class _Pill extends StatelessWidget {
  final AttStatus status;
  final bool selected;
  final bool compact;
  final VoidCallback onTap;

  const _Pill({required this.status, required this.selected, required this.onTap, this.compact = false});

  @override
  Widget build(BuildContext context) {
    final c = statusColors[status]!;
    final pill = GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 120),
        padding: EdgeInsets.symmetric(vertical: compact ? 6 : 8, horizontal: compact ? 10 : 0),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: selected ? c.main : c.bg,
          borderRadius: BorderRadius.circular(9),
          border: Border.all(color: selected ? c.main : c.main.withValues(alpha: .22)),
        ),
        child: Text(
          status.label,
          style: TextStyle(
            fontSize: compact ? 11.5 : 12.5,
            fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
            color: selected ? Colors.white : c.main,
          ),
        ),
      ),
    );
    return pill;
  }
}
