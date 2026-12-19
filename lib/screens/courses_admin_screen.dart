import 'dart:async';

import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/auth.dart';
import '../core/util.dart';
import '../theme.dart';
import '../widgets/common.dart';

typedef _CourseRow = ({String name, int students, List<String> teachers});

/// الدورات (courses.manage): عرض وإضافة. الخادم لا يوفّر بعد تعديل الدورة أو حذفها
/// أو عرض طلابها عبر `/api/app/v1/`، فلا تُعرض هنا أزرار لها.
class CoursesAdminScreen extends StatefulWidget {
  final AuthState auth;
  const CoursesAdminScreen({super.key, required this.auth});

  @override
  State<CoursesAdminScreen> createState() => _CoursesAdminScreenState();
}

class _CoursesAdminScreenState extends State<CoursesAdminScreen> {
  List<_CourseRow>? _rows;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final body = await widget.auth.api.get('courses/');
      final rows = <_CourseRow>[
        for (final c in (body['courses'] as List? ?? const []).cast<Map<String, dynamic>>())
          (
            name: (c['name'] as String?) ?? '',
            students: (c['student_count'] as num?)?.toInt() ?? 0,
            teachers: [for (final t in (c['teachers'] as List? ?? const []).cast<Map<String, dynamic>>()) '${t['name']}'],
          ),
      ];
      if (mounted) setState(() => _rows = rows);
    } catch (e) {
      if (mounted) setState(() => _error = errText(e));
    }
  }

  Future<void> _add() async {
    final ok = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => CourseFormScreen(auth: widget.auth)));
    if (ok == true) {
      if (mounted) toast(context, 'أُضيفت الدورة');
      await _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final rows = _rows;
    return Scaffold(
      appBar: AppBar(title: const Text('إدارة الدورات', style: TextStyle(fontWeight: FontWeight.w700))),
      floatingActionButton: FloatingActionButton.extended(onPressed: _add, icon: const Icon(Icons.add_rounded), label: const Text('دورة جديدة')),
      body: _error != null && rows == null
          ? ErrorRetry(message: _error!, onRetry: _load)
          : rows == null
              ? const Center(child: CircularProgressIndicator(color: AppColors.primary))
              : rows.isEmpty
                  ? const EmptyState('لا توجد دورات بعد.')
                  : RefreshIndicator(
                      color: AppColors.primary,
                      onRefresh: _load,
                      child: ListView.separated(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
                        itemCount: rows.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 8),
                        itemBuilder: (_, i) {
                          final r = rows[i];
                          return AppCard(
                            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(r.name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: AppColors.primaryDeep)),
                              Text(
                                ['${r.students} طالب', if (r.teachers.isNotEmpty) r.teachers.join('، ')].join(' • '),
                                style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
                              ),
                            ]),
                          );
                        },
                      ),
                    ),
    );
  }
}

/// نموذج إضافة دورة: الاسم والوصف والأساتذة (من الموجودين أو اسم جديد) والطلاب المشاركون.
class CourseFormScreen extends StatefulWidget {
  final AuthState auth;
  const CourseFormScreen({super.key, required this.auth});

  @override
  State<CourseFormScreen> createState() => _CourseFormScreenState();
}

class _CourseFormScreenState extends State<CourseFormScreen> {
  final _name = TextEditingController();
  final _desc = TextEditingController();
  final _newTeacher = TextEditingController();
  List<TeacherRef> _teachers = const [];
  final Set<int> _pickedTeachers = {};
  Map<int, String> _students = {};
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    widget.auth.api.teachers().then((t) {
      if (mounted) setState(() => _teachers = t);
    }).catchError((Object _) {/* نكمل: يمكن كتابة أستاذ جديد */});
  }

  @override
  void dispose() {
    _name.dispose();
    _desc.dispose();
    _newTeacher.dispose();
    super.dispose();
  }

  Future<void> _pickStudents() async {
    final r = await Navigator.of(context).push<Map<int, String>>(
      MaterialPageRoute(builder: (_) => _StudentPicker(auth: widget.auth, initial: _students)),
    );
    if (r != null && mounted) setState(() => _students = r);
  }

  Future<void> _save() async {
    if (_name.text.trim().isEmpty) {
      setState(() => _error = 'اكتب اسم الدورة.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.auth.api.createCourse(
        name: _name.text,
        description: _desc.text,
        teacherIds: _pickedTeachers.toList(),
        newTeacherName: _newTeacher.text,
        studentIds: _students.keys.toList(),
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) setState(() => _error = errText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('دورة جديدة', style: TextStyle(fontWeight: FontWeight.w700))),
      body: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
        TextField(controller: _name, decoration: const InputDecoration(labelText: 'اسم الدورة / الدرس')),
        const SizedBox(height: 12),
        TextField(controller: _desc, decoration: const InputDecoration(labelText: 'وصف مختصر (اختياري)')),
        const SectionTitle('الأساتذة / المحاضرون'),
        if (_teachers.isNotEmpty)
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final t in _teachers)
              FilterChip(
                label: Text(t.name),
                selected: _pickedTeachers.contains(t.id),
                onSelected: (v) => setState(() => v ? _pickedTeachers.add(t.id) : _pickedTeachers.remove(t.id)),
              ),
          ]),
        const SizedBox(height: 10),
        TextField(controller: _newTeacher, decoration: const InputDecoration(labelText: 'أو أستاذ جديد (يُنشأ باسمه)')),
        const SectionTitle('الطلاب المشاركون'),
        OutlinedButton.icon(
          onPressed: _pickStudents,
          icon: const Icon(Icons.people_alt_rounded),
          label: Text(_students.isEmpty ? 'اختيار الطلاب' : 'تم اختيار ${_students.length} — تعديل'),
        ),
        if (_error != null) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: AppColors.errorBg, borderRadius: BorderRadius.circular(10)),
            child: Text(_error!, style: const TextStyle(color: AppColors.error, fontSize: 12.5)),
          ),
        ],
        const SizedBox(height: 16),
        ElevatedButton(
          onPressed: _busy ? null : _save,
          child: _busy
              ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2.2, color: Colors.white))
              : const Text('حفظ الدورة'),
        ),
      ]),
    );
  }
}

/// اختيار طلاب بالبحث (الطلاب النشطون فقط)؛ يعيد {id: الاسم} للمحدَّدين.
class _StudentPicker extends StatefulWidget {
  final AuthState auth;
  final Map<int, String> initial;
  const _StudentPicker({required this.auth, required this.initial});

  @override
  State<_StudentPicker> createState() => _StudentPickerState();
}

class _StudentPickerState extends State<_StudentPicker> {
  late final Map<int, String> _selected = {...widget.initial};
  List<({int id, String name, String circle})> _items = const [];
  Timer? _debounce;
  String _q = '';
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _search();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  Future<void> _search() async {
    final q = _q;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final page = await widget.auth.api.students(q: q, limit: 100);
      if (!mounted || q != _q) return;
      setState(() {
        _items = [for (final s in page.students) (id: s.id, name: s.name, circle: s.circleName)];
        _loading = false;
      });
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = errText(e);
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('الطلاب (${_selected.length})', style: const TextStyle(fontWeight: FontWeight.w700)),
        actions: [TextButton(onPressed: () => Navigator.pop(context, _selected), child: const Text('تم'))],
      ),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: TextField(
            onChanged: (v) {
              _q = v.trim();
              _debounce?.cancel();
              _debounce = Timer(const Duration(milliseconds: 350), _search);
            },
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search_rounded), hintText: 'ابحث باسم الطالب'),
          ),
        ),
        Expanded(
          child: _error != null
              ? ErrorRetry(message: _error!, onRetry: _search)
              : _loading
                  ? const Center(child: CircularProgressIndicator(color: AppColors.primary))
                  : _items.isEmpty
                      ? const EmptyState('لا نتائج.')
                      : ListView.builder(
                          itemCount: _items.length,
                          itemBuilder: (_, i) {
                            final s = _items[i];
                            return CheckboxListTile(
                              value: _selected.containsKey(s.id),
                              title: Text(s.name),
                              subtitle: s.circle.isEmpty ? null : Text(s.circle, style: const TextStyle(fontSize: 12, color: AppColors.muted)),
                              onChanged: (v) => setState(() => v == true ? _selected[s.id] = s.name : _selected.remove(s.id)),
                            );
                          },
                        ),
        ),
      ]),
    );
  }
}
