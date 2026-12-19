import 'package:flutter/material.dart';

import '../core/app_models.dart';
import '../core/auth.dart';
import '../core/util.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/status_pills.dart';
import 'student_profile_screen.dart';

/// إحصاءات حلقة في فترة: النسبة والعدّادات والاتجاه الأسبوعي والشهري وترتيب الطلاب.
class StatsScreen extends StatefulWidget {
  final AuthState auth;
  const StatsScreen({super.key, required this.auth});

  @override
  State<StatsScreen> createState() => _StatsScreenState();
}

class _StatsScreenState extends State<StatsScreen> {
  List<CircleSummary> _circles = [];
  CircleSummary? _circle;
  late DateTime _from = today().subtract(const Duration(days: 29));
  late DateTime _to = today();
  int _quick = 30; // 0 = مخصص
  CircleStats? _stats;
  bool _loading = true;
  String? _error;
  int _gen = 0;

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final c = await widget.auth.api.circles();
      if (!mounted) return;
      _circles = c;
      _circle = c.isEmpty ? null : c.first;
      if (_circle == null) {
        setState(() => _loading = false);
        return;
      }
      await _load();
    } catch (e) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = errText(e);
        });
      }
    }
  }

  Future<void> _load() async {
    final c = _circle;
    if (c == null) return;
    final gen = ++_gen;
    setState(() {
      _loading = _stats == null;
      _error = null;
    });
    try {
      final s = await widget.auth.api.circleStats(c.id, isoDate(_from), isoDate(_to));
      if (mounted && gen == _gen) setState(() => _stats = s);
    } catch (e) {
      if (mounted && gen == _gen) setState(() => _error = errText(e));
    } finally {
      if (mounted && gen == _gen) setState(() => _loading = false);
    }
  }

  void _setQuick(int days) {
    setState(() {
      _quick = days;
      _to = today();
      _from = today().subtract(Duration(days: days - 1));
      _stats = null;
    });
    _load();
  }

  Future<void> _pickRange() async {
    final r = await showDateRangePicker(
      context: context,
      firstDate: DateTime(2020),
      lastDate: today(),
      initialDateRange: DateTimeRange(start: _from, end: _to),
      locale: const Locale('ar'),
    );
    if (r != null && mounted) {
      setState(() {
        _quick = 0;
        _from = dateOnly(r.start);
        _to = dateOnly(r.end);
        _stats = null;
      });
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading && _circle == null) return const Center(child: CircularProgressIndicator(color: AppColors.primary));
    if (_circles.isEmpty && _error == null) return const EmptyState('لا توجد حلقات.', icon: Icons.bar_chart_rounded);
    if (_error != null && _stats == null && _circle == null) return ErrorRetry(message: _error!, onRetry: _init);
    return RefreshIndicator(
      color: AppColors.primary,
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
        children: [
          DropdownButtonFormField<int>(
            initialValue: _circle?.id,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'الحلقة'),
            items: [for (final c in _circles) DropdownMenuItem<int>(value: c.id, child: Text(c.name))],
            onChanged: (id) {
              if (id == null) return;
              setState(() {
                _circle = _circles.firstWhere((c) => c.id == id);
                _stats = null;
              });
              _load();
            },
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            children: [
              for (final (days, label) in const [(7, '7 أيام'), (30, '30 يوماً'), (90, '90 يوماً')])
                ChoiceChip(label: Text(label), selected: _quick == days, selectedColor: AppColors.accentLight, onSelected: (_) => _setQuick(days)),
              ActionChip(
                avatar: const Icon(Icons.date_range_rounded, size: 18),
                label: Text(_quick == 0 ? '${isoDate(_from)} ← ${isoDate(_to)}' : 'تخصيص'),
                onPressed: _pickRange,
              ),
            ],
          ),
          const SizedBox(height: 10),
          const SlowServerBanner(),
          if (_loading)
            const Padding(padding: EdgeInsets.only(top: 60), child: Center(child: CircularProgressIndicator(color: AppColors.primary)))
          else if (_error != null && _stats == null)
            SizedBox(height: 260, child: ErrorRetry(message: _error!, onRetry: _load))
          else if (_stats != null)
            ..._content(_stats!),
        ],
      ),
    );
  }

  List<Widget> _content(CircleStats s) {
    final ranked = [...s.students]..sort((a, b) => (a.rate ?? -1).compareTo(b.rate ?? -1));
    return [
      AppCard(
        child: Column(
          children: [
            Text(s.rate == null ? '—' : '${s.rate}٪', style: const TextStyle(fontSize: 38, fontWeight: FontWeight.w800, color: AppColors.primaryDeep)),
            const Text('نسبة الحضور', style: TextStyle(color: AppColors.muted)),
            const SizedBox(height: 12),
            Wrap(alignment: WrapAlignment.center, spacing: 8, runSpacing: 8, children: [
              CountChip('حاضر', s.present, statusColors[AttStatus.present]!.main, statusColors[AttStatus.present]!.bg),
              CountChip('متأخر', s.late, statusColors[AttStatus.late]!.main, statusColors[AttStatus.late]!.bg),
              CountChip('إذن', s.excused, statusColors[AttStatus.excused]!.main, statusColors[AttStatus.excused]!.bg),
              CountChip('غائب', s.absent, statusColors[AttStatus.absent]!.main, statusColors[AttStatus.absent]!.bg),
            ]),
            const SizedBox(height: 8),
            Text('${s.sessions} جلسة • ${s.unrecorded} بلا تسجيل', style: const TextStyle(fontSize: 12.5, color: AppColors.muted)),
          ],
        ),
      ),
      if (s.weekly.isNotEmpty) ...[const SectionTitle('الاتجاه الأسبوعي'), _Bars(points: s.weekly, label: (k) => k.length >= 10 ? k.substring(5) : k)],
      if (s.monthly.isNotEmpty) ...[const SectionTitle('الاتجاه الشهري'), _Bars(points: s.monthly, label: (k) => k)],
      SectionTitle('الطلاب (${ranked.length}) — الأقل حضوراً أولاً'),
      for (final st in ranked)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: AppCard(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => StudentProfileScreen(auth: widget.auth, studentId: st.id, studentName: st.name))),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(children: [
                  Expanded(child: Text(st.name, style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.primaryDeep))),
                  Text(st.rate == null ? '—' : '${st.rate}٪', style: const TextStyle(fontWeight: FontWeight.w700)),
                ]),
                const SizedBox(height: 6),
                ClipRRect(
                  borderRadius: BorderRadius.circular(6),
                  child: LinearProgressIndicator(
                    value: ((st.rate ?? 0) / 100).clamp(0, 1).toDouble(),
                    minHeight: 7,
                    backgroundColor: AppColors.bgAlt,
                    color: (st.rate ?? 0) >= 75 ? AppColors.success : ((st.rate ?? 0) >= 50 ? AppColors.warning : AppColors.error),
                  ),
                ),
                const SizedBox(height: 6),
                Text('حاضر ${st.present} • متأخر ${st.late} • إذن ${st.excused} • غائب ${st.absent} • تسميع ${st.recitations}', style: const TextStyle(fontSize: 11.5, color: AppColors.muted)),
              ],
            ),
          ),
        ),
    ];
  }
}

class _Bars extends StatelessWidget {
  final List<TrendPoint> points;
  final String Function(String key) label;
  const _Bars({required this.points, required this.label});

  @override
  Widget build(BuildContext context) {
    return AppCard(
      child: SizedBox(
        height: 130,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            for (final p in points)
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 3),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.end,
                    children: [
                      Text(p.rate == null ? '—' : '${p.rate}', style: const TextStyle(fontSize: 10.5, color: AppColors.muted)),
                      const SizedBox(height: 2),
                      Container(
                        height: 80 * ((p.rate ?? 0) / 100).clamp(0, 1).toDouble() + 2,
                        decoration: BoxDecoration(color: p.rate == null ? AppColors.bgAlt : AppColors.primary, borderRadius: BorderRadius.circular(4)),
                      ),
                      const SizedBox(height: 4),
                      Text(label(p.key), maxLines: 1, overflow: TextOverflow.clip, style: const TextStyle(fontSize: 9.5, color: AppColors.muted)),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
