import 'dart:async';

import 'package:flutter/material.dart';

import '../core/app_models.dart';
import '../core/auth.dart';
import '../core/util.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'student_form_screen.dart';
import 'student_profile_screen.dart';

const _statuses = <(String, String)>[
  ('active', 'النشطون'),
  ('waiting', 'الانتظار'),
  ('withdrawn', 'المفصولون'),
  ('parked', 'الحاوية'),
];

/// بحث الطلاب وقوائمهم (النشطون، الانتظار، المفصولون، الحاوية المؤقتة) مع إضافة طالب.
class StudentsScreen extends StatefulWidget {
  final AuthState auth;
  const StudentsScreen({super.key, required this.auth});

  @override
  State<StudentsScreen> createState() => _StudentsScreenState();
}

class _StudentsScreenState extends State<StudentsScreen> {
  static const _pageSize = 50;
  final _search = TextEditingController();
  Timer? _debounce;
  String _status = 'active';
  int? _circleId;
  List<CircleSummary> _circles = [];
  final List<StudentItem> _items = [];
  int _total = 0;
  bool _loading = true;
  bool _loadingMore = false;
  String? _error;
  int _gen = 0;

  bool get _manage => widget.auth.user!.can('students.manage');

  @override
  void initState() {
    super.initState();
    _loadCircles();
    _load(reset: true);
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  Future<void> _loadCircles() async {
    try {
      final c = await widget.auth.api.circles();
      if (mounted) setState(() => _circles = c);
    } catch (_) {}
  }

  Future<void> _load({bool reset = false}) async {
    final gen = ++_gen;
    if (reset) {
      setState(() {
        _loading = true;
        _error = null;
      });
    } else {
      setState(() => _loadingMore = true);
    }
    try {
      final page = await widget.auth.api.students(
        q: _search.text,
        circleId: _circleId,
        status: _status,
        limit: _pageSize,
        offset: reset ? 0 : _items.length,
      );
      if (!mounted || gen != _gen) return;
      setState(() {
        if (reset) _items.clear();
        _items.addAll(page.students);
        _total = page.total;
      });
    } catch (e) {
      if (!mounted || gen != _gen) return;
      if (reset) {
        setState(() => _error = errText(e));
      } else {
        toast(context, errText(e));
      }
    } finally {
      if (mounted && gen == _gen) {
        setState(() {
          _loading = false;
          _loadingMore = false;
        });
      }
    }
  }

  void _onSearch(String _) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true));
  }

  Future<void> _open(StudentItem s) async {
    final changed = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(builder: (_) => StudentProfileScreen(auth: widget.auth, studentId: s.id, studentName: s.name)),
    );
    if (changed == true && mounted) _load(reset: true);
  }

  Future<void> _add() async {
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(builder: (_) => StudentFormScreen(auth: widget.auth, circles: _circles)),
    );
    if (saved == true && mounted) {
      toast(context, 'تمت إضافة الطالب.');
      _load(reset: true);
    }
  }

  /// إعادة مفصول أو إسناد طالب من الانتظار: اختيار الحلقة ثم الإرسال.
  Future<void> _assign(StudentItem s) async {
    final withdrawn = _status == 'withdrawn';
    final picked = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: Colors.white,
      builder: (ctx) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: [
            Padding(padding: const EdgeInsets.all(16), child: Text(withdrawn ? 'إعادة «${s.name}» إلى' : 'إسناد «${s.name}» إلى', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700))),
            if (withdrawn) ListTile(leading: const Icon(Icons.inventory_2_outlined), title: const Text('الحاوية المؤقتة'), onTap: () => Navigator.pop(ctx, 'park')),
            for (final c in _circles) ListTile(leading: const Icon(Icons.groups_rounded), title: Text(c.name), onTap: () => Navigator.pop(ctx, '${c.id}')),
          ],
        ),
      ),
    );
    if (picked == null || !mounted) return;
    try {
      if (withdrawn) {
        await widget.auth.api.post('students/reinstate/', {'student_id': s.id, 'circle_id': picked});
      } else {
        await widget.auth.api.post('students/waiting/move/', {'student_id': s.id, 'circle_id': int.parse(picked)});
      }
      if (mounted) {
        toast(context, 'تم.');
        _load(reset: true);
      }
    } catch (e) {
      if (mounted) toast(context, errText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: _manage
          ? FloatingActionButton.extended(onPressed: _add, backgroundColor: AppColors.primary, foregroundColor: Colors.white, icon: const Icon(Icons.person_add_alt_1_rounded), label: const Text('طالب'))
          : null,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
            child: TextField(
              controller: _search,
              onChanged: _onSearch,
              decoration: InputDecoration(
                hintText: 'ابحث بالاسم…',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _search.text.isEmpty
                    ? null
                    : IconButton(
                        icon: const Icon(Icons.close_rounded),
                        onPressed: () {
                          _search.clear();
                          _load(reset: true);
                        },
                      ),
              ),
            ),
          ),
          if (_manage)
            SizedBox(
              height: 44,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                children: [
                  for (final (key, label) in _statuses)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
                      child: ChoiceChip(
                        label: Text(label),
                        selected: _status == key,
                        selectedColor: AppColors.accentLight,
                        onSelected: (_) {
                          setState(() => _status = key);
                          _load(reset: true);
                        },
                      ),
                    ),
                ],
              ),
            ),
          if (_circles.isNotEmpty)
            SizedBox(
              height: 44,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 12),
                children: [
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
                    child: ChoiceChip(
                      label: const Text('كل الحلقات'),
                      selected: _circleId == null,
                      selectedColor: AppColors.accentLight,
                      onSelected: (_) {
                        setState(() => _circleId = null);
                        _load(reset: true);
                      },
                    ),
                  ),
                  for (final c in _circles)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
                      child: ChoiceChip(
                        label: Text(c.name),
                        selected: _circleId == c.id,
                        selectedColor: AppColors.accentLight,
                        onSelected: (_) {
                          setState(() => _circleId = c.id);
                          _load(reset: true);
                        },
                      ),
                    ),
                ],
              ),
            ),
          Expanded(child: _list()),
        ],
      ),
    );
  }

  Widget _list() {
    if (_loading) return const Center(child: CircularProgressIndicator(color: AppColors.primary));
    if (_error != null) return ErrorRetry(message: _error!, onRetry: () => _load(reset: true));
    if (_items.isEmpty) return const EmptyState('لا توجد نتائج.', icon: Icons.person_search_rounded);
    final more = _items.length < _total;
    return RefreshIndicator(
      color: AppColors.primary,
      onRefresh: () => _load(reset: true),
      child: ListView.builder(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 90),
        itemCount: _items.length + 1,
        itemBuilder: (context, i) {
          if (i == _items.length) {
            if (!more) return Padding(padding: const EdgeInsets.all(12), child: Center(child: Text('$_total طالب', style: const TextStyle(color: AppColors.muted, fontSize: 12.5))));
            return Padding(
              padding: const EdgeInsets.all(8),
              child: Center(child: _loadingMore ? const CircularProgressIndicator(color: AppColors.primary) : OutlinedButton(onPressed: () => _load(), child: const Text('تحميل المزيد'))),
            );
          }
          final s = _items[i];
          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: AppCard(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              onTap: () => _open(s),
              child: Row(
                children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(s.name, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: AppColors.primaryDeep)),
                      Text(
                        [if (s.circleName.isNotEmpty) s.circleName, if (s.age != null) '${s.age} سنة'].join(' • '),
                        style: const TextStyle(fontSize: 12.5, color: AppColors.muted),
                      ),
                    ]),
                  ),
                  if (_manage && (_status == 'withdrawn' || _status == 'waiting'))
                    TextButton(onPressed: () => _assign(s), child: Text(_status == 'withdrawn' ? 'إعادة' : 'إسناد'))
                  else
                    const Icon(Icons.chevron_left_rounded, color: AppColors.muted),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}
