import 'package:flutter/material.dart';

import '../core/auth.dart';
import '../core/util.dart';
import '../theme.dart';
import '../widgets/common.dart';

typedef _Row = ({String title, String subtitle});

/// قائمة قراءة فقط (الأساتذة / الدورات) — تُوسَّع لاحقاً بالإضافة والتعديل.
class ReadOnlyListScreen extends StatefulWidget {
  final AuthState auth;
  final String title;
  final Future<List<_Row>> Function() loader;
  final String emptyText;

  const ReadOnlyListScreen._({required this.auth, required this.title, required this.loader, required this.emptyText});

  factory ReadOnlyListScreen.teachers(AuthState auth) => ReadOnlyListScreen._(
        auth: auth,
        title: 'الأساتذة',
        emptyText: 'لا يوجد أساتذة.',
        loader: () async {
          final body = await auth.api.get('teachers/');
          return [
            for (final t in (body['teachers'] as List? ?? const []).cast<Map<String, dynamic>>())
              (
                title: (t['name'] as String?) ?? '',
                subtitle: [
                  '${(t['circle_count'] as num?)?.toInt() ?? 0} حلقة',
                  if (((t['phone'] as String?) ?? '').isNotEmpty) t['phone'] as String,
                ].join(' • '),
              ),
          ];
        },
      );

  factory ReadOnlyListScreen.courses(AuthState auth) => ReadOnlyListScreen._(
        auth: auth,
        title: 'الدورات',
        emptyText: 'لا توجد دورات.',
        loader: () async {
          final body = await auth.api.get('courses/');
          return [
            for (final c in (body['courses'] as List? ?? const []).cast<Map<String, dynamic>>())
              (
                title: (c['name'] as String?) ?? '',
                subtitle: [
                  '${(c['student_count'] as num?)?.toInt() ?? 0} طالب',
                  ...((c['teachers'] as List? ?? const []).cast<Map<String, dynamic>>().map((t) => '${t['name']}')),
                ].join(' • '),
              ),
          ];
        },
      );

  @override
  State<ReadOnlyListScreen> createState() => _ReadOnlyListScreenState();
}

class _ReadOnlyListScreenState extends State<ReadOnlyListScreen> {
  List<_Row>? _rows;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final rows = await widget.loader();
      if (mounted) setState(() => _rows = rows);
    } catch (e) {
      if (mounted) setState(() => _error = errText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final rows = _rows;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title, style: const TextStyle(fontWeight: FontWeight.w700))),
      body: _error != null && rows == null
          ? ErrorRetry(message: _error!, onRetry: _load)
          : rows == null
              ? const Center(child: CircularProgressIndicator(color: AppColors.primary))
              : rows.isEmpty
                  ? EmptyState(widget.emptyText)
                  : RefreshIndicator(
                      color: AppColors.primary,
                      onRefresh: _load,
                      child: ListView.separated(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.all(16),
                        itemCount: rows.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 8),
                        itemBuilder: (_, i) => AppCard(
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(rows[i].title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: AppColors.primaryDeep)),
                            if (rows[i].subtitle.isNotEmpty) Text(rows[i].subtitle, style: const TextStyle(fontSize: 12.5, color: AppColors.muted)),
                          ]),
                        ),
                      ),
                    ),
    );
  }
}
