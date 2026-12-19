import 'package:flutter/material.dart';

import '../core/api.dart';
import '../core/app_models.dart';
import '../core/auth.dart';
import '../core/util.dart';
import '../theme.dart';

/// إضافة طالب أو تعديل بياناته. تُرسَل الحقول المتغيّرة فقط عند التعديل (تحديث جزئي).
/// الإضافة بلا حلقة ⇒ قائمة الانتظار (كما في الموقع).
class StudentFormScreen extends StatefulWidget {
  final AuthState auth;
  final StudentItem? student; // null = إضافة
  final List<CircleSummary> circles;

  const StudentFormScreen({super.key, required this.auth, this.student, required this.circles});

  @override
  State<StudentFormScreen> createState() => _StudentFormScreenState();
}

class _StudentFormScreenState extends State<StudentFormScreen> {
  final _name = TextEditingController();
  final _year = TextEditingController();
  final _notes = TextEditingController();
  final _phone = TextEditingController();
  final _phoneLabel = TextEditingController();
  final _alt1 = TextEditingController();
  final _alt1Label = TextEditingController();
  final _alt2 = TextEditingController();
  final _alt2Label = TextEditingController();
  int? _circleId;
  late final int? _initialCircle;
  bool _busy = false;
  String? _error;

  bool get _editing => widget.student != null;
  bool get _canMove => widget.auth.user!.can('students.manage');
  bool get _canPhones => widget.auth.user!.can('students.contacts');

  PhoneEntry? _entry(String key) {
    for (final p in widget.student?.phones ?? const <PhoneEntry>[]) {
      if (p.key == key) return p;
    }
    return null;
  }

  late final Map<String, String> _initial;

  @override
  void initState() {
    super.initState();
    final s = widget.student;
    _name.text = s?.name ?? '';
    _notes.text = s?.notes ?? '';
    _circleId = s?.circleId;
    _initialCircle = s?.circleId;
    for (final (key, number, label) in [('primary', _phone, _phoneLabel), ('alt1', _alt1, _alt1Label), ('alt2', _alt2, _alt2Label)]) {
      final e = _entry(key);
      number.text = e?.number ?? '';
      label.text = e?.label ?? '';
    }
    _initial = {
      'name': _name.text,
      'notes': _notes.text,
      'phone': _phone.text,
      'phone_label': _phoneLabel.text,
      'phone_alt1': _alt1.text,
      'phone_alt1_label': _alt1Label.text,
      'phone_alt2': _alt2.text,
      'phone_alt2_label': _alt2Label.text,
    };
  }

  @override
  void dispose() {
    for (final c in [_name, _year, _notes, _phone, _phoneLabel, _alt1, _alt1Label, _alt2, _alt2Label]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    FocusScope.of(context).unfocus();
    final name = _name.text.trim();
    if (name.isEmpty) {
      setState(() => _error = 'أدخل اسم الطالب.');
      return;
    }
    final yearText = _year.text.trim();
    int? year;
    if (yearText.isNotEmpty) {
      year = int.tryParse(yearText);
      if (year == null || year < 1940 || year > DateTime.now().year) {
        setState(() => _error = 'اكتب سنة الميلاد بأربعة أرقام (مثال: 2013).');
        return;
      }
    }

    final body = <String, dynamic>{};
    void put(String key, String value) {
      if (!_editing || _initial[key] != value) body[key] = value.trim();
    }

    put('name', name);
    put('notes', _notes.text);
    if (year != null) body['birth_date'] = year;
    if (_canPhones || !_editing) {
      put('phone', _phone.text);
      put('phone_label', _phoneLabel.text);
      put('phone_alt1', _alt1.text);
      put('phone_alt1_label', _alt1Label.text);
      put('phone_alt2', _alt2.text);
      put('phone_alt2_label', _alt2Label.text);
    }
    final changed = body.isNotEmpty || (_circleId != _initialCircle && _circleId != null && _canMove);
    // الخادم لا يعطّل حقول «الصفة» في التحديث الجزئي، فإغفالها يمسحها: نرسلها دائماً عند التعديل.
    if (_editing && _canPhones) {
      body['phone_label'] = _phoneLabel.text.trim();
      body['phone_alt1_label'] = _alt1Label.text.trim();
      body['phone_alt2_label'] = _alt2Label.text.trim();
    }
    if (!_editing) {
      if (_circleId != null) body['circle'] = _circleId;
    } else if (_canMove && _circleId != _initialCircle && _circleId != null) {
      body['circle'] = _circleId;
    }

    if (_editing && !changed) {
      Navigator.pop(context, false);
      return;
    }

    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final api = widget.auth.api;
      if (_editing) {
        await api.post('students/${widget.student!.id}/update/', body);
      } else {
        await api.post('students/create/', body);
      }
      if (!mounted) return;
      Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (e) {
      if (mounted) setState(() => _error = errText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _field(TextEditingController c, String label, {TextInputType? type, bool ltr = false, int lines = 1}) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextField(
          controller: c,
          keyboardType: type,
          maxLines: lines,
          textDirection: ltr ? TextDirection.ltr : null,
          decoration: InputDecoration(labelText: label),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final age = widget.student?.age;
    return Scaffold(
      appBar: AppBar(title: Text(_editing ? 'تعديل الطالب' : 'إضافة طالب', style: const TextStyle(fontWeight: FontWeight.w700))),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          _field(_name, 'اسم الطالب'),
          _field(_year, _editing && age != null ? 'سنة الميلاد (العمر الحالي $age — اتركها فارغة للإبقاء)' : 'سنة الميلاد', type: TextInputType.number, ltr: true),
          if (!_editing || _canMove)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: DropdownButtonFormField<int?>(
                initialValue: _circleId,
                isExpanded: true,
                decoration: InputDecoration(labelText: _editing ? 'الحلقة' : 'الحلقة (اتركها فارغة لقائمة الانتظار)'),
                items: [
                  if (!_editing) const DropdownMenuItem<int?>(value: null, child: Text('— قائمة الانتظار —')),
                  for (final c in widget.circles) DropdownMenuItem<int?>(value: c.id, child: Text(c.name)),
                ],
                onChanged: (v) => setState(() => _circleId = v),
              ),
            ),
          if (_canPhones || !_editing) ...[
            const SectionTitle2('أرقام التواصل'),
            _field(_phone, 'الرقم الأساسي', type: TextInputType.phone, ltr: true),
            _field(_phoneLabel, 'صفة صاحب الرقم (اختياري)'),
            _field(_alt1, 'رقم احتياطي ١', type: TextInputType.phone, ltr: true),
            _field(_alt1Label, 'صفة احتياطي ١'),
            _field(_alt2, 'رقم احتياطي ٢', type: TextInputType.phone, ltr: true),
            _field(_alt2Label, 'صفة احتياطي ٢'),
          ],
          _field(_notes, 'ملاحظات', lines: 2),
          if (_error != null)
            Container(
              margin: const EdgeInsets.only(bottom: 12),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: AppColors.errorBg, borderRadius: BorderRadius.circular(10)),
              child: Text(_error!, style: const TextStyle(color: AppColors.error, fontSize: 13)),
            ),
          ElevatedButton(
            onPressed: _busy ? null : _save,
            child: _busy
                ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white))
                : Text(_editing ? 'حفظ التعديلات' : 'إضافة'),
          ),
        ],
      ),
    );
  }
}

class SectionTitle2 extends StatelessWidget {
  final String text;
  const SectionTitle2(this.text, {super.key});

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(2, 6, 2, 10),
        child: Text(text, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.primaryDark)),
      );
}
