import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/app_models.dart';
import '../core/auth.dart';
import '../core/util.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// إدارة الحلقات (circles.manage): إضافة، تعديل، ربط الأستاذ (دائم/بديل ليوم/إزالة)،
/// حذف، وترتيب العرض بالسحب. كل العمليات عبر `/api/app/v1/circles/...`.
class CirclesAdminScreen extends StatefulWidget {
  final AuthState auth;
  const CirclesAdminScreen({super.key, required this.auth});

  @override
  State<CirclesAdminScreen> createState() => _CirclesAdminScreenState();
}

class _CirclesAdminScreenState extends State<CirclesAdminScreen> {
  List<CircleSummary>? _circles;
  String? _error;
  bool _busy = false;

  AdminApi get _api => widget.auth.api;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final list = await _api.circles();
      if (mounted) setState(() => _circles = list);
    } catch (e) {
      if (mounted) setState(() => _error = errText(e));
    }
  }

  /// ينفّذ عملية إدارية ويعرض خطأ الخادم كما هو، ثم يعيد التحميل.
  Future<bool> _run(Future<void> Function() op, {String? success}) async {
    setState(() => _busy = true);
    try {
      await op();
      if (success != null && mounted) toast(context, success);
      await _load();
      return true;
    } catch (e) {
      if (mounted) toast(context, errText(e));
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reorder(int oldIndex, int newIndex) async {
    final list = [..._circles!];
    if (newIndex > oldIndex) newIndex -= 1;
    final item = list.removeAt(oldIndex);
    list.insert(newIndex, item);
    setState(() => _circles = list); // يظهر الترتيب فوراً
    final ok = await _run(() => _api.reorderCircles([for (final c in list) c.id]));
    if (!ok) await _load(); // رجوع للترتيب الفعلي عند الفشل
  }

  // ── نموذج إضافة/تعديل ──
  Future<void> _form({CircleSummary? circle}) async {
    final name = TextEditingController(text: circle?.name ?? '');
    final desc = TextEditingController(text: circle?.description ?? '');
    final wa = TextEditingController();
    final newTeacher = TextEditingController();
    List<TeacherRef> teachers = const [];
    int? teacherId = circle?.teacher?.id;
    if (circle == null) {
      try {
        teachers = await _api.teachers();
      } catch (_) {/* نكمل بلا قائمة؛ يمكن كتابة أستاذ جديد */}
    }
    if (!mounted) return;

    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          title: Text(circle == null ? 'إضافة حلقة' : 'تعديل الحلقة'),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              TextField(controller: name, decoration: const InputDecoration(labelText: 'اسم الحلقة')),
              const SizedBox(height: 10),
              TextField(controller: desc, decoration: const InputDecoration(labelText: 'وصف مختصر (اختياري)')),
              const SizedBox(height: 10),
              TextField(
                controller: wa,
                textDirection: TextDirection.ltr,
                decoration: InputDecoration(labelText: 'رابط مجموعة واتساب', hintText: circle == null ? 'اختياري' : 'اتركه فارغاً لعدم التغيير'),
              ),
              if (circle == null) ...[
                const SizedBox(height: 10),
                DropdownButtonFormField<int?>(
                  initialValue: teacherId,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'الأستاذ المسؤول'),
                  items: [
                    const DropdownMenuItem<int?>(value: null, child: Text('بدون أستاذ')),
                    for (final t in teachers) DropdownMenuItem<int?>(value: t.id, child: Text(t.name, overflow: TextOverflow.ellipsis)),
                  ],
                  onChanged: (v) => setD(() => teacherId = v),
                ),
                const SizedBox(height: 10),
                TextField(controller: newTeacher, decoration: const InputDecoration(labelText: 'أو أستاذ جديد (يُنشأ باسمه)')),
              ],
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('إلغاء')),
            TextButton(
              onPressed: () {
                if (name.text.trim().isEmpty) return;
                Navigator.pop(ctx, true);
              },
              child: const Text('حفظ'),
            ),
          ],
        ),
      ),
    );
    final vName = name.text, vDesc = desc.text, vWa = wa.text, vNew = newTeacher.text;
    if (saved != true) return;

    if (circle == null) {
      final maxOrder = (_circles ?? const []).length;
      await _run(
        () => _api.createCircle(
          name: vName,
          displayOrder: maxOrder + 1,
          description: vDesc,
          teacherId: vNew.trim().isEmpty ? teacherId : null,
          newTeacherName: vNew,
          whatsappInvite: vWa,
        ),
        success: 'أُضيفت الحلقة',
      );
    } else {
      await _run(() => _api.updateCircle(circle.id, name: vName, description: vDesc, whatsappInvite: vWa), success: 'حُفظ التعديل');
    }
  }

  // ── ربط الأستاذ ──
  Future<void> _teacherSheet(CircleSummary c) async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.person_pin_rounded), title: const Text('تعيين الأستاذ المسؤول'), onTap: () => Navigator.pop(ctx, 'permanent')),
          ListTile(leading: const Icon(Icons.swap_horiz_rounded), title: const Text('أستاذ بديل لهذا اليوم'), onTap: () => Navigator.pop(ctx, 'temporary')),
          if (c.substitute != null)
            ListTile(leading: const Icon(Icons.undo_rounded), title: const Text('إلغاء البديل'), onTap: () => Navigator.pop(ctx, 'cancel_sub')),
          if (c.teacher != null)
            ListTile(
              leading: const Icon(Icons.person_remove_rounded, color: AppColors.error),
              title: const Text('إزالة الأستاذ'),
              onTap: () => Navigator.pop(ctx, 'clear'),
            ),
        ]),
      ),
    );
    if (choice == null || !mounted) return;

    if (choice == 'clear') {
      if (!await confirmDialog(context, 'إزالة الأستاذ', 'إزالة أستاذ «${c.name}»؟', action: 'إزالة', danger: true)) return;
      await _run(() => _api.setCircleTeacher(c.id, mode: 'clear'), success: 'أُزيل الأستاذ');
      return;
    }
    if (choice == 'cancel_sub') {
      await _run(() => _api.setCircleTeacher(c.id, mode: 'temporary'), success: 'أُلغي البديل'); // بلا أستاذ ⇒ يلغي الربط المؤقت
      return;
    }

    List<TeacherRef> teachers;
    try {
      teachers = await _api.teachers();
    } catch (e) {
      if (mounted) toast(context, errText(e));
      return;
    }
    if (!mounted) return;
    final newName = TextEditingController();
    int? picked;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setD) => AlertDialog(
          title: Text(choice == 'permanent' ? 'الأستاذ المسؤول' : 'بديل اليوم'),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              DropdownButtonFormField<int?>(
                initialValue: picked,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'اختر أستاذاً'),
                items: [for (final t in teachers) DropdownMenuItem<int?>(value: t.id, child: Text(t.name, overflow: TextOverflow.ellipsis))],
                onChanged: (v) => setD(() => picked = v),
              ),
              const SizedBox(height: 10),
              TextField(controller: newName, decoration: const InputDecoration(labelText: 'أو أستاذ جديد (يُنشأ باسمه)')),
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('إلغاء')),
            TextButton(
              onPressed: () {
                if (picked == null && newName.text.trim().isEmpty) return;
                Navigator.pop(ctx, true);
              },
              child: const Text('حفظ'),
            ),
          ],
        ),
      ),
    );
    final vNew = newName.text;
    if (ok != true) return;
    await _run(
      () => _api.setCircleTeacher(
        c.id,
        mode: choice,
        teacherId: vNew.trim().isEmpty ? picked : null,
        newTeacherName: vNew,
        date: choice == 'temporary' ? isoDate(today()) : null,
      ),
      success: 'حُفظ الربط',
    );
  }

  Future<void> _delete(CircleSummary c) async {
    final msg = c.studentCount > 0
        ? 'ستُحذف «${c.name}» ويبقى طلابها (${c.studentCount}) بلا حلقة، وسجلاتهم محفوظة. متابعة؟'
        : 'حذف «${c.name}»؟';
    if (!await confirmDialog(context, 'حذف الحلقة', msg, action: 'حذف', danger: true)) return;
    int moved = 0;
    final ok = await _run(() async => moved = await _api.deleteCircle(c.id));
    if (ok && mounted) toast(context, moved > 0 ? 'حُذفت الحلقة وبقي $moved طالب بلا حلقة' : 'حُذفت الحلقة');
  }

  void _menu(CircleSummary c) {
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.edit_rounded), title: const Text('تعديل الاسم والوصف'), onTap: () { Navigator.pop(ctx); _form(circle: c); }),
          ListTile(leading: const Icon(Icons.person_pin_rounded), title: const Text('الأستاذ'), onTap: () { Navigator.pop(ctx); _teacherSheet(c); }),
          ListTile(
            leading: const Icon(Icons.delete_outline_rounded, color: AppColors.error),
            title: const Text('حذف الحلقة', style: TextStyle(color: AppColors.error)),
            onTap: () { Navigator.pop(ctx); _delete(c); },
          ),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final list = _circles;
    return Scaffold(
      appBar: AppBar(title: const Text('إدارة الحلقات', style: TextStyle(fontWeight: FontWeight.w700))),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _busy ? null : () => _form(),
        icon: const Icon(Icons.add_rounded),
        label: const Text('حلقة جديدة'),
      ),
      body: Stack(children: [
        if (_error != null && list == null)
          ErrorRetry(message: _error!, onRetry: _load)
        else if (list == null)
          const Center(child: CircularProgressIndicator(color: AppColors.primary))
        else if (list.isEmpty)
          const EmptyState('لا توجد حلقات بعد.')
        else
          RefreshIndicator(
            color: AppColors.primary,
            onRefresh: _load,
            child: ReorderableListView.builder(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
              itemCount: list.length,
              onReorder: _busy ? (_, __) {} : _reorder,
              itemBuilder: (_, i) {
                final c = list[i];
                final teacher = c.substitute != null ? '${c.substitute!.name} (بديل اليوم)' : (c.teacher?.name ?? 'بلا أستاذ');
                return Padding(
                  key: ValueKey(c.id),
                  padding: const EdgeInsets.only(bottom: 8),
                  child: AppCard(
                    onTap: () => _menu(c),
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    child: Row(children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(c.name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: AppColors.primaryDeep)),
                          Text('$teacher • ${c.studentCount} طالب', style: const TextStyle(fontSize: 12.5, color: AppColors.muted)),
                        ]),
                      ),
                      ReorderableDragStartListener(index: i, child: const Icon(Icons.drag_indicator_rounded, color: AppColors.muted)),
                    ]),
                  ),
                );
              },
            ),
          ),
        if (_busy) const Positioned(top: 0, left: 0, right: 0, child: LinearProgressIndicator(minHeight: 3)),
      ]),
    );
  }
}
