import 'package:flutter/material.dart';

import '../core/auth.dart';
import '../core/util.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// المساعد الإحصائي (assistant.use): سؤال بالعربية ⇒ جدول إحصائي.
/// الخادم يحوّل السؤال إلى مواصفة منظّمة ويُنفّذها بمحرّك الإحصائيات نفسه،
/// فتتطابق الأرقام مع صفحة الإحصاءات.
class AssistantScreen extends StatefulWidget {
  final AuthState auth;
  const AssistantScreen({super.key, required this.auth});

  @override
  State<AssistantScreen> createState() => _AssistantScreenState();
}

class _AssistantScreenState extends State<AssistantScreen> {
  static const _examples = [
    'من هم الطلاب الأكثر غياباً هذا الشهر؟',
    'رتّب الحلقات حسب نسبة الحضور في آخر 3 أشهر',
    'من غاب أكثر من 3 مرات في الشهر الماضي؟',
    'كم آية سمّع كل طالب هذا الشهر؟',
    'نسبة حضور الأساتذة شهرياً',
  ];

  final _controller = TextEditingController();
  bool _busy = false;
  String? _error;
  Map<String, dynamic>? _result;
  List<String> _warnings = const [];

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _ask([String? preset]) async {
    if (preset != null) _controller.text = preset;
    final text = _controller.text.trim();
    if (text.isEmpty || _busy) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final body = await widget.auth.api.post('assistant/ask/', {'question': text});
      if (!mounted) return;
      setState(() {
        _result = (body['result'] as Map?)?.cast<String, dynamic>();
        _warnings = [for (final w in (body['warnings'] as List? ?? const [])) '$w'];
      });
    } catch (e) {
      if (mounted) setState(() => _error = errText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  static String _fmt(Object? v, String? kind) {
    if (v == null) return '—';
    if (v is num) {
      final s = (v.isFinite && v == v.roundToDouble()) ? v.toInt().toString() : v.toStringAsFixed(1);
      return kind == 'pct' ? '$s%' : s;
    }
    return '$v';
  }

  DataRow _dataRow(List cells, List<Map<String, dynamic>> cols, {bool bold = false}) {
    return DataRow(
      cells: [
        for (var i = 0; i < cols.length; i++)
          DataCell(Text(
            _fmt(i < cells.length ? cells[i] : null, cols[i]['kind'] as String?),
            style: bold ? const TextStyle(fontWeight: FontWeight.w700) : null,
          )),
      ],
    );
  }

  Widget _resultView(Map<String, dynamic> r) {
    final cols = [for (final c in (r['columns'] as List? ?? const [])) (c as Map).cast<String, dynamic>()];
    final rows = [for (final row in (r['rows'] as List? ?? const [])) row as List];
    final summary = r['summary'] as List?;
    final notes = [for (final n in (r['notes'] as List? ?? const [])) '$n', ..._warnings];
    final understood = (r['understood'] as String?) ?? '';
    final title = (r['title'] as String?) ?? 'النتيجة';
    final count = (r['row_count'] as num?)?.toInt() ?? rows.length;

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SectionTitle(title),
      if (understood.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: AppCard(
            color: AppColors.bgAlt,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            child: Text('كيف فهمتُ سؤالك: $understood', style: const TextStyle(fontSize: 12.5, color: AppColors.ink)),
          ),
        ),
      if (cols.isEmpty || rows.isEmpty)
        const SizedBox(height: 160, child: EmptyState('لا نتائج مطابقة.'))
      else
        AppCard(
          padding: const EdgeInsets.all(6),
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: DataTable(
              columnSpacing: 18,
              headingRowHeight: 40,
              dataRowMinHeight: 38,
              dataRowMaxHeight: 48,
              columns: [
                for (final c in cols)
                  DataColumn(label: Text('${c['label'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.primaryDeep))),
              ],
              rows: [
                for (final row in rows) _dataRow(row, cols),
                if (summary != null) _dataRow(summary, cols, bold: true),
              ],
            ),
          ),
        ),
      Padding(
        padding: const EdgeInsets.only(top: 8, left: 4, right: 4),
        child: Text('عدد الصفوف: $count', style: const TextStyle(fontSize: 12, color: AppColors.muted)),
      ),
      for (final n in notes)
        Padding(
          padding: const EdgeInsets.only(top: 4, left: 4, right: 4),
          child: Text('• $n', style: const TextStyle(fontSize: 12, color: AppColors.muted)),
        ),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final r = _result;
    return Scaffold(
      appBar: AppBar(title: const Text('المساعد الإحصائي', style: TextStyle(fontWeight: FontWeight.w700))),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
        children: [
          const SlowServerBanner(),
          TextField(
            controller: _controller,
            minLines: 2,
            maxLines: 4,
            maxLength: 500,
            textInputAction: TextInputAction.newline,
            decoration: const InputDecoration(hintText: 'اكتب سؤالك عن الحضور أو السبر أو التسميع…'),
          ),
          const SizedBox(height: 6),
          SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              onPressed: _busy ? null : () => _ask(),
              icon: _busy
                  ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.auto_awesome_rounded),
              label: Text(_busy ? 'جارٍ التحليل…' : 'اسأل'),
            ),
          ),
          const SectionTitle('أمثلة'),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final e in _examples) ActionChip(label: Text(e, style: const TextStyle(fontSize: 12.5)), onPressed: _busy ? null : () => _ask(e)),
            ],
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 14),
              child: AppCard(
                color: AppColors.errorBg,
                borderColor: AppColors.error,
                child: Text(_error!, style: const TextStyle(color: AppColors.ink)),
              ),
            ),
          if (r != null) _resultView(r),
        ],
      ),
    );
  }
}
