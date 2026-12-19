// نماذج استجابة GET /api/app/v1/stats/

type JsonMap = Record<string, unknown>;

const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : null);
const i = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : 0);
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const ms = (v: unknown): JsonMap[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as JsonMap[]) : [];

export interface QuickRange {
  label: string;
  from: string;
  to: string;
  on: boolean;
}

export interface RatePoint {
  label: string;
  rate: number | null;
  total: number;
}

export interface PersonStat {
  id: number;
  name: string;
  sub: string;
  rate: number | null;
  age: number | null;
  diff: number | null;
  rank: number | null;
  present: number;
  late: number;
  absent: number;
  excused: number;
  unrecorded: number;
  expected: number;
  sabr: number;
}

export interface PopulationStats {
  present: number;
  late: number;
  absent: number;
  excused: number;
  total: number;
  sessionDays: number;
  peopleTotal: number;
  peopleFiltered: number;
  rate: number | null;
  chartMode: string;
  chart: RatePoint[];
  monthly: RatePoint[];
  sources: RatePoint[];
  people: PersonStat[];
}

export interface SabrCircleRow {
  label: string;
  students: number;
  done: number;
  pct: number;
  count: number;
}

export interface SabrStats {
  count: number;
  students: number;
  done: number;
  pct: number;
  avg: number;
  circles: SabrCircleRow[];
  monthly: { label: string; count: number }[];
}

export interface GeneralStats {
  start: string;
  end: string;
  scope: string;
  who: string;
  sort: string;
  firstRecord: string;
  daysSpan: number;
  ageMin: number | null;
  ageMax: number | null;
  limitedToCircles: boolean;
  quickRanges: QuickRange[];
  circles: { id: number; name: string }[];
  students: PopulationStats | null;
  staff: PopulationStats | null;
  sabr: SabrStats | null;
}

function parseRatePoint(j: JsonMap): RatePoint {
  return { label: s(j.label), rate: n(j.rate), total: i(j.total) };
}

function parsePersonStat(j: JsonMap): PersonStat {
  return {
    id: i(j.id),
    name: s(j.name),
    sub: s(j.sub),
    rate: n(j.rate),
    age: n(j.age),
    diff: n(j.diff),
    rank: n(j.rank),
    present: i(j.present),
    late: i(j.late),
    absent: i(j.absent),
    excused: i(j.excused),
    unrecorded: i(j.unrecorded),
    expected: i(j.expected),
    sabr: i(j.sabr),
  };
}

function parsePopulationStats(j: JsonMap): PopulationStats {
  return {
    present: i(j.present),
    late: i(j.late),
    absent: i(j.absent),
    excused: i(j.excused),
    total: i(j.total),
    sessionDays: i(j.session_days),
    peopleTotal: i(j.people_total),
    peopleFiltered: i(j.people_filtered),
    rate: n(j.rate),
    chartMode: s(j.chart_mode),
    chart: ms(j.chart).map(parseRatePoint),
    monthly: ms(j.monthly).map(parseRatePoint),
    sources: ms(j.sources).map(parseRatePoint),
    people: ms(j.people).map(parsePersonStat),
  };
}

function parseSabrStats(j: JsonMap): SabrStats {
  return {
    count: i(j.count),
    students: i(j.students),
    done: i(j.done),
    pct: i(j.pct),
    avg: typeof j.avg === 'number' && Number.isFinite(j.avg) ? j.avg : 0,
    circles: ms(j.circles).map((c) => ({
      label: s(c.label),
      students: i(c.students),
      done: i(c.done),
      pct: i(c.pct),
      count: i(c.count),
    })),
    monthly: ms(j.monthly).map((m) => ({ label: s(m.label), count: i(m.count) })),
  };
}

export function parseGeneralStats(j: JsonMap): GeneralStats {
  const obj = (v: unknown): JsonMap | null => (v && typeof v === 'object' ? (v as JsonMap) : null);
  const st = obj(j.students_stats);
  const sf = obj(j.staff_stats);
  const sb = obj(j.sabr_stats);
  return {
    start: s(j.start),
    end: s(j.end),
    scope: s(j.scope) || 'all',
    who: s(j.who) || 'both',
    sort: s(j.sort) || 'absence',
    firstRecord: s(j.first_record),
    daysSpan: i(j.days_span),
    ageMin: n(j.age_min),
    ageMax: n(j.age_max),
    limitedToCircles: j.limited_to_circles === true,
    quickRanges: ms(j.quick_ranges).map((q) => ({
      label: s(q.label),
      from: s(q.from),
      to: s(q.to),
      on: q.on === true,
    })),
    circles: ms(j.circles).map((c) => ({ id: i(c.id), name: s(c.name) })),
    students: st ? parsePopulationStats(st) : null,
    staff: sf ? parsePopulationStats(sf) : null,
    sabr: sb ? parseSabrStats(sb) : null,
  };
}
