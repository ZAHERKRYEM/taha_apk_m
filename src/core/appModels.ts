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
}

export function parsePhoneEntry(j: JsonMap): PhoneEntry {
  const num = asStr(j.number);
  return {
    key: asStr(j.key),
    label: asStr(j.label),
    number: num,
    display: asStr(j.display) || num,
  };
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
