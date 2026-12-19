import 'package:flutter/material.dart';

import '../core/auth.dart';
import '../core/util.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// أدوات المطوّر: حالة الترحيلات وتطبيقها، تحديث الكاش، اختبار الذكاء الاصطناعي،
/// وإرسال نسخة احتياطية إلى تلغرام. كل قسم يظهر حسب القدرة (developer.tools / backup.send).
class DeveloperScreen extends StatefulWidget {
  final AuthState auth;
  const DeveloperScreen({super.key, required this.auth});

  @override
  State<DeveloperScreen> createState() => _DeveloperScreenState();
}

class _DeveloperScreenState extends State<DeveloperScreen> {
  Map<String, dynamic>? _schema;
  String? _error;
  bool _busy = false;

  bool get _canTools => widget.auth.user!.can('developer.tools');
  bool get _canBackup => widget.auth.user!.can('backup.send');

  @override
  void initState() {
    super.initState();
    if (_canTools) _loadSchema();
  }

  Future<void> _loadSchema() async {
    setState(() => _error = null);
    try {
      final body = await widget.auth.api.get('developer/schema/');
      if (mounted) setState(() => _schema = (body['schema'] as Map?)?.cast<String, dynamic>());
    } catch (e) {
      if (mounted) setState(() => _error = errText(e));
    }
  }

  Future<Map<String, dynamic>?> _post(String path) async {
    setState(() => _busy = true);
    try {
      return await widget.auth.api.post(path);
    } catch (e) {
      if (mounted) toast(context, errText(e));
      return null;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _info(String title, String message) {
    return showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: SingleChildScrollView(child: Text(message)),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('حسناً'))],
      ),
    );
  }

  Future<void> _migrate() async {
    if (!await confirmDialog(context, 'تطبيق الترحيلات', 'تطبيق الترحيلات المعلّقة على قاعدة البيانات الآن؟', action: 'تطبيق')) return;
    final body = await _post('developer/migrate/');
    if (body == null || !mounted) return;
    final applied = [for (final a in (body['applied'] as List? ?? const [])) '$a'];
    setState(() => _schema = (body['schema'] as Map?)?.cast<String, dynamic>() ?? _schema);
    toast(context, applied.isEmpty ? 'المخطط محدَّث — لا ترحيلات معلّقة.' : 'طُبِّقت: ${applied.join('، ')}');
  }

  Future<void> _refreshCache() async {
    final body = await _post('developer/cache/refresh/');
    if (body == null || !mounted) return;
    final secs = body['seconds'];
    toast(context, secs == null ? 'حُدّث الكاش.' : 'حُدّث الكاش (${secs is num ? secs.toStringAsFixed(1) : secs} ث).');
  }

  Future<void> _testAi() async {
    final body = await _post('developer/ai/test/');
    if (body == null || !mounted) return;
    await _info('اتصال الذكاء الاصطناعي سليم', 'النموذج: ${body['model'] ?? '—'}\nالعنوان: ${body['base_url'] ?? '—'}\n\nالمواصفة الناتجة:\n${body['spec'] ?? ''}');
  }

  Future<void> _backup() async {
    if (!await confirmDialog(context, 'نسخة احتياطية', 'إرسال نسخة كاملة من البيانات إلى تلغرام الآن؟', action: 'إرسال')) return;
    final body = await _post('developer/backup/telegram/');
    if (body == null || !mounted) return;
    toast(context, (body['msg'] as String?) ?? 'أُرسلت النسخة الاحتياطية.');
  }

  Widget _action(IconData icon, String title, String subtitle, VoidCallback onTap) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: AppCard(
        onTap: _busy ? null : onTap,
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        child: Row(children: [
          Icon(icon, color: AppColors.primaryDark),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: const TextStyle(fontWeight: FontWeight.w600, color: AppColors.ink)),
              Text(subtitle, style: const TextStyle(fontSize: 12, color: AppColors.muted)),
            ]),
          ),
          const Icon(Icons.chevron_left_rounded, color: AppColors.muted),
        ]),
      ),
    );
  }

  Widget _schemaCard() {
    if (_error != null && _schema == null) {
      return AppCard(child: Text(_error!, style: const TextStyle(color: AppColors.error)));
    }
    final s = _schema;
    if (s == null) {
      return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator(color: AppColors.primary)));
    }
    final pending = [for (final p in (s['pending'] as List? ?? const [])) '$p'];
    final missing = [for (final p in (s['missing_tables'] as List? ?? const [])) '$p'];
    final upToDate = s['up_to_date'] == true;
    return AppCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(upToDate ? Icons.check_circle_rounded : Icons.warning_amber_rounded, color: upToDate ? AppColors.success : AppColors.warning),
          const SizedBox(width: 8),
          Expanded(
            child: Text(upToDate ? 'المخطط محدَّث' : 'ترحيلات معلّقة: ${pending.length}', style: const TextStyle(fontWeight: FontWeight.w700, color: AppColors.primaryDeep)),
          ),
          IconButton(onPressed: _busy ? null : _loadSchema, icon: const Icon(Icons.refresh_rounded)),
        ]),
        Text('المحرّك: ${s['engine'] ?? '—'}', style: const TextStyle(fontSize: 12.5, color: AppColors.muted)),
        if (pending.isNotEmpty) Text(pending.join('، '), style: const TextStyle(fontSize: 12.5, color: AppColors.ink)),
        if (missing.isNotEmpty) Text('جداول مفقودة: ${missing.join('، ')}', style: const TextStyle(fontSize: 12.5, color: AppColors.error)),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('أدوات المطوّر', style: TextStyle(fontWeight: FontWeight.w700))),
      body: Stack(children: [
        ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
          children: [
            const SlowServerBanner(),
            if (_canTools) ...[
              const SectionTitle('المخطط والترحيلات'),
              _schemaCard(),
              const SizedBox(height: 8),
              _action(Icons.storage_rounded, 'تطبيق الترحيلات المعلّقة', 'يُشغّل ترحيلات قاعدة البيانات الآن', _migrate),
              const SectionTitle('الصيانة'),
              _action(Icons.cached_rounded, 'تحديث الكاش', 'يمسح كاش الذاكرة ويعيد ملأه', _refreshCache),
              _action(Icons.science_rounded, 'اختبار الذكاء الاصطناعي', 'يتحقق من اتصال المساعد الإحصائي بالنموذج', _testAi),
            ],
            if (_canBackup) ...[
              const SectionTitle('النسخ الاحتياطي'),
              _action(Icons.cloud_upload_rounded, 'إرسال نسخة إلى تلغرام', 'ملف Excel بكل بيانات المسجد', _backup),
            ],
          ],
        ),
        if (_busy) const Positioned(top: 0, left: 0, right: 0, child: LinearProgressIndicator(minHeight: 3)),
      ]),
    );
  }
}
