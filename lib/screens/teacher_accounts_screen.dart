import 'package:flutter/material.dart';

import '../core/auth.dart';
import '../core/util.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// حسابات الأساتذة (accounts.manage — للمطوّر فقط): منح/سحب صلاحية السبر،
/// تفعيل/تعطيل الحساب، وتغيير كلمة المرور (تُسقط توكناته القديمة).
class TeacherAccountsScreen extends StatefulWidget {
  final AuthState auth;
  const TeacherAccountsScreen({super.key, required this.auth});

  @override
  State<TeacherAccountsScreen> createState() => _TeacherAccountsScreenState();
}

class _TeacherAccountsScreenState extends State<TeacherAccountsScreen> {
  List<Map<String, dynamic>>? _accounts;
  String? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final body = await widget.auth.api.get('accounts/teachers/');
      final list = (body['accounts'] as List? ?? const []).cast<Map<String, dynamic>>();
      if (mounted) setState(() => _accounts = list);
    } catch (e) {
      if (mounted) setState(() => _error = errText(e));
    }
  }

  Future<void> _run(Future<void> Function() op, {String? success}) async {
    setState(() => _busy = true);
    try {
      await op();
      if (success != null && mounted) toast(context, success);
      await _load();
    } catch (e) {
      if (mounted) toast(context, errText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  int _id(Map<String, dynamic> a) => (a['id'] as num).toInt();

  Future<void> _setSabr(Map<String, dynamic> a, bool enabled) => _run(
        () async {
          await widget.auth.api.post('accounts/teachers/${_id(a)}/sabr/', {'enabled': enabled});
        },
        success: enabled ? 'مُنحت صلاحية السبر' : 'سُحبت صلاحية السبر',
      );

  Future<void> _setActive(Map<String, dynamic> a, bool enabled) async {
    if (!enabled) {
      final name = ((a['teacher'] as Map?)?['name'] as String?) ?? '';
      final ok = await confirmDialog(context, 'تعطيل الحساب', 'تعطيل حساب «$name»؟ سيفقد الدخول فوراً.', action: 'تعطيل', danger: true);
      if (!ok) return;
    }
    await _run(
      () async {
        await widget.auth.api.post('accounts/teachers/${_id(a)}/active/', {'enabled': enabled});
      },
      success: enabled ? 'فُعّل الحساب' : 'عُطّل الحساب',
    );
  }

  Future<void> _changePassword(Map<String, dynamic> a) async {
    final ctrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('تغيير كلمة المرور'),
        content: TextField(
          controller: ctrl,
          obscureText: true,
          textDirection: TextDirection.ltr,
          decoration: const InputDecoration(labelText: 'كلمة المرور الجديدة', helperText: '6 أحرف على الأقل'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('إلغاء')),
          TextButton(
            onPressed: () {
              if (ctrl.text.length < 6) return;
              Navigator.pop(ctx, true);
            },
            child: const Text('حفظ'),
          ),
        ],
      ),
    );
    final value = ctrl.text;
    if (ok != true) return;
    await _run(
      () async {
        await widget.auth.api.post('accounts/teachers/${_id(a)}/password/', {'password': value});
      },
      success: 'تغيّرت كلمة المرور',
    );
  }

  Widget _card(Map<String, dynamic> a) {
    final teacher = (a['teacher'] as Map?)?.cast<String, dynamic>() ?? const <String, dynamic>{};
    final circles = [for (final c in (a['circles'] as List? ?? const [])) '$c'];
    final active = a['active'] == true;
    final canSabr = a['can_add_sabr'] == true;
    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 6),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(
            child: Text('${teacher['name'] ?? ''}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: AppColors.primaryDeep)),
          ),
          if (!active)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(color: AppColors.errorBg, borderRadius: BorderRadius.circular(20)),
              child: const Text('معطّل', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.error)),
            ),
        ]),
        Text('${a['username'] ?? ''}', textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 12.5, color: AppColors.muted)),
        Text(circles.isEmpty ? 'بلا حلقة' : circles.join('، '), style: const TextStyle(fontSize: 12.5, color: AppColors.muted)),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          dense: true,
          title: const Text('صلاحية إضافة السبر'),
          value: canSabr,
          onChanged: _busy ? null : (v) => _setSabr(a, v),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          dense: true,
          title: const Text('الحساب مفعّل'),
          value: active,
          onChanged: _busy ? null : (v) => _setActive(a, v),
        ),
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton.icon(
            onPressed: _busy ? null : () => _changePassword(a),
            icon: const Icon(Icons.key_rounded, size: 18),
            label: const Text('تغيير كلمة المرور'),
          ),
        ),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final list = _accounts;
    return Scaffold(
      appBar: AppBar(title: const Text('حسابات الأساتذة', style: TextStyle(fontWeight: FontWeight.w700))),
      body: Stack(children: [
        if (_error != null && list == null)
          ErrorRetry(message: _error!, onRetry: _load)
        else if (list == null)
          const Center(child: CircularProgressIndicator(color: AppColors.primary))
        else if (list.isEmpty)
          const EmptyState('لا توجد حسابات أساتذة.')
        else
          RefreshIndicator(
            color: AppColors.primary,
            onRefresh: _load,
            child: ListView.separated(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(16),
              itemCount: list.length,
              separatorBuilder: (_, __) => const SizedBox(height: 8),
              itemBuilder: (_, i) => _card(list[i]),
            ),
          ),
        if (_busy) const Positioned(top: 0, left: 0, right: 0, child: LinearProgressIndicator(minHeight: 3)),
      ]),
    );
  }
}
