/// نماذج استجابة `GET /api/app/v1/stats/` (الإحصاءات العامة بفلاتر صفحة الإحصائيات).
library;

int? _n(Object? v) => (v as num?)?.toInt();
int _i(Object? v) => (v as num?)?.toInt() ?? 0;
String _s(Object? v) => (v as String?) ?? '';
List<Map<String, dynamic>> _ms(Object? v) => ((v as List?) ?? const []).whereType<Map<String, dynamic>>().toList();

class QuickRange {
  final String label, from, to;
  final bool on;
  const QuickRange(this.label, this.from, this.to, this.on);

  factory QuickRange.fromJson(Map<String, dynamic> j) =>
      QuickRange(_s(j['label']), _s(j['from']), _s(j['to']), j['on'] == true);
}

class RatePoint {
  final String label;
  final int? rate;
  final int total;
  const RatePoint(this.label, this.rate, this.total);

  factory RatePoint.fromJson(Map<String, dynamic> j) => RatePoint(_s(j['label']), _n(j['rate']), _i(j['total']));
}

/// طالب أو أستاذ في ترتيب الحضور.
class PersonStat {
  final int id;
  final String name, sub;
  final int? rate, age, diff, rank;
  final int present, late, absent, excused, unrecorded, expected, sabr;

  const PersonStat({
    required this.id,
    required this.name,
    required this.sub,
    required this.rate,
    required this.age,
    required this.diff,
    required this.rank,
    required this.present,
    required this.late,
    required this.absent,
    required this.excused,
    required this.unrecorded,
    required this.expected,
    required this.sabr,
  });

  factory PersonStat.fromJson(Map<String, dynamic> j) => PersonStat(
        id: _i(j['id']),
        name: _s(j['name']),
        sub: _s(j['sub']),
        rate: _n(j['rate']),
        age: _n(j['age']),
        diff: _n(j['diff']),
        rank: _n(j['rank']),
        present: _i(j['present']),
        late: _i(j['late']),
        absent: _i(j['absent']),
        excused: _i(j['excused']),
        unrecorded: _i(j['unrecorded']),
        expected: _i(j['expected']),
        sabr: _i(j['sabr']),
      );
}

/// إحصاءات فئة (الطلاب أو الكادر): الإجمالي والرسم والأشهر والمصادر والأفراد.
class PopulationStats {
  final int present, late, absent, excused, total, sessionDays, peopleTotal, peopleFiltered;
  final int? rate;
  final String chartMode; // day | week | month
  final List<RatePoint> chart, monthly, sources;
  final List<PersonStat> people;

  const PopulationStats({
    required this.present,
    required this.late,
    required this.absent,
    required this.excused,
    required this.total,
    required this.sessionDays,
    required this.peopleTotal,
    required this.peopleFiltered,
    required this.rate,
    required this.chartMode,
    required this.chart,
    required this.monthly,
    required this.sources,
    required this.people,
  });

  factory PopulationStats.fromJson(Map<String, dynamic> j) => PopulationStats(
        present: _i(j['present']),
        late: _i(j['late']),
        absent: _i(j['absent']),
        excused: _i(j['excused']),
        total: _i(j['total']),
        sessionDays: _i(j['session_days']),
        peopleTotal: _i(j['people_total']),
        peopleFiltered: _i(j['people_filtered']),
        rate: _n(j['rate']),
        chartMode: _s(j['chart_mode']),
        chart: _ms(j['chart']).map(RatePoint.fromJson).toList(),
        monthly: _ms(j['monthly']).map(RatePoint.fromJson).toList(),
        sources: _ms(j['sources']).map(RatePoint.fromJson).toList(),
        people: _ms(j['people']).map(PersonStat.fromJson).toList(),
      );
}

class SabrCircleRow {
  final String label;
  final int students, done, pct, count;
  const SabrCircleRow(this.label, this.students, this.done, this.pct, this.count);

  factory SabrCircleRow.fromJson(Map<String, dynamic> j) =>
      SabrCircleRow(_s(j['label']), _i(j['students']), _i(j['done']), _i(j['pct']), _i(j['count']));
}

class SabrStats {
  final int count, students, done, pct;
  final double avg;
  final List<SabrCircleRow> circles;
  final List<({String label, int count})> monthly;

  const SabrStats({
    required this.count,
    required this.students,
    required this.done,
    required this.pct,
    required this.avg,
    required this.circles,
    required this.monthly,
  });

  factory SabrStats.fromJson(Map<String, dynamic> j) => SabrStats(
        count: _i(j['count']),
        students: _i(j['students']),
        done: _i(j['done']),
        pct: _i(j['pct']),
        avg: (j['avg'] as num?)?.toDouble() ?? 0,
        circles: _ms(j['circles']).map(SabrCircleRow.fromJson).toList(),
        monthly: [for (final m in _ms(j['monthly'])) (label: _s(m['label']), count: _i(m['count']))],
      );
}

class GeneralStats {
  final String start, end, scope, who, sort, firstRecord;
  final int daysSpan;
  final int? ageMin, ageMax;
  final bool limitedToCircles;
  final List<QuickRange> quickRanges;
  final List<({int id, String name})> circles;
  final PopulationStats? students, staff;
  final SabrStats? sabr;

  const GeneralStats({
    required this.start,
    required this.end,
    required this.scope,
    required this.who,
    required this.sort,
    required this.firstRecord,
    required this.daysSpan,
    required this.ageMin,
    required this.ageMax,
    required this.limitedToCircles,
    required this.quickRanges,
    required this.circles,
    required this.students,
    required this.staff,
    required this.sabr,
  });

  factory GeneralStats.fromJson(Map<String, dynamic> j) {
    Map<String, dynamic>? obj(Object? v) => v is Map<String, dynamic> ? v : null;
    final st = obj(j['students_stats']), sf = obj(j['staff_stats']), sb = obj(j['sabr_stats']);
    return GeneralStats(
      start: _s(j['start']),
      end: _s(j['end']),
      scope: _s(j['scope']).isEmpty ? 'all' : _s(j['scope']),
      who: _s(j['who']).isEmpty ? 'both' : _s(j['who']),
      sort: _s(j['sort']).isEmpty ? 'absence' : _s(j['sort']),
      firstRecord: _s(j['first_record']),
      daysSpan: _i(j['days_span']),
      ageMin: _n(j['age_min']),
      ageMax: _n(j['age_max']),
      limitedToCircles: j['limited_to_circles'] == true,
      quickRanges: _ms(j['quick_ranges']).map(QuickRange.fromJson).toList(),
      circles: [for (final c in _ms(j['circles'])) (id: _i(c['id']), name: _s(c['name']))],
      students: st == null ? null : PopulationStats.fromJson(st),
      staff: sf == null ? null : PopulationStats.fromJson(sf),
      sabr: sb == null ? null : SabrStats.fromJson(sb),
    );
  }
}
