// عميل واجهة التطبيق الموحَّدة /api/app/v1/ (مطابق لـ lib/core/api.dart)

import {
  AttStatus,
  CircleStats,
  RecGrade,
  RecKind,
  RecMode,
  RecitationEntry,
  StudentsSheet,
  parseCircleStats,
  parseRecitationEntry,
  parseStudentsSheet,
} from '../models';
import {
  AbsenteesDay,
  AppUser,
  CircleSummary,
  StudentProfile,
  StudentsPage,
  parseAbsenteesDay,
  parseAppUser,
  parseCircleSummary,
  parseStudentProfile,
  parseStudentsPage,
} from './appModels';
import { GeneralStats, parseGeneralStats } from './statsModels';

export class ApiException extends Error {
  readonly statusCode: number | null;

  constructor(message: string, statusCode: number | null = null) {
    super(message);
    this.name = 'ApiException';
    this.statusCode = statusCode;
  }

  get unauthorized(): boolean {
    return this.statusCode === 401;
  }
}

// ── إشعار تأخر الخادم (استيقاظ من السكون على Render) ──
type SlowListener = (slow: boolean) => void;
const slowListeners = new Set<SlowListener>();
let slowRequests = 0;
let isSlow = false;

function setSlow(next: boolean) {
  if (isSlow === next) return;
  isSlow = next;
  slowListeners.forEach((fn) => fn(next));
}

export function subscribeServerSlow(fn: SlowListener): () => void {
  slowListeners.add(fn);
  fn(isSlow);
  return () => {
    slowListeners.delete(fn);
  };
}

function isRetryableNetworkError(e: unknown): boolean {
  const low = String(e).toLowerCase();
  const fatal = ['failed host lookup', 'nodename nor servname', 'permission denied', 'operation not permitted', 'handshake', 'certificate'];
  return !fatal.some((f) => low.includes(f));
}

function describeNetworkError(e: unknown): string {
  const low = String(e).toLowerCase();
  if (low.includes('failed host lookup') || low.includes('nodename nor servname')) {
    return 'تعذّر العثور على الخادم — تحقق من العنوان ومن اتصال الإنترنت.';
  }
  if (low.includes('connection refused') || low.includes('connection reset')) {
    return 'رفض الخادم الاتصال — تأكد أنه يعمل وأن العنوان صحيح.';
  }
  if (low.includes('handshake') || low.includes('certificate') || low.includes('ssl')) {
    return 'فشل التحقق من شهادة HTTPS — تحقق من العنوان ومن تاريخ ووقت الجهاز.';
  }
  return 'تعذّر الاتصال بالخادم — تحقق من الإنترنت والعنوان.';
}

const delay = (ms: number) => new Promise((res) => window.setTimeout(res, ms));

export interface RecitationsOverview {
  records: RecitationEntry[];
  lastPage: number | null;
  circleId: number | null;
}

export interface TeacherRef {
  id: number;
  name: string;
  circleCount: number;
  phone: string;
}

export interface CircleMate {
  id: number;
  name: string;
}

export interface AddRecitationParams {
  studentId: number;
  date: string;
  kind: RecKind;
  mode: RecMode;
  fromPage: number;
  toPage?: number;
  surah?: number | null;
  grade?: RecGrade | null;
  notes?: string;
  clientUid?: string;
  fraction?: number | null;
  partnerId?: number | null;
}

export interface UpdateRecitationParams {
  id: number;
  date: string;
  kind: RecKind;
  mode: RecMode;
  fromPage: number;
  toPage?: number;
  surah?: number | null;
  grade?: RecGrade | null;
  notes?: string;
  fraction?: number | null;
  partnerId?: number | null;
  partnerTouched?: boolean;
}

type JsonMap = Record<string, unknown>;
const asList = (v: unknown): JsonMap[] => (Array.isArray(v) ? (v as JsonMap[]) : []);

export class AdminApi {
  private static readonly prefix = 'api/app/v1/';
  private static readonly attemptTimeoutMs = 45000;
  private static readonly maxAttempts = 3;

  baseUrl: string;
  token: string | null;
  onUnauthorized?: () => void;

  constructor(baseUrl: string, token: string | null = null) {
    this.baseUrl = baseUrl;
    this.token = token;
  }

  private buildUrl(path: string, query?: Record<string, string | undefined | null>): string {
    let b = this.baseUrl.trim();
    if (!b) throw new ApiException('لم يُضبَط عنوان الخادم.');
    if (!/^https?:\/\//i.test(b)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(b)) {
        throw new ApiException('عنوان الخادم يجب أن يبدأ بـ https:// أو http://.');
      }
      b = `https://${b}`;
    }
    while (b.endsWith('/')) b = b.slice(0, -1);
    let url: URL;
    try {
      url = new URL(`${b}/${AdminApi.prefix}${path}`);
    } catch {
      throw new ApiException('عنوان الخادم غير صالح — تحقق من الصيغة.');
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new ApiException('عنوان الخادم يجب أن يبدأ بـ https:// أو http://.');
    }
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') {
          url.searchParams.set(k, v);
        }
      }
    }
    return url.toString();
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) h.Authorization = `Bearer ${this.token}`;
    return h;
  }

  private async parse(res: Response): Promise<JsonMap> {
    if (res.status >= 500) {
      try {
        const errBody = (await res.json()) as JsonMap;
        const msg =
          typeof errBody.error === 'string' && errBody.error.trim()
            ? errBody.error
            : typeof errBody.msg === 'string' && errBody.msg.trim()
              ? errBody.msg
              : '';
        if (msg) throw new ApiException(msg, res.status);
      } catch (e) {
        if (e instanceof ApiException) throw e;
      }
      throw new ApiException(`الخادم غير جاهز حالياً (${res.status}) — حاول بعد لحظات.`, res.status);
    }
    let body: JsonMap;
    try {
      body = (await res.json()) as JsonMap;
    } catch {
      throw new ApiException(`استجابة غير مفهومة من الخادم (رمز ${res.status}) — تحقق من عنوان الخادم.`, res.status);
    }
    if (res.status === 401) {
      this.onUnauthorized?.();
      throw new ApiException((body.error as string) || 'انتهت الجلسة، أعد الدخول.', 401);
    }
    if (body.ok !== true) {
      throw new ApiException((body.error as string) || (body.msg as string) || 'حدث خطأ غير متوقع.', res.status);
    }
    return body;
  }

  private async send(fn: (signal: AbortSignal) => Promise<Response>, retry = true): Promise<JsonMap> {
    const attempts = retry ? AdminApi.maxAttempts : 1;
    let flagged = false;
    const slowTimer = window.setTimeout(() => {
      flagged = true;
      slowRequests++;
      setSlow(true);
    }, 5000);

    try {
      let last: ApiException | null = null;
      for (let i = 1; i <= attempts; i++) {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), AdminApi.attemptTimeoutMs);
        let res: Response;
        try {
          res = await fn(controller.signal);
        } catch (e) {
          window.clearTimeout(timeoutId);
          const isAbort = e instanceof DOMException && e.name === 'AbortError';
          if (isAbort) {
            last = new ApiException('الخادم لم يستجب بعد (قد يكون يستيقظ من السكون) — حاول بعد لحظات.');
            if (i < attempts) {
              await delay(2000 * i);
              continue;
            }
            throw last;
          }
          last = new ApiException(describeNetworkError(e));
          if (i < attempts && isRetryableNetworkError(e)) {
            await delay(2000 * i);
            continue;
          }
          throw last;
        }
        window.clearTimeout(timeoutId);
        if ((res.status === 502 || res.status === 503 || res.status === 504) && i < attempts) {
          last = new ApiException(`الخادم يستيقظ (${res.status})…`);
          await delay(3000 * i);
          continue;
        }
        return await this.parse(res);
      }
      throw last ?? new ApiException('تعذّر الاتصال بالخادم.');
    } finally {
      window.clearTimeout(slowTimer);
      if (flagged) {
        slowRequests = Math.max(0, slowRequests - 1);
        if (slowRequests === 0) setSlow(false);
      }
    }
  }

  async get(path: string, query?: Record<string, string | undefined | null>): Promise<JsonMap> {
    const url = this.buildUrl(path, query);
    return this.send((signal) => fetch(url, { method: 'GET', headers: this.headers(), signal }));
  }

  async post(path: string, body: JsonMap = {}, retry = false): Promise<JsonMap> {
    const url = this.buildUrl(path);
    return this.send(
      (signal) =>
        fetch(url, {
          method: 'POST',
          headers: this.headers(),
          body: JSON.stringify(body),
          signal,
        }),
      retry,
    );
  }

  // ── الدخول والهوية ──
  async login(username: string, password: string): Promise<{ token: string; user: AppUser }> {
    const url = this.buildUrl('auth/login/');
    const body = await this.send((signal) =>
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
        signal,
      }),
    );
    return {
      token: body.token as string,
      user: parseAppUser(body.user as JsonMap),
    };
  }

  async me(): Promise<AppUser> {
    const body = await this.get('me/');
    return parseAppUser(body.user as JsonMap);
  }

  async ping(): Promise<void> {
    const url = this.buildUrl('ping/');
    await this.send((signal) => fetch(url, { method: 'GET', signal }));
  }

  // ── الحلقات والحضور ──
  async circles(): Promise<CircleSummary[]> {
    const body = await this.get('circles/');
    return asList(body.circles).map(parseCircleSummary);
  }

  async circleDay(circleId: number, date: string): Promise<StudentsSheet> {
    const body = await this.get(`circles/${circleId}/day/`, { date });
    return parseStudentsSheet(body);
  }

  async saveAttendance(circleId: number, date: string, records: { studentId: number; status: AttStatus }[]): Promise<void> {
    await this.post(
      `circles/${circleId}/attendance/`,
      {
        date,
        records: records.map((r) => ({ student_id: r.studentId, status: r.status })),
      },
      true,
    );
  }

  async saveTeacherAttendance(circleId: number, date: string, status: AttStatus): Promise<void> {
    await this.post(`circles/${circleId}/attendance/`, { date, kind: 'teacher', status }, true);
  }

  async circleStats(circleId: number, from: string, to: string): Promise<CircleStats> {
    const body = await this.get(`circles/${circleId}/stats/`, { from, to });
    return parseCircleStats(body);
  }

  async absentees(date: string, circleId?: number): Promise<AbsenteesDay> {
    const body = await this.get('absentees/', {
      date,
      circle_id: circleId != null ? String(circleId) : undefined,
    });
    return parseAbsenteesDay(body);
  }

  // ── الطلاب ──
  async students(opts: { q?: string; circleId?: number | null; status?: string; limit?: number; offset?: number } = {}): Promise<StudentsPage> {
    const body = await this.get('students/', {
      q: opts.q?.trim() || undefined,
      circle_id: opts.circleId != null ? String(opts.circleId) : undefined,
      status: opts.status ?? 'active',
      limit: String(opts.limit ?? 50),
      offset: String(opts.offset ?? 0),
    });
    return parseStudentsPage(body);
  }

  async studentProfile(id: number): Promise<StudentProfile> {
    const body = await this.get(`students/${id}/`);
    return parseStudentProfile(body);
  }

  // ── التسميع ──
  private recitationBody(p: Omit<AddRecitationParams, 'studentId' | 'partnerId'>): JsonMap {
    const toPage = p.toPage ?? p.fromPage;
    const out: JsonMap = {
      date: p.date,
      kind: p.kind,
      mode: p.mode,
      from_page: p.fromPage,
      to_page: toPage,
    };
    if (p.fraction != null && p.mode === RecMode.pages && toPage === p.fromPage) {
      out.fraction = p.fraction;
    }
    if (p.surah != null) out.surah = p.surah;
    if (p.grade != null) out.grade = p.grade;
    if (p.notes && p.notes.trim()) out.notes = p.notes.trim();
    if (p.clientUid) out.client_uid = p.clientUid;
    return out;
  }

  async addRecitation(p: AddRecitationParams): Promise<RecitationEntry> {
    const payload: JsonMap = {
      student_id: p.studentId,
      ...this.recitationBody(p),
    };
    if (p.partnerId != null) payload.partner_id = p.partnerId;
    const body = await this.post('recitations/add/', payload, !!p.clientUid);
    return parseRecitationEntry(body.recitation as JsonMap);
  }

  async updateRecitation(p: UpdateRecitationParams): Promise<RecitationEntry> {
    const payload: JsonMap = {
      id: p.id,
      ...this.recitationBody(p),
    };
    if (p.partnerTouched) payload.partner_id = p.partnerId ?? '';
    const body = await this.post('recitations/update/', payload);
    return parseRecitationEntry(body.recitation as JsonMap);
  }

  async deleteRecitation(id: number): Promise<void> {
    await this.post('recitations/delete/', { id });
  }

  async recitationsOverview(studentId: number, limit = 200): Promise<RecitationsOverview> {
    const body = await this.get(`students/${studentId}/recitations/`, { limit: String(limit) });
    const student = body.student as JsonMap | undefined;
    return {
      records: asList(body.recitations).map(parseRecitationEntry),
      lastPage: typeof body.last_page === 'number' ? Math.trunc(body.last_page) : null,
      circleId: typeof student?.circle_id === 'number' ? Math.trunc(student.circle_id) : null,
    };
  }

  async circleMates(circleId: number, exceptStudentId: number): Promise<CircleMate[]> {
    const page = await this.students({ circleId, limit: 200 });
    return page.students.filter((s) => s.id !== exceptStudentId).map((s) => ({ id: s.id, name: s.name }));
  }

  // ── الأساتذة ──
  async teachers(): Promise<TeacherRef[]> {
    const body = await this.get('teachers/');
    return asList(body.teachers).map((t) => ({
      id: Number(t.id),
      name: (t.name as string) ?? '',
      circleCount: Number(t.circle_count ?? 0),
      phone: (t.phone as string) ?? '',
    }));
  }

  async createTeacher(name: string, phone = ''): Promise<void> {
    await this.post('teachers/create/', { name: name.trim(), phone: phone.trim() });
  }

  async updateTeacher(id: number, name: string, phone: string): Promise<void> {
    await this.post(`teachers/${id}/update/`, { name: name.trim(), phone: phone.trim() });
  }

  async deleteTeacher(id: number): Promise<void> {
    await this.post(`teachers/${id}/delete/`);
  }

  // ── إدارة الحلقات ──
  async createCircle(opts: {
    name: string;
    displayOrder: number;
    description?: string;
    teacherId?: number | null;
    newTeacherName?: string;
    whatsappInvite?: string;
  }): Promise<void> {
    const body: JsonMap = {
      name: opts.name.trim(),
      description: (opts.description ?? '').trim(),
      display_order: opts.displayOrder,
    };
    if (opts.teacherId != null) body.teacher = opts.teacherId;
    if (opts.newTeacherName?.trim()) body.new_teacher_name = opts.newTeacherName.trim();
    if (opts.whatsappInvite?.trim()) body.whatsapp_group_invite = opts.whatsappInvite.trim();
    await this.post('circles/create/', body);
  }

  async updateCircle(id: number, name: string, description: string, whatsappInvite?: string): Promise<void> {
    const body: JsonMap = { name: name.trim(), description: description.trim() };
    if (whatsappInvite?.trim()) body.whatsapp_group_invite = whatsappInvite.trim();
    await this.post(`circles/${id}/update/`, body);
  }

  async deleteCircle(id: number): Promise<number> {
    const body = await this.post(`circles/${id}/delete/`);
    return Number(body.students_unassigned ?? 0);
  }

  async reorderCircles(order: number[]): Promise<void> {
    await this.post('circles/reorder/', { order }, true);
  }

  async setCircleTeacher(
    circleId: number,
    opts: { mode: string; teacherId?: number | null; newTeacherName?: string; date?: string },
  ): Promise<void> {
    const body: JsonMap = { mode: opts.mode };
    if (opts.teacherId != null) body.teacher_id = opts.teacherId;
    if (opts.newTeacherName?.trim()) body.new_teacher_name = opts.newTeacherName.trim();
    if (opts.date) body.date = opts.date;
    await this.post(`circles/${circleId}/teacher/`, body);
  }

  // ── الإحصاءات العامة ──
  async generalStats(opts: {
    from?: string;
    to?: string;
    scope?: string;
    who?: string;
    sort?: string;
    ageMin?: number | null;
    ageMax?: number | null;
  }): Promise<GeneralStats> {
    const body = await this.get('stats/', {
      from: opts.from,
      to: opts.to,
      scope: opts.scope ?? 'all',
      who: opts.who ?? 'both',
      sort: opts.sort ?? 'absence',
      age_min: opts.ageMin != null ? String(opts.ageMin) : undefined,
      age_max: opts.ageMax != null ? String(opts.ageMax) : undefined,
    });
    return parseGeneralStats(body);
  }

  // ── الدورات ──
  async createCourse(opts: {
    name: string;
    description?: string;
    teacherIds?: number[];
    newTeacherName?: string;
    studentIds?: number[];
  }): Promise<void> {
    const body: JsonMap = {
      name: opts.name.trim(),
      description: (opts.description ?? '').trim(),
      teachers: opts.teacherIds ?? [],
      students: opts.studentIds ?? [],
    };
    if (opts.newTeacherName?.trim()) body.new_teacher_name = opts.newTeacherName.trim();
    await this.post('courses/create/', body);
  }
}
