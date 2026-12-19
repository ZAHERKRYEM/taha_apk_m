import 'package:flutter/material.dart';

import '../core/auth.dart';
import '../core/stats_models.dart';
import '../core/util.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'student_profile_screen.dart';

const _sorts = <(String, String)>[
  ('absence', 'الأكثر غياباً'),
  ('rate', 'الأعلى حضوراً'),
  ('unrecorded', 'الأكثر بلا تسجيل'),
  ('diff', 'الأبعد عن متوسط حلقته'),
  ('circle', 'حسب الحلقة'),
  ('age', 'حسب العمر'),
  ('name', 'حسب الاسم'),
  ('sabr', 'عدد السبر'),
  ('present', 'الحضور'),
  ('late', 'التأخر'),
  ('excused', 'الاستئذان'),
];

/// الإحصاءات العامة (`/stats/`): فترة + نطاق (كل الحلقات/حلقة) + الفئة (طلاب/كادر/الكل) + عمر + ترتيب،
/// وتعرض الطلاب والكادر والسبر بنفس أرقام صفحة الإحصائيات في الموقع.
class GeneralStatsScreen extends StatefulWidget {
  final AuthState auth;
  const GeneralStatsScreen({super.key, required this.auth});

  @override
  State<GeneralStatsScreen> createState() => _GeneralStatsScreenState();
}

class _GeneralStatsScreenState extends State<GeneralStatsScreen> {
  late DateTime _from = today().subtract(const Duration(days: 29));
  late DateTime _to = today();
  String _scope = 'all';
  String _who = 'both';
  String _sort = 'absence';
  int? _ageMin, _ageMax;
  String _q = '';
  int _shownStudents = 30;

  GeneralStats? _s;
  bool _loading = true;
  String? _error;
  int _gen = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final gen = ++_gen;
    setState(() {
      _loading = _s == null;
      _error = null;
    });
    try {
      final r = await widget.auth.api.generalStats(
        from: isoDate(_from),
        to: isoDate(_to),
        scope: _scope,
        who: _who,
        sort: _sort,
        ageMin: _ageMin,
        ageMax: _ageMax,
      );
      if (!mounted || gen != _gen) return;
      setState(() {
        _s = r;
        // الخادم يقصّ الفترة على نطاق البيانات المتاحة؛ نعرض ما اعتمده فعلاً.
        _from = DateTime.tryParse(r.start) ?? _from;
        _to = DateTime.tryParse(r.end) ?? _to;
        _shownStudents = 30;
      });
    } catch (e) {
      if (mounted && gen == _gen) setState(() => _error = errText(e));
    } finally {
      if (mounted && gen == _gen) setState(() => _loading = false);
    }
  }

  void _apply(VoidCallback change) {
    setState(change);
    _load();
  }

  Future<void> _pickRange() async {
    final r = await showDateRangePicker(
      context: context,
      firstDate: DateTime.tryParse(_s?.firstRecord ?? '') ?? DateTime(2020),
      lastDate: today(),
      initialDateRange: DateTimeRange(start: _from, end: _to),
      locale: const Locale('ar'),
    );
    if (r != null && mounted) {
      _apply(() {
        _from = dateOnly(r.start);
        _to = dateOnly(r.end);
      });
    }
  }

  Future<void> _ageDialog() async {
    final min = TextEditingController(text: _ageMin?.toString() ?? '');
    final max = TextEditingController(text: _ageMax?.toString() ?? '');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('فلتر العمر (الطلاب)'),
        content: Row(children: [
          Expanded(child: TextField(controller: min, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'من'))),
          const SizedBox(width: 10),
          Expanded(child: TextField(controller: max, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'إلى'))),
        ]),
        actions: [
          TextButton(onPressed: () { min.clear(); max.clear(); Navigator.pop(ctx, true); }, child: const Text('مسح')),
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('إلغاء')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('تطبيق')),
        ],
      ),
    );
    final a = int.tryParse(min.text.trim()), b = int.tryParse(max.text.trim());
    if (ok == true && mounted) _apply(() { _ageMin = a; _ageMax = b; });
  }

  @override
  Widget build(BuildContext context) {
    final s = _s;
    return RefreshIndicator(
      color: AppColors.primary,
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          _filters(s),
          const SizedBox(height: 8),
          const SlowServerBanner(),
          if (_loading)
            const Padding(padding: EdgeInsets.only(top: 60), child: Center(child: CircularProgressIndicator(color: AppColors.primary)))
          else if (_error != null && s == null)
            SizedBox(height: 260, child: ErrorRetry(message: _error!, onRetry: _load))
          else if (s != null) ...[
            if (_error != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_error!, style: const TextStyle(color: AppColors.error))),
            Text('من ${s.start} إلى ${s.end} • ${s.daysSpan} يوماً', style: const TextStyle(fontSize: 12, color: AppColors.muted)),
            if (s.students != null) ..._population(s.students!, title: 'الطلاب', students: true),
            if (s.sabr != null) ..._sabr(s.sabr!),
            if (s.staff != null) ..._population(s.staff!, title: 'الكادر (الأساتذة)', students: false),
          ],
        ],
      ),
    );
  }

  Widget _filters(GeneralStats? s) {
    final ranges = s?.quickRanges ?? const <QuickRange>[];
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (s == null || !s.limitedToCircles || s.circles.length > 1)
        DropdownButtonFormField<String>(
          key: ValueKey('scope-$_scope-${s?.circles.length}'),
          initialValue: _scope,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'النطاق'),
          items: [
            const DropdownMenuItem(value: 'all', child: Text('كل الحلقات')),
            for (final c in s?.circles ?? const <({int id, String name})>[]) DropdownMenuItem(value: '${c.id}', child: Text(c.name)),
          ],
          onChanged: (v) {
            if (v != null) _apply(() => _scope = v);
          },
        ),
      const SizedBox(height: 10),
      SizedBox(
        width: double.infinity,
        child: SegmentedButton<String>(
          showSelectedIcon: false,
          segments: const [
            ButtonSegment(value: 'both', label: Text('الكل')),
            ButtonSegment(value: 'students', label: Text('الطلاب')),
            ButtonSegment(value: 'staff', label: Text('الكادر')),
          ],
          selected: {_who},
          onSelectionChanged: (v) => _apply(() => _who = v.first),
        ),
      ),
      const SizedBox(height: 10),
      Wrap(spacing: 8, runSpacing: 4, children: [
        for (final r in ranges)
          ChoiceChip(
            label: Text(r.label),
            selected: r.on,
            selectedColor: AppColors.accentLight,
            onSelected: (_) => _apply(() {
              _from = DateTime.tryParse(r.from) ?? _from;
              _to = DateTime.tryParse(r.to) ?? _to;
            }),
          ),
        ActionChip(avatar: const Icon(Icons.date_range_rounded, size: 18), label: const Text('تخصيص'), onPressed: _pickRange),
        if (_who != 'staff')
          ActionChip(
            avatar: const Icon(Icons.cake_outlined, size: 18),
            label: Text(_ageMin == null && _ageMax == null ? 'العمر' : 'العمر ${_ageMin ?? '…'}–${_ageMax ?? '…'}'),
            onPressed: _ageDialog,
          ),
      ]),
      if (_who != 'staff') ...[
        const SizedBox(height: 6),
        DropdownButtonFormField<String>(
          initialValue: _sort,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'ترتيب الطلاب'),
          items: [for (final (k, l) in _sorts) DropdownMenuItem(value: k, child: Text(l))],
          onChanged: (v) {
            if (v != null) _apply(() => _sort = v);
          },
        ),
      ],
    ]);
  }

  Color _rateColor(int? r) => (r ?? 0) >= 75 ? AppColors.success : ((r ?? 0) >= 50 ? AppColors.warning : AppColors.error);

  List<Widget> _population(PopulationStats p, {required String title, required bool students}) {
    final people = _q.trim().isEmpty ? p.people : p.people.where((x) => '${x.name} ${x.sub}'.contains(_q.trim())).toList();
    final shown = students ? people.take(_shownStudents).toList() : people;
    return [
      SectionTitle(title),
      AppCard(
        child: Column(children: [
          Text(p.rate == null ? '—' : '${p.rate}٪', style: const TextStyle(fontSize: 36, fontWeight: FontWeight.w800, color: AppColors.primaryDeep)),
          const Text('نسبة الحضور', style: TextStyle(color: AppColors.muted)),
          const SizedBox(height: 10),
          Wrap(alignment: WrapAlignment.center, spacing: 8, runSpacing: 8, children: [
            CountChip('حاضر', p.present, AppColors.success, AppColors.successBg),
            CountChip('متأخر', p.late, AppColors.warning, AppColors.warningBg),
            CountChip('إذن', p.excused, AppColors.primaryDark, AppColors.accentLight),
            CountChip('غائب', p.absent, AppColors.error, AppColors.errorBg),
          ]),
          const SizedBox(height: 8),
          Text('${p.sessionDays} يوم دوام • ${p.total} تسجيل', style: const TextStyle(fontSize: 12.5, color: AppColors.muted)),
        ]),
      ),
      if (p.chart.length > 1) ...[
        SectionTitle(p.chartMode == 'day' ? 'الاتجاه اليومي' : p.chartMode == 'week' ? 'الاتجاه الأسبوعي' : 'الاتجاه الشهري'),
        _Bars(points: p.chart, color: _rateColor),
      ],
      if (p.monthly.length > 1) ...[
        const SectionTitle('حسب الأشهر'),
        for (final m in p.monthly) _RateRow(label: m.label, rate: m.rate, extra: '${m.total} تسجيل', color: _rateColor(m.rate)),
      ],
      if (p.sources.isNotEmpty) ...[
        SectionTitle(students ? 'حسب الحلقة / الدورة' : 'حسب مكان العمل'),
        for (final r in p.sources) _RateRow(label: r.label, rate: r.rate, extra: '${r.total} تسجيل', color: _rateColor(r.rate)),
      ],
      SectionTitle('${students ? 'الطلاب' : 'الأساتذة'} (${p.peopleFiltered})'),
      if (students)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: TextField(
            onChanged: (v) => setState(() {
              _q = v;
              _shownStudents = 30;
            }),
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search_rounded), hintText: 'بحث بالاسم أو الحلقة'),
          ),
        ),
      if (shown.isEmpty) const EmptyState('لا نتائج.', icon: Icons.bar_chart_rounded),
      for (final x in shown) _personCard(x, students: students),
      if (students && people.length > shown.length)
        Center(
          child: TextButton(
            onPressed: () => setState(() => _shownStudents += 30),
            child: Text('عرض المزيد (${people.length - shown.length})'),
          ),
        ),
    ];
  }

  Widget _personCard(PersonStat x, {required bool students}) {
    final detail = [
      'حاضر ${x.present}',
      'متأخر ${x.late}',
      'إذن ${x.excused}',
      'غائب ${x.absent}',
      if (x.unrecorded > 0) 'بلا تسجيل ${x.unrecorded}',
      if (students && x.sabr > 0) 'سبر ${x.sabr}',
    ].join(' • ');
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: AppCard(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        onTap: students
            ? () => Navigator.of(context).push(MaterialPageRoute<void>(
                  builder: (_) => StudentProfileScreen(auth: widget.auth, studentId: x.id, studentName: x.name),
                ))
            : null,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(x.name, style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.primaryDeep))),
            Text(x.rate == null ? '—' : '${x.rate}٪', style: const TextStyle(fontWeight: FontWeight.w700)),
          ]),
          if (x.sub.isNotEmpty || (students && x.age != null))
            Text([if (x.sub.isNotEmpty) x.sub, if (students && x.age != null) '${x.age} سنة'].join(' • '), style: const TextStyle(fontSize: 12, color: AppColors.muted)),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: LinearProgressIndicator(
              value: ((x.rate ?? 0) / 100).clamp(0, 1).toDouble(),
              minHeight: 7,
              backgroundColor: AppColors.bgAlt,
              color: _rateColor(x.rate),
            ),
          ),
          const SizedBox(height: 6),
          Text(detail, style: const TextStyle(fontSize: 11.5, color: AppColors.muted)),
          if (x.diff != null && x.rank != null)
            Text('الترتيب بين زملائه: ${x.rank} • ${x.diff! >= 0 ? '+' : ''}${x.diff}٪ عن المتوسط', style: const TextStyle(fontSize: 11.5, color: AppColors.muted)),
        ]),
      ),
    );
  }

  List<Widget> _sabr(SabrStats b) => [
        const SectionTitle('السبر'),
        AppCard(
          child: Column(children: [
            Wrap(alignment: WrapAlignment.center, spacing: 8, runSpacing: 8, children: [
              CountChip('عمليات السبر', b.count, AppColors.primaryDark, AppColors.accentLight),
              CountChip('سُبر', b.done, AppColors.success, AppColors.successBg),
              CountChip('من', b.students, AppColors.muted, AppColors.bgAlt),
            ]),
            const SizedBox(height: 8),
            Text('${b.pct}٪ من الطلاب سُبروا • المتوسط ${b.avg} للطالب', style: const TextStyle(fontSize: 12.5, color: AppColors.muted)),
          ]),
        ),
        for (final c in b.circles) _RateRow(label: c.label, rate: c.pct, extra: '${c.done}/${c.students} • ${c.count} سبر', color: _rateColor(c.pct)),
        if (b.monthly.isNotEmpty) ...[
          const SizedBox(height: 8),
          Text('حسب الشهر: ${b.monthly.map((m) => '${m.label} (${m.count})').join('، ')}', style: const TextStyle(fontSize: 12, color: AppColors.muted)),
        ],
      ];
}

class _RateRow extends StatelessWidget {
  final String label, extra;
  final int? rate;
  final Color color;
  const _RateRow({required this.label, required this.rate, required this.extra, required this.color});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: AppCard(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(label, style: const TextStyle(fontWeight: FontWeight.w600, color: AppColors.ink))),
            Text(rate == null ? '—' : '$rate٪', style: const TextStyle(fontWeight: FontWeight.w700)),
          ]),
          const SizedBox(height: 5),
          ClipRRect(
            borderRadius: BorderRadius.circular(6),
            child: LinearProgressIndicator(value: ((rate ?? 0) / 100).clamp(0, 1).toDouble(), minHeight: 6, backgroundColor: AppColors.bgAlt, color: color),
          ),
          const SizedBox(height: 3),
          Text(extra, style: const TextStyle(fontSize: 11, color: AppColors.muted)),
        ]),
      ),
    );
  }
}

/// أعمدة نسبة الحضور؛ تُمرَّر أفقياً حين تكثر النقاط (يومي حتى 62 عموداً).
class _Bars extends StatelessWidget {
  final List<RatePoint> points;
  final Color Function(int? rate) color;
  const _Bars({required this.points, required this.color});

  @override
  Widget build(BuildContext context) {
    final width = points.length * 34.0;
    return AppCard(
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: SizedBox(
          width: width < 280 ? 280 : width,
          height: 130,
          child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
            for (final p in points)
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 3),
                  child: Column(mainAxisAlignment: MainAxisAlignment.end, children: [
                    Text(p.rate == null ? '' : '${p.rate}', style: const TextStyle(fontSize: 10, color: AppColors.muted)),
                    const SizedBox(height: 2),
                    Container(
                      height: 80 * ((p.rate ?? 0) / 100).clamp(0, 1).toDouble() + 2,
                      decoration: BoxDecoration(color: p.rate == null ? AppColors.bgAlt : color(p.rate), borderRadius: BorderRadius.circular(4)),
                    ),
                    const SizedBox(height: 4),
                    Text(p.label, maxLines: 1, overflow: TextOverflow.clip, style: const TextStyle(fontSize: 9.5, color: AppColors.muted)),
                  ]),
                ),
              ),
          ]),
        ),
      ),
    );
  }
}
