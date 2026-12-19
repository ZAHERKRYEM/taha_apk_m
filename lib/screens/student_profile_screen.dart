import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/app_models.dart';
import '../core/auth.dart';
import '../core/util.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/recitation_sheet.dart';
import '../widgets/status_pills.dart';
import 'student_form_screen.dart';

/// ملف الطالب: الحضور والنسب والتسميع والسبر والأرقام، مع الإجراءات حسب القدرات.
class StudentProfileScreen extends StatefulWidget {
  final AuthState auth;
  final int studentId;
  final String studentName;
  const StudentProfileScreen({super.key, required this.auth, required this.studentId, required this.studentName});

  @override
  State<StudentProfileScreen> createState() => _StudentProfileScreenState();
}

class _StudentProfileScreenState extends State<StudentProfileScreen> {
  StudentProfile? _p;
  bool _loading = true;
  String? _error;
  bool _changed = false;

  AppUser get _u => widget.auth.user!;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = _p == null;
      _error = null;
    });
    try {
      final p = await widget.auth.api.studentProfile(widget.studentId);
      if (mounted) setState(() => _p = p);
    } catch (e) {
      if (mounted) setState(() => _error = errText(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<List<CircleSummary>> _circles() => widget.auth.api.circles();

  Future<void> _edit() async {
    final p = _p;
    if (p == null) return;
    try {
      final circles = await _circles();
      if (!mounted) return;
      final saved = await Navigator.of(context).push<bool>(
        MaterialPageRoute<bool>(builder: (_) => StudentFormScreen(auth: widget.auth, student: p.student, circles: circles)),
      );
      if (saved == true) {
        _changed = true;
        _load();
      }
    } catch (e) {
      if (mounted) toast(context, errText(e));
    }
  }

  Future<void> _recite() async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => RecitationSheet(api: widget.auth.api, studentId: widget.studentId, studentName: widget.studentName, today: isoDate(today())),
    );
    _changed = true;
    if (mounted) _load();
  }

  Future<void> _withdraw() async {
    final ok = await confirmDialog(context, 'فصل الطالب', 'سيُفصل «${widget.studentName}» وتبقى سجلاته محفوظة، ويمكن إعادته لاحقاً.', action: 'فصل', danger: true);
    if (!ok || !mounted) return;
    try {
      await widget.auth.api.post('students/${widget.studentId}/withdraw/');
      if (!mounted) return;
      Navigator.pop(context, true);
    } catch (e) {
      if (mounted) toast(context, errText(e));
    }
  }

  Future<void> _move() async {
    try {
      final circles = await _circles();
      if (!mounted) return;
      final picked = await showModalBottomSheet<int>(
        context: context,
        backgroundColor: Colors.white,
        builder: (ctx) => SafeArea(
          child: ListView(
            shrinkWrap: true,
            children: [
              const Padding(padding: EdgeInsets.all(16), child: Text('نقل إلى حلقة', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700))),
              for (final c in circles)
                ListTile(
                  title: Text(c.name),
                  enabled: c.id != _p?.student.circleId,
                  onTap: () => Navigator.pop(ctx, c.id),
                ),
            ],
          ),
        ),
      );
      if (picked == null) return;
      await widget.auth.api.post('students/move/', {'student_id': widget.studentId, 'circle_id': picked});
      _changed = true;
      if (mounted) {
        toast(context, 'تم النقل.');
        _load();
      }
    } catch (e) {
      if (mounted) toast(context, errText(e));
    }
  }

  // ── السبر ──
  Future<void> _sabrDialog({SabrItem? item}) async {
    final notes = TextEditingController(text: item?.notes ?? '');
    var date = item == null ? today() : (DateTime.tryParse(item.date) ?? today());
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          title: Text(item == null ? 'إضافة سبر' : 'تعديل السبر'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.event_rounded),
                title: Text(prettyDate(date)),
                onTap: () async {
                  final d = await showDatePicker(context: ctx, initialDate: date, firstDate: DateTime(2020), lastDate: today(), locale: const Locale('ar'));
                  if (d != null) setD(() => date = dateOnly(d));
                },
              ),
              TextField(controller: notes, maxLines: 4, decoration: const InputDecoration(labelText: 'تفاصيل السبر والملاحظات')),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('إلغاء')),
            TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('حفظ')),
          ],
        ),
      ),
    );
    final text = notes.text;
    notes.dispose();
    if (saved != true || !mounted) return;
    try {
      final body = {'date': isoDate(date), 'notes': text.trim()};
      if (item == null) {
        await widget.auth.api.post('students/${widget.studentId}/sabr/add/', body);
      } else {
        await widget.auth.api.post('sabr/${item.id}/update/', body);
      }
      if (mounted) _load();
    } catch (e) {
      if (mounted) toast(context, errText(e));
    }
  }

  Future<void> _sabrDelete(SabrItem item) async {
    final ok = await confirmDialog(context, 'حذف السبر', 'سيُحذف سبر ${prettyIso(item.date)} نهائياً.', action: 'حذف', danger: true);
    if (!ok || !mounted) return;
    try {
      await widget.auth.api.post('sabr/${item.id}/delete/');
      if (mounted) _load();
    } catch (e) {
      if (mounted) toast(context, errText(e));
    }
  }

  Future<void> _launch(String url) async {
    final ok = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
    if (!ok && mounted) toast(context, 'تعذّر فتح التطبيق.');
  }

  String _waNumber(String raw) => raw.replaceAll(RegExp(r'[^0-9]'), '');

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.pop(context, _changed);
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text(widget.studentName, style: const TextStyle(fontWeight: FontWeight.w700)),
          actions: [
            if (_p != null && _u.can('students.edit')) IconButton(tooltip: 'تعديل', icon: const Icon(Icons.edit_rounded), onPressed: _edit),
            if (_p != null && _u.can('students.manage'))
              PopupMenuButton<String>(
                onSelected: (v) => v == 'move' ? _move() : _withdraw(),
                itemBuilder: (_) => const [
                  PopupMenuItem(value: 'move', child: Text('نقل إلى حلقة')),
                  PopupMenuItem(value: 'withdraw', child: Text('فصل الطالب')),
                ],
              ),
          ],
        ),
        body: _loading
            ? const Center(child: CircularProgressIndicator(color: AppColors.primary))
            : _error != null && _p == null
                ? ErrorRetry(message: _error!, onRetry: _load)
                : RefreshIndicator(color: AppColors.primary, onRefresh: _load, child: _body(_p!)),
      ),
    );
  }

  Widget _body(StudentProfile p) {
    final s = p.student;
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
      children: [
        AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _kv(Icons.groups_rounded, 'الحلقة', s.circleName.isEmpty ? 'بلا حلقة' : s.circleName),
              if (s.age != null) _kv(Icons.cake_rounded, 'العمر', '${s.age} سنة'),
              if (s.notes.isNotEmpty) _kv(Icons.notes_rounded, 'ملاحظات', s.notes),
              if (p.courses.isNotEmpty) _kv(Icons.school_rounded, 'الدورات', p.courses.join('، ')),
            ],
          ),
        ),
        if (_u.can('recitation.write')) ...[
          const SizedBox(height: 10),
          ElevatedButton.icon(onPressed: _recite, icon: const Icon(Icons.mic_rounded), label: const Text('تسميع')),
        ],
        if (s.phones.isNotEmpty) ...[
          const SectionTitle('أرقام التواصل'),
          for (final ph in s.phones)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: AppCard(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        if (ph.label.isNotEmpty) Text(ph.label, style: const TextStyle(fontSize: 12, color: AppColors.muted)),
                        Text(ph.display, textDirection: TextDirection.ltr, style: const TextStyle(fontWeight: FontWeight.w700)),
                      ]),
                    ),
                    IconButton(icon: const Icon(Icons.call_rounded, color: AppColors.success), onPressed: () => _launch('tel:${ph.number}')),
                    IconButton(icon: const Icon(Icons.chat_rounded, color: AppColors.success), onPressed: () => _launch('https://wa.me/${_waNumber(ph.number)}')),
                  ],
                ),
              ),
            ),
        ],
        const SectionTitle('الحضور'),
        AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(spacing: 8, runSpacing: 8, children: [
                CountChip('حاضر', p.present, statusColors[AttStatus.present]!.main, statusColors[AttStatus.present]!.bg),
                CountChip('متأخر', p.late, statusColors[AttStatus.late]!.main, statusColors[AttStatus.late]!.bg),
                CountChip('إذن', p.excused, statusColors[AttStatus.excused]!.main, statusColors[AttStatus.excused]!.bg),
                CountChip('غائب', p.absent, statusColors[AttStatus.absent]!.main, statusColors[AttStatus.absent]!.bg),
              ]),
              const SizedBox(height: 10),
              Text('آخر 30 يوماً: ${p.rate30 == null ? '—' : '${p.rate30}٪'}    •    آخر 90 يوماً: ${p.rate90 == null ? '—' : '${p.rate90}٪'}',
                  style: const TextStyle(fontSize: 13, color: AppColors.muted)),
              if (p.recentAttendance.isNotEmpty) ...[
                const SizedBox(height: 10),
                Wrap(spacing: 4, runSpacing: 4, children: [
                  for (final a in p.recentAttendance.take(30))
                    Tooltip(
                      message: '${prettyIso(a.date)} — ${a.status?.label ?? ''}',
                      child: Container(
                        width: 14,
                        height: 14,
                        decoration: BoxDecoration(color: a.status == null ? AppColors.bgAlt : statusColors[a.status!]!.main.withValues(alpha: .85), shape: BoxShape.circle),
                      ),
                    ),
                ]),
              ],
            ],
          ),
        ),
        const SectionTitle('التسميع'),
        AppCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('${p.recitationCount} تسميعة • ${p.recitationCount30} في آخر 30 يوماً • ${p.recitationPages} صفحة', style: const TextStyle(fontSize: 13.5)),
              if (p.lastPage != null) Text('آخر صفحة: ${p.lastPage}', style: const TextStyle(fontSize: 13, color: AppColors.muted)),
              if (p.daysSinceLastRecitation != null) Text('منذ ${p.daysSinceLastRecitation} يوم آخر تسميع', style: const TextStyle(fontSize: 13, color: AppColors.muted)),
              for (final r in p.recentRecitations.take(5)) ...[
                const Divider(height: 18),
                Row(children: [
                  Expanded(child: Text(r.rangeDisplay.isEmpty ? '—' : r.rangeDisplay, style: const TextStyle(fontWeight: FontWeight.w600))),
                  Text('${r.kind.label} • ${prettyIso(r.date)}', style: const TextStyle(fontSize: 11.5, color: AppColors.muted)),
                ]),
              ],
            ],
          ),
        ),
        if (p.hasSabr) ...[
          SectionTitle('السبر (${p.sabrCount})', trailing: _u.can('sabr.add') ? TextButton.icon(onPressed: () => _sabrDialog(), icon: const Icon(Icons.add_rounded, size: 18), label: const Text('إضافة')) : null),
          if (p.recentSabr.isEmpty)
            const AppCard(child: Text('لا يوجد سبر مسجّل.', style: TextStyle(color: AppColors.muted)))
          else
            for (final it in p.recentSabr)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: AppCard(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${prettyIso(it.date)}${it.daysAgo == null ? '' : '  (منذ ${it.daysAgo} يوم)'}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                          if (it.notes.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(it.notes, style: const TextStyle(fontSize: 13))),
                        ]),
                      ),
                      if (_u.can('sabr.update')) IconButton(visualDensity: VisualDensity.compact, icon: const Icon(Icons.edit_rounded, size: 20), onPressed: () => _sabrDialog(item: it)),
                      if (_u.can('sabr.delete')) IconButton(visualDensity: VisualDensity.compact, icon: const Icon(Icons.delete_outline_rounded, size: 20, color: AppColors.error), onPressed: () => _sabrDelete(it)),
                    ],
                  ),
                ),
              ),
        ],
      ],
    );
  }

  Widget _kv(IconData icon, String k, String v) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 18, color: AppColors.primaryDark),
          const SizedBox(width: 8),
          Text('$k: ', style: const TextStyle(color: AppColors.muted, fontSize: 13.5)),
          Expanded(child: Text(v, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600))),
        ]),
      );
}
