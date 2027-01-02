// نماذج استجابات /api/app/v1/ (مطابقة لـ lib/core/app_models.dart)

import { AttStatus, RecitationEntry, parseRecitationEntry, statusFromValue } from '../models';

type JsonMap = Record<string, unknown>;

const asInt = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : d);
const asNullInt = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : null);
const asStr = (v: unknown): string => (typeof v === 'string' ? v : '');
const asArr = (v: unknown): JsonMap[] =>
  Array.isArray(v) ? (v.filter((x) => x !== null && typeof x === 'object') as JsonMap[]) : [];

export interface AppUser {
  id: number;
  username: string;
  name: string;
  role: string;
  roleLabel: string;
  capabilities: string[];
}

export function userCan(user: AppUser | null | undefined, cap: string): boolean {
  return !!user && user.capabilities.includes(cap);
}

export function isManager(user: AppUser | null | undefined): boolean {
  return userCan(user, 'students.manage') && userCan(user, 'circles.manage');
}

export function isTeacherRole(user: AppUser | null | undefined): boolean {
  return !!user && (user.role === 'teacher' || user.role === 'teacher_sabr');
}

/** يمنع حسابات الأساتذة من تصدير أي ملف من التطبيق */
export function canExportFiles(user: AppUser | null | undefined): boolean {
  return !!user && !isTeacherRole(user);
}

export interface RoleScopedLabels {
  circles: string;
  circlesManage: string;
  teachers: string;
  students: string;
  stats: string;
  daily: string;
  absentees: string;
  home: string;
  more: string;
}

export function roleScopedLabels(user: AppUser | null | undefined): RoleScopedLabels {
  if (isTeacherRole(user)) {
    return {
      circles: 'حلقتي',
      circlesManage: 'حلقتي',
      teachers: 'ملفي',
      students: 'طلابي',
      stats: 'إحصاءاتي',
      daily: 'اليومية',
      absentees: 'الغائبون',
      home: 'الرئيسية',
      more: 'المزيد',
    };
  }
  return {
    circles: 'الحلقات',
    circlesManage: 'إدارة الحلقات',
    teachers: 'الأساتذة',
    students: 'الطلاب',
    stats: 'الإحصاءات',
    daily: 'اليومية',
    absentees: 'الغائبون',
    home: 'الرئيسية',
    more: 'المزيد',
  };
}

/** قائمة صلات القرابة المعتمدة في التطبيق والخادم */
export const PHONE_RELATIONS = ['والد', 'والدة', 'أخ', 'أخت', 'جد', 'عم', 'خال', 'الطالب نفسه'] as const;
export type PhoneRelation = (typeof PHONE_RELATIONS)[number];

const APP_ACCESS_CAPS = [
  'circles.read',
  'students.read',
  'stats.read',
  'absentees.read',
  'courses.read',
  'teachers.read',
  'teachers.attendance',
  'assistant.use',
  'phones.manage',
  'viewers.manage',
  'accounts.manage',
  'developer.tools',
  'backup.send',
];

export function hasAppAccess(user: AppUser | null | undefined): boolean {
  return !!user && APP_ACCESS_CAPS.some((c) => user.capabilities.includes(c));
}

export function parseAppUser(j: JsonMap): AppUser {
  return {
    id: asInt(j.id),
    username: asStr(j.username),
    name: asStr(j.name),
    role: asStr(j.role),
    roleLabel: asStr(j.role_label),
    capabilities: Array.isArray(j.capabilities) ? j.capabilities.map((e) => String(e)) : [],
  };
}

export function appUserToJson(u: AppUser): JsonMap {
  return {
    id: u.id,
    username: u.username,
    name: u.name,
    role: u.role,
    role_label: u.roleLabel,
    capabilities: u.capabilities,
  };
}

export interface PersonRef {
  id: number;
  name: string;
}

function parsePersonRef(v: unknown): PersonRef | null {
  if (!v || typeof v !== 'object') return null;
  const j = v as JsonMap;
  return { id: asInt(j.id), name: asStr(j.name) };
}

export interface CircleSummary {
  id: number;
  name: string;
  description: string;
  teacher: PersonRef | null;
  substitute: PersonRef | null;
  studentCount: number;
}

export function circleTeacherName(c: CircleSummary): string {
  return (c.substitute ?? c.teacher)?.name ?? '';
}

export function parseCircleSummary(j: JsonMap): CircleSummary {
  return {
    id: asInt(j.id),
    name: asStr(j.name),
    description: asStr(j.description),
    teacher: parsePersonRef(j.teacher),
    substitute: parsePersonRef(j.substitute_teacher),
    studentCount: asInt(j.student_count),
  };
}

export interface PhoneEntry {
  key: string;
  label: string;
  number: string;
  display: string;
  wa?: string;
}

export function parsePhoneEntry(j: JsonMap): PhoneEntry {
  const num = asStr(j.number);
  return {
    key: asStr(j.key),
    label: asStr(j.label),
    number: num,
    display: asStr(j.display) || num,
    wa: asStr(j.wa) || undefined,
  };
}

export interface PhonePreviewResult {
  token: string;
  description: string;
  expiresIn: number;
  phones: PhoneEntry[];
}

export function parsePhonePreview(j: JsonMap): PhonePreviewResult {
  return {
    token: asStr(j.token),
    description: asStr(j.description),
    expiresIn: asInt(j.expires_in, 1800),
    phones: asArr(j.phones).map(parsePhoneEntry),
  };
}

/** حساب رقم الأولوية (1-based) بعد تحريك الرقم للأعلى أو للأسفل */
export function computeMovePriority(currentIndex: number, direction: 'up' | 'down', total: number): string {
  const maxIdx = Math.max(0, total - 1);
  const targetIdx = direction === 'up' ? Math.max(0, currentIndex - 1) : Math.min(maxIdx, currentIndex + 1);
  return String(targetIdx + 1);
}

/** التحقق إن كان خطأ الخادم ناتجاً عن عدم دعم اسم الإجراء (وليس خطأ تحقق في الحقول) */
export function isUnsupportedPhoneActionError(message: string): boolean {
  return /(إجراء|عملية).*(غير|مدعوم|معروف|صالح|مسموح)|(invalid|unknown|unsupported)\s*action|action.*(invalid|unknown|unsupported)/i.test(
    message,
  );
}

export interface StudentItem {
  id: number;
  name: string;
  notes: string;
  circleId: number | null;
  circleName: string;
  age: number | null;
  phones: PhoneEntry[];
}

export function parseStudentItem(j: JsonMap): StudentItem {
  const c = j.circle as JsonMap | null | undefined;
  return {
    id: asInt(j.id),
    name: asStr(j.name),
    notes: asStr(j.notes),
    circleId: c ? asInt(c.id) : null,
    circleName: c ? asStr(c.name) : '',
    age: asNullInt(j.age),
    phones: asArr(j.phones).map(parsePhoneEntry),
  };
}

export interface StudentsPage {
  total: number;
  students: StudentItem[];
}

export function parseStudentsPage(j: JsonMap): StudentsPage {
  return {
    total: asInt(j.total),
    students: asArr(j.students).map(parseStudentItem),
  };
}

export interface AbsenteeRow {
  id: number;
  name: string;
  weekAbsences: number;
  monthAbsences: number;
}

export interface AbsenteeGroup {
  circleId: number;
  circleName: string;
  students: AbsenteeRow[];
}

export interface AbsenteesDay {
  date: string;
  absent: AbsenteeGroup[];
  excused: AbsenteeGroup[];
  late: AbsenteeGroup[];
  totalAbsent: number;
  totalExcused: number;
  totalLate: number;
}

function parseAbsenteeGroups(v: unknown): AbsenteeGroup[] {
  return asArr(v).map((g) => {
    const c = (g.circle as JsonMap) ?? {};
    return {
      circleId: asInt(c.id),
      circleName: asStr(c.name),
      students: asArr(g.students).map((s) => ({
        id: asInt(s.id),
        name: asStr(s.name),
        weekAbsences: asInt(s.week_absences),
        monthAbsences: asInt(s.month_absences),
      })),
    };
  });
}

export function parseAbsenteesDay(j: JsonMap): AbsenteesDay {
  const t = (j.totals as JsonMap) ?? {};
  return {
    date: asStr(j.date),
    absent: parseAbsenteeGroups(j.absent),
    excused: parseAbsenteeGroups(j.excused),
    late: parseAbsenteeGroups(j.late),
    totalAbsent: asInt(t.absent),
    totalExcused: asInt(t.excused),
    totalLate: asInt(t.late),
  };
}

export interface SabrItem {
  id: number;
  date: string;
  notes: string;
  daysAgo: number | null;
}

export function parseSabrItem(j: JsonMap): SabrItem {
  return {
    id: asInt(j.id),
    date: asStr(j.date),
    notes: asStr(j.notes),
    daysAgo: asNullInt(j.days_ago),
  };
}

export interface StudentProfile {
  student: StudentItem;
  present: number;
  late: number;
  excused: number;
  absent: number;
  total: number;
  rate30: number | null;
  rate90: number | null;
  recentAttendance: { date: string; status: AttStatus | null }[];
  recitationCount: number;
  recitationCount30: number;
  recitationPages: number;
  lastPage: number | null;
  daysSinceLastRecitation: number | null;
  recentRecitations: RecitationEntry[];
  hasSabr: boolean;
  sabrCount: number;
  sabrDaysSinceLast: number | null;
  recentSabr: SabrItem[];
  courses: string[];
}

export function parseStudentProfile(j: JsonMap): StudentProfile {
  const a = (j.attendance as JsonMap) ?? {};
  const r = (j.recitation as JsonMap) ?? {};
  const s = j.sabr as JsonMap | null | undefined;
  return {
    student: parseStudentItem((j.student as JsonMap) ?? {}),
    present: asInt(a.present),
    late: asInt(a.late),
    excused: asInt(a.excused),
    absent: asInt(a.absent),
    total: asInt(a.total),
    rate30: typeof a.rate_30 === 'number' ? a.rate_30 : null,
    rate90: typeof a.rate_90 === 'number' ? a.rate_90 : null,
    recentAttendance: asArr(a.recent).map((e) => ({
      date: asStr(e.date),
      status: statusFromValue(asStr(e.status) || null),
    })),
    recitationCount: asInt(r.count),
    recitationCount30: asInt(r.count_30),
    recitationPages: asInt(r.pages),
    lastPage: asNullInt(r.last_page),
    daysSinceLastRecitation: asNullInt(r.days_since_last),
    recentRecitations: asArr(r.recent).map(parseRecitationEntry),
    hasSabr: s != null,
    sabrCount: asInt(s?.count),
    sabrDaysSinceLast: asNullInt(s?.days_since_last),
    recentSabr: asArr(s?.recent).map(parseSabrItem),
    courses: asArr(j.courses).map((c) => asStr(c.name)),
  };
}

// ── رسائل الغياب عبر واتساب ──

export const DEFAULT_WHATSAPP_ABSENT_MESSAGE =
  '🍀 السلام عليكم ورحمة الله وبركاته\n' +
  '      حياكم الله\n' +
  '🔴 لأخذ العلم قد تغيب ابنكم {student_name} عن المسجد اليوم {date}.\n' +
  '👈🏻 يرجى منكم تبرير الغياب في المرات\n' +
  '      القادمة قبل الغياب\n' +
  '      ولكم جزيل الشكر🌷\n\n' +
  'إدارة المسجد';

export const WHATSAPP_MESSAGE_PLACEHOLDERS = [
  { token: '{student_name}', label: 'اسم الطالب' },
  { token: '{circle_name}', label: 'اسم الحلقة' },
  { token: '{date}', label: 'التاريخ' },
  { token: '{week_absences}', label: 'غياب الأسبوع' },
  { token: '{month_absences}', label: 'غياب الشهر' },
] as const;

const ALLOWED_PLACEHOLDER_KEYS = new Set([
  'student_name',
  'circle_name',
  'date',
  'week_absences',
  'month_absences',
]);

/** يطابق تحقق WhatsAppAbsentForm.clean_message في الخادم لمنع الأقواس غير الصحيحة */
export function validateWhatsappTemplate(text: string): string | null {
  if (!text.trim()) return 'أدخل نص الرسالة أولاً.';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '{') {
      if (text[i + 1] === '{') {
        i += 2;
        continue;
      }
      const end = text.indexOf('}', i + 1);
      if (end === -1) {
        return 'نص الرسالة يحوي قوساً مفتوحاً { غير مغلق.';
      }
      const key = text.slice(i + 1, end);
      if (!ALLOWED_PLACEHOLDER_KEYS.has(key)) {
        return `المتغيّر {${key}} غير مسموح. المتغيّرات المسموحة: {student_name} {circle_name} {date} {week_absences} {month_absences}`;
      }
      i = end + 1;
      continue;
    }
    if (ch === '}') {
      if (text[i + 1] === '}') {
        i += 2;
        continue;
      }
      return 'نص الرسالة يحوي قوساً مغلقاً } غير مطابق.';
    }
    i++;
  }
  return null;
}

export interface WhatsappAbsentPerson {
  id: number;
  name: string;
  circle: string;
  circleId: number;
  phones: string[];
  canSend: boolean;
}

export interface WhatsappAbsentPreview {
  token: string;
  expiresIn: number;
  date: string;
  circle: { id: number; name: string } | null;
  message: string;
  people: WhatsappAbsentPerson[];
}

export interface WhatsappAbsentConfirmResult {
  queued: number;
  note: string;
}

export function parseWhatsappAbsentPreview(j: JsonMap): WhatsappAbsentPreview {
  const c = j.circle as JsonMap | null | undefined;
  return {
    token: asStr(j.token),
    expiresIn: asInt(j.expires_in, 1800),
    date: asStr(j.date),
    circle: c ? { id: asInt(c.id), name: asStr(c.name) } : null,
    message: asStr(j.message),
    people: asArr(j.people).map((p) => ({
      id: asInt(p.id),
      name: asStr(p.name),
      circle: asStr(p.circle),
      circleId: asInt(p.circle_id),
      phones: Array.isArray(p.phones) ? p.phones.map((x) => String(x)).filter(Boolean) : [],
      canSend: p.can_send === true,
    })),
  };
}

export function parseWhatsappAbsentConfirmResult(j: JsonMap): WhatsappAbsentConfirmResult {
  return {
    queued: asInt(j.queued),
    note: asStr(j.note) || 'بدأ الإرسال في الخلفية؛ سيصل تقرير النتيجة إلى تلغرام.',
  };
}

// ── تقرير الإنجاز اليومي لطالب ──

export interface DailyReportRecitation {
  range: string;
  kind: string;
  kindDisplay: string;
  gradeDisplay: string;
  naqarat: number;
  raddat: number;
  partnerName: string;
  partnerRole: string;
  notes: string;
}

export interface DailyReportData {
  student: {
    id: number;
    name: string;
    circle: string;
  };
  date: string;
  weekday: string;
  attendance: {
    status: AttStatus | null;
    statusDisplay: string;
  } | null;
  recitations: DailyReportRecitation[];
  sabr: { notes: string }[];
  totals: {
    pages: number;
    naqarat: number;
    raddat: number;
  };
}

export function parseDailyReport(j: JsonMap): DailyReportData {
  const s = (j.student as JsonMap) ?? {};
  const att = j.attendance && typeof j.attendance === 'object' ? (j.attendance as JsonMap) : null;
  const tot = (j.totals as JsonMap) ?? {};
  return {
    student: {
      id: asInt(s.id),
      name: asStr(s.name),
      circle: asStr(s.circle),
    },
    date: asStr(j.date),
    weekday: asStr(j.weekday),
    attendance: att
      ? {
          status: statusFromValue(asStr(att.status) || null),
          statusDisplay: asStr(att.status_display),
        }
      : null,
    recitations: asArr(j.recitations).map((r) => ({
      range: asStr(r.range),
      kind: asStr(r.kind),
      kindDisplay: asStr(r.kind_display),
      gradeDisplay: asStr(r.grade_display),
      naqarat: asInt(r.naqarat),
      raddat: asInt(r.raddat),
      partnerName: asStr(r.partner_name),
      partnerRole: asStr(r.partner_role),
      notes: asStr(r.notes),
    })),
    sabr: asArr(j.sabr).map((x) => ({ notes: asStr(x.notes) })),
    totals: {
      pages: typeof tot.pages === 'number' && Number.isFinite(tot.pages) ? tot.pages : 0,
      naqarat: asInt(tot.naqarat),
      raddat: asInt(tot.raddat),
    },
  };
}

// ── ملاحظات الطلاب الداخلية (/api/app/v1/student-notes/) ──
export const STUDENT_NOTE_MAX_LENGTH = 4000;

export interface StudentNoteItem {
  id: number;
  studentId: number;
  studentName: string;
  text: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  editedBy: string;
  canEdit: boolean;
}

export interface StudentNotesPage {
  notes: StudentNoteItem[];
  page: number;
  pages: number;
  total: number;
}

export function parseStudentNoteItem(j: JsonMap): StudentNoteItem {
  const s = j.student && typeof j.student === 'object' ? (j.student as JsonMap) : {};
  return {
    id: asInt(j.id),
    studentId: asInt(s.id ?? j.student_id),
    studentName: asStr(s.name ?? j.student_name),
    text: asStr(j.text),
    createdAt: asStr(j.created_at),
    updatedAt: asStr(j.updated_at),
    createdBy: asStr(j.created_by),
    editedBy: asStr(j.edited_by),
    canEdit: j.can_edit === true,
  };
}

export function parseStudentNotesPage(j: JsonMap): StudentNotesPage {
  const notes = asArr(j.notes).map(parseStudentNoteItem);
  const page = Math.max(1, asInt(j.page) || 1);
  const pages = Math.max(1, asInt(j.pages) || 1);
  const total = typeof j.total === 'number' && Number.isFinite(j.total) ? Math.max(0, Math.trunc(j.total)) : notes.length;
  return { notes, page, pages, total };
}



