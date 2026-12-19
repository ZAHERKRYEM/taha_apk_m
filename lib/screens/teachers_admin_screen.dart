import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/auth.dart';
import '../core/util.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// إدارة الأساتذة (teachers.manage): إضافة وتعديل (الاسم والهاتف) وحذف.
/// الخادم يمنع حذف أستاذ مرتبط بحلقة أو دورة، وتصل رسالته العربية كما هي.
class TeachersAdminScreen extends StatefulWidget {
  final AuthState auth;
  const TeachersAdminScreen({super.key, required this.auth});

  @override
  State<TeachersAdminScreen> createState() => _TeachersAdminScreenState();
}

class _TeachersAdminScreenState extends State<TeachersAdminScreen> {
  List<TeacherRef>? _teachers;
  String? _error;
  bool _busy = false;
  String _q = '';

  AdminApi get _api => widget.auth.api;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final list = await _api.teachers();
      if (mounted) setState(() => _teachers = list);
    } catch (e) {
      if (mounted) setState(() => _error = errText(e));
    }
  }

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

  Future<void> _form({TeacherRef? teacher}) async {
    final name = TextEditingController(text: teacher?.name ?? '');
    final phone = TextEditingController(text: teacher?.phone ?? '');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(teacher == null ? 'إضافة أستاذ' : 'تعديل الأستاذ'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: name, decoration: const InputDecoration(labelText: 'اسم الأستاذ')),
            const SizedBox(height: 10),
            TextField(
              controller: phone,
              keyboardType: TextInputType.phone,
              textDirection: TextDirection.ltr,
              decoration: const InputDecoration(labelText: 'رقم الهاتف (اختياري)'),
            ),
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
    );
    final vName = name.text, vPhone = phone.text;
    if (ok != true) return;
    if (teacher == null) {
      await _run(() => _api.createTeacher(name: vName, phone: vPhone), success: 'أُضيف الأستاذ');
    } else {
      await _run(() => _api.updateTeacher(teacher.id, name: vName, phone: vPhone), success: 'حُفظ التعديل');
    }
  }

  Future<void> _delete(TeacherRef t) async {
    if (t.circleCount > 0) {
      toast(context, 'لا يمكن حذف «${t.name}» لأنه مرتبط بـ ${t.circleCount} حلقة — أزِل ربطه أولاً.');
      return;
    }
    if (!await confirmDialog(context, 'حذف الأستاذ', 'حذف «${t.name}»؟', action: 'حذف', danger: true)) return;
    await _run(() => _api.deleteTeacher(t.id), success: 'حُذف الأستاذ');
  }

  void _menu(TeacherRef t) {
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.edit_rounded), title: const Text('تعديل'), onTap: () { Navigator.pop(ctx); _form(teacher: t); }),
          ListTile(
            leading: const Icon(Icons.delete_outline_rounded, color: AppColors.error),
            title: const Text('حذف', style: TextStyle(color: AppColors.error)),
            onTap: () { Navigator.pop(ctx); _delete(t); },
          ),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final all = _teachers;
    final q = _q.trim();
    final list = all == null ? null : (q.isEmpty ? all : all.where((t) => t.name.contains(q)).toList());
    return Scaffold(
      appBar: AppBar(title: const Text('إدارة الأساتذة', style: TextStyle(fontWeight: FontWeight.w700))),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _busy ? null : () => _form(),
        icon: const Icon(Icons.add_rounded),
        label: const Text('أستاذ جديد'),
      ),
      body: Stack(children: [
        if (_error != null && all == null)
          ErrorRetry(message: _error!, onRetry: _load)
        else if (list == null)
          const Center(child: CircularProgressIndicator(color: AppColors.primary))
        else
          Column(children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
              child: TextField(
                onChanged: (v) => setState(() => _q = v),
                decoration: const InputDecoration(prefixIcon: Icon(Icons.search_rounded), hintText: 'بحث بالاسم'),
              ),
            ),
            Expanded(
              child: list.isEmpty
                  ? EmptyState(all!.isEmpty ? 'لا يوجد أساتذة بعد.' : 'لا نتائج مطابقة.')
                  : RefreshIndicator(
                      color: AppColors.primary,
                      onRefresh: _load,
                      child: ListView.separated(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
                        itemCount: list.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 8),
                        itemBuilder: (_, i) {
                          final t = list[i];
                          return AppCard(
                            onTap: () => _menu(t),
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(t.name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: AppColors.primaryDeep)),
                              Text(
                                [if (t.circleCount > 0) '${t.circleCount} حلقة' else 'بلا حلقة', if (t.phone.isNotEmpty) t.phone].join(' • '),
                                style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
                              ),
                            ]),
                          );
                        },
                      ),
                    ),
            ),
          ]),
        if (_busy) const Positioned(top: 0, left: 0, right: 0, child: LinearProgressIndicator(minHeight: 3)),
      ]),
    );
  }
}
