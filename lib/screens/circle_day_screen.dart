import 'package:flutter/material.dart';

import '../core/app_models.dart';
import '../core/auth.dart';
import '../core/pending_queue.dart';
import '../core/util.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/recitation_sheet.dart';
import '../widgets/status_pills.dart';
import '../widgets/week_strip.dart';
import 'student_profile_screen.dart';

/// حضور حلقة في يوم: بطاقة لكل طالب بأزرار الحالات الأربع تُحفظ فور اللمس (بلا زر حفظ)،
/// وحضور الأستاذ، وزر التسميع، وشريط آخر أسابيع. تنقّل بين الأيام.
class CircleDayScreen extends StatefulWidget {
  final AuthState auth;
  final CircleSummary circle;
  const CircleDayScreen({super.key, required this.auth, required this.circle});

  @override
  State<CircleDayScreen> createState() => _CircleDayScreenState();
}

class _CircleDayScreenState extends State<CircleDayScreen> {
  late DateTime _date = today();
  StudentsSheet? _sheet;
  bool _loading = true;
  String? _error;
  int _gen = 0;

  bool get _canWrite => widget.auth.user!.can('attendance.write');
  bool get _canRecite => widget.auth.user!.can('recitation.write');
  bool get _isToday => _date == today();

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load({bool silent = false}) async {
    final gen = ++_gen;
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      await PendingQueue.flush(widget.auth.api);
      final sheet = await widget.auth.api.circleDay(widget.circle.id, isoDate(_date));
      if (!mounted || gen != _gen) return;
      setState(() {
        _sheet = sheet;
        _loading = false;
        _error = null;
      });
    } catch (e) {
      if (!mounted || gen != _gen) return;
      setState(() {
        _loading = false;
        if (!silent || _sheet == null) _error = errText(e);
      });
    }
  }

  void _shift(int days) {
    final next = _date.add(Duration(days: days));
    if (next.isAfter(today())) return;
    setState(() => _date = dateOnly(next));
    _load();
  }

  Future<void> _pickDate() async {
    final d = await showDatePicker(
      context: context,
      initialDate: _date,
      firstDate: DateTime(2020),
      lastDate: today(),
      locale: const Locale('ar'),
    );
    if (d != null && mounted) {
      setState(() => _date = dateOnly(d));
      _load();
    }
  }

  /// حفظ فوري: تحديث متفائل ثم إرسال؛ عند انقطاع الشبكة يُخزَّن في الطابور.
  Future<void> _setStudent(StudentRow row, AttStatus status) async {
    final sheet = _sheet;
    if (sheet == null || !_canWrite) return;
    final i = sheet.students.indexWhere((s) => s.id == row.id);
    if (i < 0) return;
    final before = sheet.students[i];
    setState(() => sheet.students[i] = before.copyWith(status: status));
    final iso = isoDate(_date);
    try {
      await widget.auth.api.saveAttendance(widget.circle.id, iso, [(studentId: row.id, status: status)]);
    } catch (e) {
      if (!mounted) return;
      if (isOfflineError(e)) {
        await PendingQueue.push(circleId: widget.circle.id, date: iso, studentId: row.id, status: status);
        if (mounted) toast(context, 'لا اتصال — حُفظت الحالة محلياً وستُرسل تلقائياً.');
      } else {
        setState(() => sheet.students[i] = before);
        toast(context, errText(e));
      }
    }
  }

  Future<void> _setTeacher(AttStatus status) async {
    final sheet = _sheet;
    final t = sheet?.teacher;
    if (sheet == null || t == null || !_canWrite) return;
    final before = t;
    setState(() => sheet.teacher = TeacherInfo(id: t.id, name: t.name, status: status));
    final iso = isoDate(_date);
    try {
      await widget.auth.api.saveTeacherAttendance(widget.circle.id, iso, status);
    } catch (e) {
      if (!mounted) return;
      if (isOfflineError(e)) {
        await PendingQueue.push(circleId: widget.circle.id, date: iso, studentId: null, status: status);
        if (mounted) toast(context, 'لا اتصال — حُفظت الحالة محلياً وستُرسل تلقائياً.');
      } else {
        setState(() => sheet.teacher = before);
        toast(context, errText(e));
      }
    }
  }

  /// يجعل كل طالب لم تُسجَّل حالته «حاضراً» (دفعة واحدة).
  Future<void> _markRestPresent() async {
    final sheet = _sheet;
    if (sheet == null || !_canWrite) return;
    final pending = sheet.students.where((s) => s.status == null).toList();
    if (pending.isEmpty) return;
    final ok = await confirmDialog(context, 'تحديد الباقي حاضراً', 'سيُسجَّل ${pending.length} طالباً بلا حالة على أنهم «حاضر».');
    if (!ok || !mounted) return;
    final before = [for (final s in sheet.students) s];
    setState(() {
      for (var i = 0; i < sheet.students.length; i++) {
        if (sheet.students[i].status == null) sheet.students[i] = sheet.students[i].copyWith(status: AttStatus.present);
      }
    });
    final iso = isoDate(_date);
    try {
      await widget.auth.api.saveAttendance(widget.circle.id, iso, [for (final s in pending) (studentId: s.id, status: AttStatus.present)]);
    } catch (e) {
      if (!mounted) return;
      if (isOfflineError(e)) {
        for (final s in pending) {
          await PendingQueue.push(circleId: widget.circle.id, date: iso, studentId: s.id, status: AttStatus.present);
        }
        if (mounted) toast(context, 'لا اتصال — حُفظت محلياً وستُرسل تلقائياً.');
      } else {
        setState(() {
          for (var i = 0; i < before.length; i++) {
            sheet.students[i] = before[i];
          }
        });
        toast(context, errText(e));
      }
    }
  }

  Future<void> _openRecitation(StudentRow row) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => RecitationSheet(api: widget.auth.api, studentId: row.id, studentName: row.name, today: isoDate(_date)),
    );
    if (mounted) _load(silent: true); // تحديث «آخر صفحة» بهدوء
  }

  void _openProfile(StudentRow row) {
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => StudentProfileScreen(auth: widget.auth, studentId: row.id, studentName: row.name)));
  }

  @override
  Widget build(BuildContext context) {
    final sheet = _sheet;
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(widget.circle.name, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            Text(prettyDate(_date), style: const TextStyle(fontSize: 12, color: AppColors.muted, fontWeight: FontWeight.w400)),
          ],
        ),
        actions: [
          IconButton(tooltip: 'اليوم السابق', icon: const Icon(Icons.chevron_right_rounded), onPressed: () => _shift(-1)),
          IconButton(tooltip: 'اختيار تاريخ', icon: const Icon(Icons.calendar_month_rounded), onPressed: _pickDate),
          IconButton(tooltip: 'اليوم التالي', icon: const Icon(Icons.chevron_left_rounded), onPressed: _isToday ? null : () => _shift(1)),
        ],
      ),
      body: _loading && sheet == null
          ? const Center(child: CircularProgressIndicator(color: AppColors.primary))
          : _error != null && sheet == null
              ? ErrorRetry(message: _error!, onRetry: _load)
              : RefreshIndicator(
                  color: AppColors.primary,
                  onRefresh: () => _load(silent: true),
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 28),
                    children: [
                      const SlowServerBanner(),
                      if (!_isToday)
                        Container(
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                          decoration: BoxDecoration(color: AppColors.warningBg, borderRadius: BorderRadius.circular(10)),
                          child: const Text('أنت تعدّل حضور يوم سابق.', style: TextStyle(fontSize: 12.5, color: AppColors.ink)),
                        ),
                      if (sheet != null) ..._content(sheet),
                    ],
                  ),
                ),
    );
  }

  List<Widget> _content(StudentsSheet sheet) {
    final unrecorded = sheet.students.where((s) => s.status == null).length;
    return [
      Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          for (final s in AttStatus.values) CountChip(s.label, sheet.count(s), statusColors[s]!.main, statusColors[s]!.bg),
          if (unrecorded > 0) CountChip('بلا حالة', unrecorded, AppColors.muted, AppColors.bgAlt),
        ],
      ),
      if (sheet.teacher != null) ...[
        const SectionTitle('الأستاذ'),
        AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(children: [
                const Icon(Icons.person_pin_rounded, color: AppColors.primaryDark),
                const SizedBox(width: 8),
                Expanded(child: Text(sheet.teacher!.name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15))),
              ]),
              const SizedBox(height: 10),
              IgnorePointer(ignoring: !_canWrite, child: StatusPills(current: sheet.teacher!.status, onSelect: _setTeacher)),
            ],
          ),
        ),
      ],
      SectionTitle(
        'الطلاب (${sheet.students.length})',
        trailing: (_canWrite && unrecorded > 0)
            ? TextButton.icon(onPressed: _markRestPresent, icon: const Icon(Icons.done_all_rounded, size: 18), label: const Text('الباقي حاضر'))
            : null,
      ),
      if (sheet.students.isEmpty) const SizedBox(height: 160, child: EmptyState('لا يوجد طلاب في هذه الحلقة.', icon: Icons.people_outline_rounded)),
      for (final row in sheet.students)
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: _StudentCard(
            row: row,
            canWrite: _canWrite,
            canRecite: _canRecite,
            onStatus: (s) => _setStudent(row, s),
            onRecite: () => _openRecitation(row),
            onProfile: () => _openProfile(row),
          ),
        ),
    ];
  }
}

class _StudentCard extends StatelessWidget {
  final StudentRow row;
  final bool canWrite, canRecite;
  final ValueChanged<AttStatus> onStatus;
  final VoidCallback onRecite, onProfile;

  const _StudentCard({
    required this.row,
    required this.canWrite,
    required this.canRecite,
    required this.onStatus,
    required this.onRecite,
    required this.onProfile,
  });

  @override
  Widget build(BuildContext context) {
    final st = row.status;
    final accent = st == null ? AppColors.accentLight : statusColors[st]!.main.withValues(alpha: .5);
    return AppCard(
      borderColor: accent,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: InkWell(
                  onTap: onProfile,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 2),
                    child: Text(row.name, style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700, color: AppColors.primaryDeep)),
                  ),
                ),
              ),
              if (row.lastPage != null)
                Container(
                  margin: const EdgeInsetsDirectional.only(end: 6),
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(color: AppColors.bgAlt, borderRadius: BorderRadius.circular(20)),
                  child: Text('📖 ${row.lastPage}', style: const TextStyle(fontSize: 11.5, color: AppColors.primaryDark)),
                ),
              if (canRecite)
                SizedBox(
                  height: 34,
                  child: OutlinedButton.icon(
                    onPressed: onRecite,
                    icon: const Icon(Icons.mic_rounded, size: 16),
                    label: const Text('تسميع', style: TextStyle(fontSize: 12.5)),
                    style: OutlinedButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 10), foregroundColor: AppColors.primaryDark, side: const BorderSide(color: AppColors.primary)),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 8),
          WeekStrip(cells: row.history, rate: row.historyRate),
          const SizedBox(height: 10),
          IgnorePointer(ignoring: !canWrite, child: StatusPills(current: row.status, onSelect: onStatus)),
        ],
      ),
    );
  }
}
