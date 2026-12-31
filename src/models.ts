// نماذج بيانات التطبيق — مطابقة لاستجابات /api/app/v1/ و halaqat/teacher_api.py

export enum AttStatus {
  present = 'present',
  late = 'late',
  excused = 'excused',
  absent = 'absent',
}

export const ATT_STATUS_ORDER: AttStatus[] = [
  AttStatus.present,
  AttStatus.late,
  AttStatus.excused,
  AttStatus.absent,
];

export const ATT_STATUS_LABEL: Record<AttStatus, string> = {
  [AttStatus.present]: 'حاضر',
  [AttStatus.late]: 'متأخر',
  [AttStatus.excused]: 'إذن',
  [AttStatus.absent]: 'غائب',
};

export const STATUS_COLORS: Record<AttStatus, { main: string; bg: string }> = {
  [AttStatus.present]: { main: 'var(--color-success)', bg: 'var(--color-success-bg)' },
  [AttStatus.late]: { main: 'var(--color-late)', bg: 'var(--color-late-bg)' },
  [AttStatus.excused]: { main: 'var(--color-warning)', bg: 'var(--color-warning-bg)' },
  [AttStatus.absent]: { main: 'var(--color-error)', bg: 'var(--color-error-bg)' },
};

export function statusFromValue(v: string | null | undefined): AttStatus | null {
  switch (v) {
    case 'present':
      return AttStatus.present;
    case 'late':
      return AttStatus.late;
    case 'excused':
      return AttStatus.excused;
    case 'absent':
      return AttStatus.absent;
    default:
      return null;
  }
}

export interface CircleInfo {
  id: number;
  name: string;
  teacherName: string;
  studentCount: number;
}

export interface HistoryCell {
  date: string; // YYYY-MM-DD
  status: AttStatus | null;
}

export interface StudentRow {
  id: number;
  name: string;
  status: AttStatus | null;
  history: HistoryCell[];
  historyRate: number | null;
  lastPage: number | null;
}

export interface TeacherInfo {
  id: number;
  name: string;
  status: AttStatus | null;
}

export interface StudentsSheet {
  date: string;
  circle: CircleInfo;
  teacher: TeacherInfo | null;
  students: StudentRow[];
}

export interface StudentStats {
  id: number;
  name: string;
  present: number;
  late: number;
  absent: number;
  excused: number;
  sessions: number;
  rate: number | null;
  recitations: number;
  ayahs: number;
  lastPage: number | null;
}

export interface TrendPoint {
  key: string;
  rate: number | null;
}

export interface CircleStats {
  from: string;
  to: string;
  circle: CircleInfo;
  present: number;
  late: number;
  absent: number;
  excused: number;
  sessions: number;
  unrecorded: number;
  rate: number | null;
  students: StudentStats[];
  weekly: TrendPoint[];
  monthly: TrendPoint[];
}

// ── التسميع ──────────────────────────────────────────────

export enum RecKind {
  newMemorization = 'new',
  review = 'review',
  reading = 'reading',
}

export const REC_KIND_ORDER: RecKind[] = [
  RecKind.newMemorization,
  RecKind.review,
  RecKind.reading,
];

export const REC_KIND_LABEL: Record<RecKind, string> = {
  [RecKind.newMemorization]: 'حفظ جديد',
  [RecKind.review]: 'مراجعة',
  [RecKind.reading]: 'قراءة على الحاضر',
};

export function recKindFromValue(v: string | null | undefined): RecKind | null {
  switch (v) {
    case 'new':
      return RecKind.newMemorization;
    case 'review':
      return RecKind.review;
    case 'reading':
      return RecKind.reading;
    default:
      return null;
  }
}

export enum RecMode {
  pages = 'pages',
  surah = 'surah',
}

export const REC_MODE_LABEL: Record<RecMode, string> = {
  [RecMode.pages]: 'بالصفحات',
  [RecMode.surah]: 'بأسماء السور',
};

export enum RecGrade {
  excellent = 'excellent',
  veryGood = 'very_good',
  good = 'good',
  acceptable = 'acceptable',
  repeat = 'repeat',
}

export const REC_GRADE_ORDER: RecGrade[] = [
  RecGrade.excellent,
  RecGrade.veryGood,
  RecGrade.good,
  RecGrade.acceptable,
  RecGrade.repeat,
];

export const REC_GRADE_LABEL: Record<RecGrade, string> = {
  [RecGrade.excellent]: 'ممتاز',
  [RecGrade.veryGood]: 'جيد جداً',
  [RecGrade.good]: 'جيد',
  [RecGrade.acceptable]: 'مقبول',
  [RecGrade.repeat]: 'يحتاج إعادة',
};

export function recGradeFromValue(v: string | null | undefined): RecGrade | null {
  switch (v) {
    case 'excellent':
      return RecGrade.excellent;
    case 'very_good':
      return RecGrade.veryGood;
    case 'good':
      return RecGrade.good;
    case 'acceptable':
      return RecGrade.acceptable;
    case 'repeat':
      return RecGrade.repeat;
    default:
      return null;
  }
}

export interface RecitationEntry {
  id: number;
  studentId: number;
  date: string;
  kind: RecKind;
  mode: RecMode;
  fromPage: number | null;
  toPage: number | null;
  surah: number | null;
  surahName: string;
  rangeDisplay: string;
  grade: RecGrade | null;
  notes: string;
  ayahCount: number;
  fraction: number | null;
  partnerId: number | null;
  partnerName: string;
  partnerRole: string;
  naqarat: number | null;
  raddat: number | null;
}

// ── Parsers ──────────────────────────────────────────────

type JsonMap = Record<string, unknown>;

const asInt = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : d);
const asNullInt = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : null);
const asStr = (v: unknown): string => (typeof v === 'string' ? v : '');
const asArr = (v: unknown): JsonMap[] =>
  Array.isArray(v) ? (v.filter((x) => x !== null && typeof x === 'object') as JsonMap[]) : [];
const asObj = (v: unknown): JsonMap => (v && typeof v === 'object' ? (v as JsonMap) : {});

export function parseCircleInfo(j: JsonMap): CircleInfo {
  return {
    id: asInt(j.id),
    name: asStr(j.name),
    teacherName: asStr(j.teacher_name),
    studentCount: asInt(j.student_count),
  };
}

export function parseStudentRow(j: JsonMap): StudentRow {
  const hist = asObj(j.history);
  return {
    id: asInt(j.id),
    name: asStr(j.name),
    status: statusFromValue(asStr(j.status) || null),
    history: asArr(hist.cells).map((c) => ({
      date: asStr(c.date),
      status: statusFromValue(asStr(c.status) || null),
    })),
    historyRate: asNullInt(hist.rate),
    lastPage: asNullInt(j.last_page),
  };
}

export function parseStudentsSheet(j: JsonMap): StudentsSheet {
  const t = j.teacher as JsonMap | null | undefined;
  return {
    date: asStr(j.date),
    circle: parseCircleInfo(asObj(j.circle)),
    teacher: t
      ? {
          id: asInt(t.id),
          name: asStr(t.name),
          status: statusFromValue(asStr(t.status) || null),
        }
      : null,
    students: asArr(j.students).map(parseStudentRow),
  };
}

export function countSheetStatus(sheet: StudentsSheet, status: AttStatus): number {
  return sheet.students.filter((s) => s.status === status).length;
}

export function parseCircleStats(j: JsonMap): CircleStats {
  const sum = asObj(j.summary);
  return {
    from: asStr(j.from),
    to: asStr(j.to),
    circle: parseCircleInfo(asObj(j.circle)),
    present: asInt(sum.present),
    late: asInt(sum.late),
    absent: asInt(sum.absent),
    excused: asInt(sum.excused),
    sessions: asInt(sum.sessions),
    unrecorded: asInt(sum.unrecorded),
    rate: asNullInt(sum.rate),
    students: asArr(j.students).map((s) => ({
      id: asInt(s.id),
      name: asStr(s.name),
      present: asInt(s.present),
      late: asInt(s.late),
      absent: asInt(s.absent),
      excused: asInt(s.excused),
      sessions: asInt(s.sessions),
      rate: asNullInt(s.rate),
      recitations: asInt(s.recitations),
      ayahs: asInt(s.ayahs),
      lastPage: asNullInt(s.last_page),
    })),
    weekly: asArr(j.weekly).map((w) => ({
      key: asStr(w.start),
      rate: asNullInt(w.rate),
    })),
    monthly: asArr(j.monthly).map((m) => ({
      key: asStr(m.month),
      rate: asNullInt(m.rate),
    })),
  };
}

export function parseRecitationEntry(j: JsonMap): RecitationEntry {
  return {
    id: asInt(j.id),
    studentId: asInt(j.student_id),
    date: asStr(j.date),
    kind: recKindFromValue(asStr(j.kind)) ?? RecKind.newMemorization,
    mode: asStr(j.mode) === 'surah' ? RecMode.surah : RecMode.pages,
    fromPage: asNullInt(j.from_page),
    toPage: asNullInt(j.to_page),
    surah: asNullInt(j.surah),
    surahName: asStr(j.surah_name),
    rangeDisplay: asStr(j.range_display),
    grade: recGradeFromValue(asStr(j.grade)),
    notes: asStr(j.notes).replace(/^\[uid:[^\]]*\]\s*/, ''),
    ayahCount: asInt(j.ayah_count),
    fraction: asNullInt(j.fraction),
    partnerId: asNullInt(j.partner_id),
    partnerName: asStr(j.partner_name),
    partnerRole: asStr(j.partner_role),
    naqarat: asNullInt(j.naqarat),
    raddat: asNullInt(j.raddat),
  };
}
