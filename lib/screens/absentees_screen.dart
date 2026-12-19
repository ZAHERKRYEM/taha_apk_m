import 'package:flutter/material.dart';

import '../core/app_models.dart';
import '../core/auth.dart';
import '../core/util.dart';
import '../models.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/status_pills.dart';
import 'student_profile_screen.dart';

/// الغائبون والمتأخرون والمستأذنون في يوم، مجمّعين بالحلقة.
class AbsenteesScreen extends StatefulWidget {
  final AuthState auth;
  const AbsenteesScreen({super.key, required this.auth});

  @override
  State<AbsenteesScreen> createState() => _AbsenteesScreenState();
}

class _AbsenteesScreenState extends State<AbsenteesScreen> {
  DateTime _date = today();
  AbsenteesDay? _data;
  bool _loading = true;
  String? _error;
  int _gen = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final gen = ++_gen;
    setState(() {
      _loading = _data == null;
      _error = null;
    });
    try {
      final d = await widget.auth.api.absentees(isoDate(_date));
      if (mounted && gen == _gen) setState(() => _data = d);
    } catch (e) {
      if (mounted && gen == _gen) setState(() => _error = errText(e));
    } finally {
      if (mounted && gen == _gen) setState(() => _loading = false);
    }
  }

  Future<void> _pick() async {
    final d = await showDatePicker(context: context, initialDate: _date, firstDate: DateTime(2020), lastDate: today(), locale: const Locale('ar'));
    if (d != null && mounted) {
      setState(() => _date = dateOnly(d));
      _load();
    }
  }

  void _shift(int days) {
    final n = _date.add(Duration(days: days));
    if (n.isAfter(today())) return;
    setState(() => _date = dateOnly(n));
    _load();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(8, 10, 8, 0),
          child: Row(
            children: [
              IconButton(icon: const Icon(Icons.chevron_right_rounded), onPressed: () => _shift(-1)),
              Expanded(
                child: InkWell(
                  onTap: _pick,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Text(prettyDate(_date), textAlign: TextAlign.center, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.primaryDeep)),
                  ),
                ),
              ),
              IconButton(icon: const Icon(Icons.chevron_left_rounded), onPressed: _date == today() ? null : () => _shift(1)),
            ],
          ),
        ),
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator(color: AppColors.primary))
              : _error != null && _data == null
                  ? ErrorRetry(message: _error!, onRetry: _load)
                  : RefreshIndicator(color: AppColors.primary, onRefresh: _load, child: _body(_data!)),
        ),
      ],
    );
  }

  Widget _body(AbsenteesDay d) {
    final none = d.totalAbsent + d.totalLate + d.totalExcused == 0;
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
      children: [
        const SlowServerBanner(),
        Wrap(spacing: 8, runSpacing: 8, children: [
          CountChip('غائب', d.totalAbsent, statusColors[AttStatus.absent]!.main, statusColors[AttStatus.absent]!.bg),
          CountChip('متأخر', d.totalLate, statusColors[AttStatus.late]!.main, statusColors[AttStatus.late]!.bg),
          CountChip('إذن', d.totalExcused, statusColors[AttStatus.excused]!.main, statusColors[AttStatus.excused]!.bg),
        ]),
        if (none) const SizedBox(height: 240, child: EmptyState('لا غائبين ولا متأخرين ولا مستأذنين في هذا اليوم.', icon: Icons.check_circle_outline_rounded)),
        ..._section('الغائبون', AttStatus.absent, d.absent),
        ..._section('المتأخرون', AttStatus.late, d.late),
        ..._section('المستأذنون', AttStatus.excused, d.excused),
      ],
    );
  }

  List<Widget> _section(String title, AttStatus st, List<AbsenteeGroup> groups) {
    if (groups.isEmpty) return const [];
    final c = statusColors[st]!;
    return [
      SectionTitle(title),
      for (final g in groups)
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: AppCard(
            borderColor: c.main.withValues(alpha: .35),
            padding: const EdgeInsets.fromLTRB(14, 10, 14, 6),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(g.circleName, style: TextStyle(fontWeight: FontWeight.w700, color: c.main)),
                for (final s in g.students)
                  InkWell(
                    onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => StudentProfileScreen(auth: widget.auth, studentId: s.id, studentName: s.name))),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      child: Row(children: [
                        Expanded(child: Text(s.name, style: const TextStyle(fontSize: 14.5))),
                        Text('أسبوع ${s.weekAbsences} • شهر ${s.monthAbsences}', style: const TextStyle(fontSize: 11.5, color: AppColors.muted)),
                      ]),
                    ),
                  ),
              ],
            ),
          ),
        ),
    ];
  }
}
