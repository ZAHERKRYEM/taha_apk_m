import 'dart:async';

import 'package:flutter/material.dart';

import '../core/app_models.dart';
import '../core/auth.dart';
import '../core/pending_queue.dart';
import '../core/util.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/status_pills.dart';
import 'circle_day_screen.dart';

/// الرئيسية: متابعة اكتمال تسجيل حضور اليوم لكل الحلقات (🔴 ناقص / 🟢 مكتمل) + ملخص الغياب.
class HomeScreen extends StatefulWidget {
  final AuthState auth;
  const HomeScreen({super.key, required this.auth});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<CircleSummary> _circles = [];
  final Map<int, StudentsSheet> _days = {};
  AbsenteesDay? _abs;
  bool _loading = true;
  String? _error;
  int _gen = 0; // يتجاهل ردود التحميل القديمة

  String get _today => isoDate(today());

  @override
  void initState() {
    super.initState();
    PendingQueue.refreshCount();
    _load();
  }

  Future<void> _load() async {
    final gen = ++_gen;
    final api = widget.auth.api;
    setState(() {
      _error = null;
      if (_circles.isEmpty) _loading = true;
    });
    try {
      await PendingQueue.flush(api);
      final circles = await api.circles();
      if (!mounted || gen != _gen) return;
      setState(() {
        _circles = circles;
        _loading = false;
      });
      // ملخص الغياب + أيام الحلقات بالتوازي (كل حلقة تظهر حالتها حين تصل)
      unawaited(() async {
        try {
          final abs = await api.absentees(_today);
          if (mounted && gen == _gen) setState(() => _abs = abs);
        } catch (_) {}
      }());
      await Future.wait(circles.map((c) async {
        try {
          final sheet = await api.circleDay(c.id, _today);
          if (mounted && gen == _gen) setState(() => _days[c.id] = sheet);
        } catch (_) {}
      }));
    } catch (e) {
      if (!mounted || gen != _gen) return;
      setState(() {
        _loading = false;
        _error = errText(e);
      });
    }
  }

  bool _complete(StudentsSheet s) =>
      s.students.isNotEmpty && s.students.every((x) => x.status != null) && (s.teacher == null || s.teacher!.status != null);

  Future<void> _open(CircleSummary c) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => CircleDayScreen(auth: widget.auth, circle: c)));
    if (mounted) _load();
  }

  @override
  Widget build(BuildContext context) {
    final doneCount = _circles.where((c) => _days[c.id] != null && _complete(_days[c.id]!)).length;
    return RefreshIndicator(
      color: AppColors.primary,
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
        children: [
          Text('أهلاً ${widget.auth.user?.name ?? ''}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: AppColors.primaryDeep)),
          Text(prettyDate(today()), style: const TextStyle(color: AppColors.muted)),
          const SizedBox(height: 12),
          const SlowServerBanner(),
          ValueListenableBuilder<int>(
            valueListenable: PendingQueue.count,
            builder: (context, n, _) {
              if (n == 0) return const SizedBox.shrink();
              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: AppCard(
                  color: AppColors.warningBg,
                  borderColor: AppColors.warning,
                  child: Row(
                    children: [
                      const Icon(Icons.cloud_upload_outlined, color: AppColors.warning),
                      const SizedBox(width: 10),
                      Expanded(child: Text('$n عملية حضور معلّقة بانتظار الاتصال', style: const TextStyle(fontSize: 13))),
                      TextButton(onPressed: _load, child: const Text('إرسال الآن')),
                    ],
                  ),
                ),
              );
            },
          ),
          if (_abs != null)
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                CountChip('غائب', _abs!.totalAbsent, statusColors[AttStatus.absent]!.main, statusColors[AttStatus.absent]!.bg),
                CountChip('متأخر', _abs!.totalLate, statusColors[AttStatus.late]!.main, statusColors[AttStatus.late]!.bg),
                CountChip('إذن', _abs!.totalExcused, statusColors[AttStatus.excused]!.main, statusColors[AttStatus.excused]!.bg),
              ],
            ),
          SectionTitle(
            'حلقات اليوم',
            trailing: _circles.isEmpty ? null : Text('اكتمل $doneCount من ${_circles.length}', style: const TextStyle(fontSize: 12.5, color: AppColors.muted)),
          ),
          if (_loading)
            const Padding(padding: EdgeInsets.only(top: 60), child: Center(child: CircularProgressIndicator(color: AppColors.primary)))
          else if (_error != null)
            SizedBox(height: 300, child: ErrorRetry(message: _error!, onRetry: _load))
          else if (_circles.isEmpty)
            const SizedBox(height: 240, child: EmptyState('لا توجد حلقات بعد.', icon: Icons.groups_rounded))
          else
            for (final c in _circles)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: _CircleCard(circle: c, sheet: _days[c.id], complete: _days[c.id] != null && _complete(_days[c.id]!), onTap: () => _open(c)),
              ),
        ],
      ),
    );
  }
}

class _CircleCard extends StatelessWidget {
  final CircleSummary circle;
  final StudentsSheet? sheet;
  final bool complete;
  final VoidCallback onTap;
  const _CircleCard({required this.circle, required this.sheet, required this.complete, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final s = sheet;
    final recorded = s?.students.where((x) => x.status != null).length;
    final total = s?.students.length ?? circle.studentCount;
    final Color main = s == null ? AppColors.muted : (complete ? AppColors.success : AppColors.error);
    final Color bg = s == null ? Colors.white : (complete ? AppColors.successBg : AppColors.errorBg);
    return AppCard(
      color: bg,
      borderColor: main.withValues(alpha: .35),
      onTap: onTap,
      child: Row(
        children: [
          Container(
            width: 42,
            height: 42,
            decoration: BoxDecoration(color: main.withValues(alpha: .14), shape: BoxShape.circle),
            child: Icon(s == null ? Icons.hourglass_empty_rounded : (complete ? Icons.check_rounded : Icons.edit_note_rounded), color: main),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(circle.name, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.ink)),
                if (circle.teacherName.isNotEmpty) Text(circle.teacherName, style: const TextStyle(fontSize: 12.5, color: AppColors.muted)),
              ],
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(s == null ? '…' : '$recorded / $total', textDirection: TextDirection.ltr, style: TextStyle(fontWeight: FontWeight.w700, color: main)),
              Text(s == null ? 'جارٍ التحميل' : (complete ? 'اكتمل' : 'ناقص'), style: TextStyle(fontSize: 11.5, color: main)),
            ],
          ),
          const SizedBox(width: 4),
          const Icon(Icons.chevron_left_rounded, color: AppColors.muted),
        ],
      ),
    );
  }
}
