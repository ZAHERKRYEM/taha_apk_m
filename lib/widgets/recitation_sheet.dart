import 'package:flutter/material.dart';

import '../core/api.dart';
import '../models.dart';
import '../quran.dart';
import '../theme.dart';

/// نافذة التسميع — بنفس نموذج الموقع:
/// النوع (حفظ جديد/مراجعة/قراءة) + الطريقة (بالصفحات/بأسماء السور لآخر جزأين)
/// + من صفحة إلى صفحة بأزرار −/+ واسم سورة كل صفحة + التقدير + الملاحظات،
/// مع سجل الطالب (تعديل/حذف) وزر «تكملة من آخر صفحة».
class RecitationSheet extends StatefulWidget {
  final RecitationApi api;
  final int studentId;
  final String studentName;
  final String today; // YYYY-MM-DD

  const RecitationSheet({
    super.key,
    required this.api,
    required this.studentId,
    required this.studentName,
    required this.today,
  });

  @override
  State<RecitationSheet> createState() => _RecitationSheetState();
}

class _RecitationSheetState extends State<RecitationSheet> {
  RecKind _kind = RecKind.newMemorization;
  RecMode _mode = RecMode.pages;
  int _fromPage = 1;
  int _toPage = 1;
  int? _surah;
  int? _surahOrdinal; // ترتيب الصفحة داخل السورة (الأولى، الثانية…)
  RecGrade? _grade;
  final _notes = TextEditingController();
  RecitationEntry? _editing; // السجل الجاري تعديله
  int? _lastPage; // آخر صفحة وصلها الطالب
  int? _fraction; // ربع/نصف/ثلاثة أرباع لصفحة واحدة (null = صفحة كاملة)
  int? _partnerId; // زميل يسرد معه (اختياري)
  bool _partnerTouched = false;
  List<CircleMate> _mates = [];
  List<RecitationEntry> _records = [];
  bool _loading = true;
  String? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _notes.dispose();
    super.dispose();
  }

  static const _fractionLabels = {1: 'ربع صفحة', 2: 'نصف صفحة', 3: 'ثلاثة أرباع صفحة'};

  /// الصفحة الناقصة الأخيرة في «الحفظ الجديد» (يشترط الخادم إكمالها قبل الانتقال لما بعدها).
  ({int page, int remaining})? _computePartial() {
    final done = <int, int>{};
    for (final r in _records) {
      if (r.kind != RecKind.newMemorization || r.mode != RecMode.pages || r.partnerRole == 'listener' || r.fromPage == null) continue;
      final fp = r.fromPage!, tp = r.toPage ?? fp;
      final fr = r.fraction;
      if (fr != null && _fractionLabels.containsKey(fr) && fp == tp) {
        final v = (done[fp] ?? 0) + fr;
        done[fp] = v > 4 ? 4 : v;
      } else {
        for (var pg = fp; pg <= tp; pg++) {
          done[pg] = 4;
        }
      }
    }
    if (done.isEmpty) return null;
    final last = done.keys.reduce((a, b) => a > b ? a : b);
    final d = done[last]!;
    return d >= 4 ? null : (page: last, remaining: 4 - d);
  }

  /// يقترح الموضع التالي: إكمال الصفحة الناقصة أولاً، وإلا الصفحة بعد آخر صفحة مسمّعة.
  void _applySuggestion() {
    if (_editing != null || _kind != RecKind.newMemorization || _mode != RecMode.pages) return;
    final partial = _computePartial();
    setState(() {
      if (partial != null) {
        _fromPage = partial.page;
        _toPage = partial.page;
        _fraction = partial.remaining;
      } else if (_lastPage != null && _lastPage! < kLastPage) {
        _fromPage = _lastPage! + 1;
        _toPage = _fromPage;
        _fraction = null;
      }
    });
  }

  Future<void> _load() async {
    try {
      final o = await widget.api.recitationsOverview(widget.studentId);
      if (!mounted) return;
      setState(() {
        _records = o.records;
        _lastPage = o.lastPage;
        _loading = false;
        _error = null;
      });
      _applySuggestion();
      if (_mates.isEmpty && o.circleId != null) {
        try {
          final m = await widget.api.circleMates(o.circleId!, exceptStudentId: widget.studentId);
          if (mounted) setState(() => _mates = m);
        } catch (_) {/* الزميل اختياري: نتجاهل الفشل */}
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _error = e.message;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  // ── منطق الصفحات والسور (كالموقع) ──

  void _setFromPage(int page) {
    page = page.clamp(1, kLastPage);
    setState(() {
      _fromPage = page;
      if (_toPage < page) _toPage = page;
      if (_mode == RecMode.surah) {
        // حافظ على ترتيب الصفحة داخل السورة
        _surahOrdinal = surahPageOrdinal(_surah ?? 67, page);
      }
    });
  }

  void _setSurah(int surah) {
    final (first, last) = surahPages(surah);
    setState(() {
      _surah = surah;
      _fromPage = _fromPage.clamp(first, last);
      _toPage = _toPage.clamp(_fromPage, last);
      _surahOrdinal = surahPageOrdinal(surah, _fromPage);
    });
  }

  void _setSurahOrdinal(int ordinal) {
    if (_surah == null) return;
    final first = surahFirstPage(_surah!);
    final page = first + ordinal - 1;
    setState(() {
      _surahOrdinal = ordinal;
      _fromPage = page;
      if (_toPage < page) _toPage = page;
    });
  }

  String _pageLabel(int page) {
    // «يُسمّى كل رقم صفحة بسورته» — كما في الموقع
    final (s, _) = pageStart(page);
    return 'صفحة $page — ${surahName(s)}';
  }

  String _rangePreview() {
    if (_mode == RecMode.surah && _surah != null) {
      final ord = _surahOrdinal;
      final ordTxt = ord != null ? ordinalAr(ord) : '';
      final ord2 = surahPageOrdinal(_surah!, _toPage);
      if (_fromPage == _toPage) return 'سورة ${surahName(_surah!)} — $ordTxt';
      return 'سورة ${surahName(_surah!)} — $ordTxt${ord2 != null ? ' و${ordinalAr(ord2)}' : ''}';
    }
    final (fs, fa) = pageStart(_fromPage);
    final (ts, ta) = pageEnd(_toPage);
    final frac = (_fraction != null && _fromPage == _toPage) ? ' — ${_fractionLabels[_fraction] ?? ''}' : '';
    return '${formatRange(fs, fa, ts, ta)}$frac';
  }

  // ── الحفظ/التعديل/الحذف ──

  Future<void> _save() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      if (_editing == null) {
        await widget.api.addRecitation(
          studentId: widget.studentId,
          date: widget.today,
          kind: _kind,
          mode: _mode,
          fromPage: _fromPage,
          toPage: _toPage,
          surah: _mode == RecMode.surah ? _surah : null,
          grade: _grade,
          notes: _notes.text,
          fraction: _fraction,
          partnerId: _partnerId,
        );
      } else {
        await widget.api.updateRecitation(
          id: _editing!.id,
          date: _editing!.date,
          kind: _kind,
          mode: _mode,
          fromPage: _fromPage,
          toPage: _toPage,
          surah: _mode == RecMode.surah ? _surah : null,
          grade: _grade,
          notes: _notes.text,
          fraction: _fraction,
          partnerId: _partnerId,
          partnerTouched: _partnerTouched,
        );
      }
      if (mounted) {
        setState(() {
          _busy = false;
          _resetForm();
        });
        await _load(); // يحدّث آخر صفحة ثم يقترح الموضع التالي
      }
    } on ApiException catch (e) {
      setState(() {
        _error = e.message;
        _busy = false;
      });
    } catch (_) {
      setState(() {
        _error = 'تعذّر الحفظ، حاول مجدداً.';
        _busy = false;
      });
    }
  }

  void _resetForm() {
    setState(() {
      _editing = null;
      _grade = null;
      _notes.clear();
      _surahOrdinal = null;
      _mode = RecMode.pages;
      _kind = RecKind.newMemorization;
      _fraction = null;
      _partnerId = null;
      _partnerTouched = false;
      _toPage = _fromPage;
    });
    _applySuggestion();
  }

  void _editEntry(RecitationEntry rec) {
    setState(() {
      _editing = rec;
      _kind = rec.kind;
      _mode = rec.mode;
      _fromPage = rec.fromPage ?? 1;
      _toPage = rec.toPage ?? _fromPage;
      _surah = rec.surah;
      _surahOrdinal = rec.surah != null ? surahPageOrdinal(rec.surah!, _fromPage) : null;
      _grade = rec.grade;
      _notes.text = rec.notes;
      _fraction = rec.fraction;
      _partnerId = rec.partnerRole == 'reciter' ? rec.partnerId : null;
      _partnerTouched = false;
    });
  }

  Future<void> _deleteEntry(RecitationEntry rec) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Text('حذف التسميع', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
        content: Text('حذف «${rec.rangeDisplay}» بتاريخ ${rec.date}؟', style: const TextStyle(fontSize: 14)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('إلغاء')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('حذف', style: TextStyle(color: AppColors.error, fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await widget.api.deleteRecitation(rec.id);
      if (_editing?.id == rec.id) _resetForm();
      await _load();
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: keyboard),
      child: DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.92,
        maxChildSize: 0.95,
        minChildSize: 0.6,
        builder: (context, scroll) => Container(
          decoration: const BoxDecoration(
            color: AppColors.bg,
            borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // مقبض النافذة
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Center(child: Container(width: 42, height: 4.5, decoration: BoxDecoration(color: AppColors.accentLight, borderRadius: BorderRadius.circular(3)))),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                child: Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('🎙 التسميع — ${widget.studentName}',
                          maxLines: 1, overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16, color: AppColors.ink)),
                      if (_lastPage != null && _lastPage != 0)
                        Text('وصل للصفحة $_lastPage', style: const TextStyle(fontSize: 11, color: AppColors.muted)),
                    ]),
                  ),
                  if (_editing != null)
                    TextButton(onPressed: _resetForm, child: const Text('إلغاء التعديل', style: TextStyle(fontSize: 12))),
                ]),
              ),
              Divider(height: 1, color: AppColors.accentLight),
              Expanded(
                child: _loading
                    ? const Center(child: CircularProgressIndicator(color: AppColors.primary))
                    : ListView(
                        controller: scroll,
                        padding: const EdgeInsets.all(14),
                        children: [
                          _formCard(),
                          const SizedBox(height: 12),
                          _recordsList(),
                        ],
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _formCard() {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: _cardDecoration(),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        // ── النوع ──
        _sectionLabel('النوع'),
        Row(children: [
          for (final k in RecKind.values) ...[
            Expanded(child: _chip(k.label, _kind == k, () => setState(() => _kind = k))),
            if (k != RecKind.reading) const SizedBox(width: 6),
          ],
        ]),
        const SizedBox(height: 10),

        // ── الطريقة ──
        _sectionLabel('الطريقة'),
        Row(children: [
          Expanded(child: _chip('بالصفحات', _mode == RecMode.pages, () => setState(() => _mode = RecMode.pages))),
          const SizedBox(width: 6),
          Expanded(child: _chip('بأسماء السور (الملك ← الناس)', _mode == RecMode.surah, () {
            setState(() {
              _mode = RecMode.surah;
              _surah ??= 67; // الملك افتراضياً
              _setSurah(_surah!);
            });
          })),
        ]),

        if (_mode == RecMode.surah) ...[
          const SizedBox(height: 10),
          _sectionLabel('السورة'),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(children: [
              for (var s = kSurahModeFirst; s <= 114; s++)
                Padding(
                  padding: const EdgeInsets.only(left: 6),
                  child: _chip(surahName(s), _surah == s, () => _setSurah(s), small: true),
                ),
            ]),
          ),
          const SizedBox(height: 10),
          _sectionLabel('صفحات السورة'),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(children: [
              for (var o = 1; o <= surahPagesCount(_surah ?? 67); o++)
                Padding(
                  padding: const EdgeInsets.only(left: 6),
                  child: _chip(ordinalAr(o), _surahOrdinal == o, () => _setSurahOrdinal(o), small: true),
                ),
            ]),
          ),
        ],

        // ── الصفحات ──
        if (_mode == RecMode.pages) ...[
          const SizedBox(height: 10),
          _sectionLabel('من صفحة'),
          Row(children: [
            _stepper(Icons.remove_rounded, () => _setFromPage(_fromPage - 1)),
            Expanded(
              child: Container(
                margin: const EdgeInsets.symmetric(horizontal: 8),
                padding: const EdgeInsets.symmetric(vertical: 9),
                decoration: BoxDecoration(color: AppColors.bgAlt, borderRadius: BorderRadius.circular(10)),
                child: Column(children: [
                  Text('$_fromPage', textDirection: TextDirection.ltr,
                      style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: AppColors.primaryDeep)),
                  Text(_pageLabel(_fromPage), style: const TextStyle(fontSize: 10.5, color: AppColors.muted)),
                ]),
              ),
            ),
            _stepper(Icons.add_rounded, () => _setFromPage(_fromPage + 1)),
          ]),
          const SizedBox(height: 10),
          _sectionLabel('إلى صفحة'),
          Row(children: [
            _stepper(Icons.remove_rounded, () => setState(() { _toPage = (_toPage - 1).clamp(_fromPage, kLastPage); })),
            Expanded(
              child: Container(
                margin: const EdgeInsets.symmetric(horizontal: 8),
                padding: const EdgeInsets.symmetric(vertical: 9),
                decoration: BoxDecoration(color: AppColors.bgAlt, borderRadius: BorderRadius.circular(10)),
                child: Column(children: [
                  Text('$_toPage', textDirection: TextDirection.ltr,
                      style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: AppColors.primaryDeep)),
                  Text(_pageLabel(_toPage), style: const TextStyle(fontSize: 10.5, color: AppColors.muted)),
                ]),
              ),
            ),
            _stepper(Icons.add_rounded, () => setState(() { _toPage = (_toPage + 1).clamp(_fromPage, kLastPage); })),
          ]),
          if (_fromPage == _toPage) ...[
            const SizedBox(height: 10),
            _sectionLabel('جزء الصفحة'),
            Row(children: [
              Expanded(child: _chip('كاملة', _fraction == null, () => setState(() => _fraction = null), small: true)),
              for (final e in _fractionLabels.entries) ...[
                const SizedBox(width: 6),
                Expanded(child: _chip(e.key == 3 ? '¾' : e.key == 2 ? '½' : '¼', _fraction == e.key, () => setState(() => _fraction = e.key), small: true)),
              ],
            ]),
          ],
        ],

        // ── ملخص المقطع ──
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(color: AppColors.accentLight.withValues(alpha: .35), borderRadius: BorderRadius.circular(10)),
          child: Text(_rangePreview(), textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: AppColors.primaryDeep)),
        ),

        // ── التقدير ──
        const SizedBox(height: 10),
        _sectionLabel('التقدير'),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(children: [
            for (final g in RecGrade.values) ...[
              Padding(
                padding: const EdgeInsets.only(left: 6),
                child: _chip(g.label, _grade == g, () => setState(() => _grade = _grade == g ? null : g), small: true),
              ),
            ],
          ]),
        ),

        // ── يسرد مع (اختياري) ──
        if (_editing == null || _editing!.partnerRole != 'listener') ...[
          const SizedBox(height: 10),
          _sectionLabel('يسرد مع (اختياري)'),
          DropdownButtonFormField<int?>(
            key: ValueKey('partner-${_editing?.id}-$_partnerId'),
            initialValue: _partnerId,
            isExpanded: true,
            decoration: const InputDecoration(hintText: 'بدون زميل'),
            items: [
              const DropdownMenuItem<int?>(value: null, child: Text('بدون زميل')),
              for (final m in _mates) DropdownMenuItem<int?>(value: m.id, child: Text(m.name, overflow: TextOverflow.ellipsis)),
              if (_partnerId != null && !_mates.any((m) => m.id == _partnerId))
                DropdownMenuItem<int?>(value: _partnerId, child: Text(_editing?.partnerName.isNotEmpty == true ? _editing!.partnerName : 'الزميل الحالي')),
            ],
            onChanged: (v) => setState(() {
              _partnerId = v;
              _partnerTouched = true;
            }),
          ),
        ],

        // ── الملاحظات ──
        const SizedBox(height: 10),
        TextField(
          controller: _notes,
          maxLines: 2,
          style: const TextStyle(fontSize: 14),
          decoration: const InputDecoration(
            labelText: 'ملاحظات',
            hintText: 'ملاحظة مختصرة (اختياري)',
          ),
        ),

        if (_error != null) ...[
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: AppColors.errorBg, borderRadius: BorderRadius.circular(10),
              border: Border.all(color: AppColors.error.withValues(alpha: .4)),
            ),
            child: Text(_error!, style: const TextStyle(color: AppColors.error, fontSize: 12.5)),
          ),
        ],

        const SizedBox(height: 12),
        ElevatedButton(
          onPressed: _busy ? null : _save,
          child: _busy
              ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2.2, color: Colors.white))
              : Text(_editing == null ? 'حفظ التسميع' : 'حفظ التعديل'),
        ),
      ]),
    );
  }

  Widget _recordsList() {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: _cardDecoration(),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        _sectionLabel('سجل التسميع (${_records.length})'),
        if (_records.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 12),
            child: Text('لا سجلات بعد.', style: TextStyle(color: AppColors.muted, fontSize: 13)),
          )
        else
          for (final r in _records)
            Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: AppColors.bgAlt.withValues(alpha: .6), borderRadius: BorderRadius.circular(10)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(r.rangeDisplay, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5, color: AppColors.ink))),
                  if (r.grade != null)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(
                        color: AppColors.successBg,
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Text(r.grade!.label, style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: AppColors.success)),
                    ),
                ]),
                const SizedBox(height: 3),
                Text('${r.kind.label} • ${r.date}${r.partnerName.isEmpty ? '' : (r.partnerRole == 'listener' ? ' • سُرد له: ${r.partnerName}' : ' • سرد مع ${r.partnerName}')}${r.notes.isEmpty ? '' : ' • ${r.notes}'}',
                    style: const TextStyle(fontSize: 11.5, color: AppColors.muted)),
                Row(children: [
                  const Spacer(),
                  TextButton.icon(
                    onPressed: () => _editEntry(r),
                    icon: const Icon(Icons.edit_outlined, size: 14),
                    label: const Text('تعديل', style: TextStyle(fontSize: 11.5)),
                    style: TextButton.styleFrom(foregroundColor: AppColors.primaryDark, minimumSize: Size.zero, padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4)),
                  ),
                  TextButton.icon(
                    onPressed: () => _deleteEntry(r),
                    icon: const Icon(Icons.delete_outline, size: 14),
                    label: const Text('حذف', style: TextStyle(fontSize: 11.5)),
                    style: TextButton.styleFrom(foregroundColor: AppColors.error, minimumSize: Size.zero, padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4)),
                  ),
                ]),
              ]),
            ),
      ]),
    );
  }

  BoxDecoration _cardDecoration() => BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.accentLight),
      );

  Widget _sectionLabel(String text) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Text(text, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: AppColors.primaryDark)),
      );

  Widget _chip(String label, bool selected, VoidCallback onTap, {bool small = false}) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: Container(
        padding: EdgeInsets.symmetric(vertical: small ? 6 : 9, horizontal: 10),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: selected ? AppColors.primary : AppColors.bgAlt,
          borderRadius: BorderRadius.circular(9),
          border: Border.all(color: selected ? AppColors.primary : AppColors.accentLight),
        ),
        child: Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: small ? 11.5 : 12.5,
            fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
            color: selected ? Colors.white : AppColors.ink,
          ),
        ),
      ),
    );
  }

  Widget _stepper(IconData icon, VoidCallback onTap) {
    return Material(
      color: AppColors.accentLight,
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: Padding(padding: const EdgeInsets.all(10), child: Icon(icon, size: 20, color: AppColors.primaryDeep)),
      ),
    );
  }
}
