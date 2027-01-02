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
  DailyReportData,
  PHONE_RELATIONS,
  PhoneEntry,
  PhonePreviewResult,
  SabrItem,
  StudentNoteItem,
  StudentNotesPage,
  StudentProfile,
  StudentsPage,
  WhatsappAbsentConfirmResult,
  WhatsappAbsentPreview,
  parseAbsenteesDay,
  parseAppUser,
  parseCircleSummary,
  parseDailyReport,
  parsePhoneEntry,
  parsePhonePreview,
  parseSabrItem,
  parseStudentNoteItem,
  parseStudentNotesPage,
  parseStudentProfile,
  parseStudentsPage,
  parseWhatsappAbsentConfirmResult,
  parseWhatsappAbsentPreview,
} from './appModels';
import { GeneralStats, parseGeneralStats } from './statsModels';
import {
  DEFAULT_CACHE_TTL_MS,
  buildCacheKey,
  getCacheEpoch,
  getInvalidationPrefixes,
  invalidateCacheByPrefixes,
  isCacheStale,
  isNetworkOrServerStatusError,
  isOfflineBrowser,
  readCache,
  reportBgRefreshDone,
  reportCacheServed,
  reportLiveSuccess,
  shouldCachePath,
  writeCache,
} from './cache';

export interface GetOptions {
  forceRefresh?: boolean;
  ttlMs?: number;
}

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
  naqarat?: number;
  raddat?: number;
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
  naqarat?: number;
  raddat?: number;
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
    if (isOfflineBrowser()) {
      throw new ApiException('لا يوجد اتصال بالإنترنت حالياً.', null);
    }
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

  async get(
    path: string,
    query?: Record<string, string | undefined | null>,
    opts?: GetOptions,
  ): Promise<JsonMap> {
    const url = this.buildUrl(path, query);
    const cacheable = shouldCachePath(path);
    const fetchLive = () => this.send((signal) => fetch(url, { method: 'GET', headers: this.headers(), signal }));

    if (!cacheable) {
      const fresh = await fetchLive();
      if (path.replace(/^\/+/, '').startsWith('me/')) {
        reportLiveSuccess();
      }
      return fresh;
    }

    const key = buildCacheKey(this.token, url);
    const epoch = getCacheEpoch();
    const cached = await readCache(key);

    if (isOfflineBrowser()) {
      if (cached) {
        reportCacheServed(cached.updatedAt, { offline: true, refreshing: false });
        return cached.data as JsonMap;
      }
      throw new ApiException('لا يوجد اتصال بالإنترنت ولا توجد بيانات محفوظة لهذه الصفحة.', null);
    }

    const forceRefresh = opts?.forceRefresh === true;
    const ttlMs = opts?.ttlMs ?? DEFAULT_CACHE_TTL_MS;

    // TRUE CACHE-FIRST: if cached data exists and caller did not explicitly force refresh,
    // return it instantaneously (0ms) and only refresh silently in the background when stale.
    if (cached && !forceRefresh) {
      const stale = isCacheStale(cached.updatedAt, Date.now(), ttlMs);
      if (!stale) {
        return cached.data as JsonMap;
      }
      reportCacheServed(cached.updatedAt, { offline: false, refreshing: true });
      fetchLive().then(
        (fresh) => {
          void writeCache(key, fresh, epoch);
          reportBgRefreshDone(true);
        },
        (err) => {
          const statusCode = (err as { statusCode?: number | null })?.statusCode;
          reportBgRefreshDone(!isNetworkOrServerStatusError(statusCode));
        },
      );
      return cached.data as JsonMap;
    }

    // Explicit forceRefresh or first-ever fetch (cache miss): try network, fall back to cache on error.
    try {
      const fresh = await fetchLive();
      void writeCache(key, fresh, epoch);
      reportLiveSuccess();
      return fresh;
    } catch (err) {
      const statusCode = (err as { statusCode?: number | null })?.statusCode;
      if (cached && isNetworkOrServerStatusError(statusCode)) {
        reportCacheServed(cached.updatedAt, { offline: true, refreshing: false });
        return cached.data as JsonMap;
      }
      throw err;
    }
  }

  async post(path: string, body: JsonMap = {}, retry = false): Promise<JsonMap> {
    const url = this.buildUrl(path);
    const res = await this.send(
      (signal) =>
        fetch(url, {
          method: 'POST',
          headers: this.headers(),
          body: JSON.stringify(body),
          signal,
        }),
      retry,
    );
    const prefixes = getInvalidationPrefixes(path);
    if (prefixes.length > 0) {
      void invalidateCacheByPrefixes(prefixes);
    }
    return res;
  }

  async downloadFile(
    path: string,
    query: Record<string, string | undefined | null> | undefined,
    fallbackFilename: string,
  ): Promise<string> {
    const url = this.buildUrl(path, query);
    const headers: Record<string, string> = {};
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), AdminApi.attemptTimeoutMs);
    let flagged = false;
    const slowTimer = window.setTimeout(() => {
      flagged = true;
      slowRequests++;
      setSlow(true);
    }, 5000);
    try {
      const res = await fetch(url, { method: 'GET', headers, signal: controller.signal });
      if (res.status === 401) {
        this.onUnauthorized?.();
        throw new ApiException('انتهت الجلسة، أعد الدخول.', 401);
      }
      if (!res.ok) {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json')) {
          try {
            const errBody = (await res.json()) as JsonMap;
            const msg = (errBody.error as string) || (errBody.msg as string);
            if (msg) throw new ApiException(msg, res.status);
          } catch (e) {
            if (e instanceof ApiException) throw e;
          }
        }
        throw new ApiException(`تعذّر تنزيل الملف (${res.status}).`, res.status);
      }
      const disp = res.headers.get('content-disposition') || '';
      let filename = fallbackFilename;
      const utfMatch = disp.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
      const plainMatch = disp.match(/filename\s*=\s*"?([^";]+)"?/i);
      if (utfMatch?.[1]) {
        try {
          filename = decodeURIComponent(utfMatch[1].trim());
        } catch {
          filename = utfMatch[1].trim();
        }
      } else if (plainMatch?.[1]) {
        filename = plainMatch[1].trim();
      }
      // Prevent any path characters in downloaded filename
      filename = filename.replace(/[/\\]/g, '_') || fallbackFilename;
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
      return filename;
    } catch (e) {
      if (e instanceof ApiException) throw e;
      if (e instanceof DOMException && e.name === 'AbortError') {
        throw new ApiException('انتهت مهلة تنزيل الملف — حاول مجدداً.');
      }
      throw new ApiException(describeNetworkError(e));
    } finally {
      window.clearTimeout(timeoutId);
      window.clearTimeout(slowTimer);
      if (flagged) {
        slowRequests = Math.max(0, slowRequests - 1);
        if (slowRequests === 0) setSlow(false);
      }
    }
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
  async circles(opts?: GetOptions): Promise<CircleSummary[]> {
    const body = await this.get('circles/', undefined, opts);
    return asList(body.circles).map(parseCircleSummary);
  }

  async circleDay(circleId: number, date: string, opts?: GetOptions): Promise<StudentsSheet> {
    const body = await this.get(`circles/${circleId}/day/`, { date }, opts);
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

  async circleStats(circleId: number, from: string, to: string, opts?: GetOptions): Promise<CircleStats> {
    const body = await this.get(`circles/${circleId}/stats/`, { from, to }, opts);
    return parseCircleStats(body);
  }

  async absentees(date: string, circleId?: number, opts?: GetOptions): Promise<AbsenteesDay> {
    const body = await this.get(
      'absentees/',
      {
        date,
        circle_id: circleId != null ? String(circleId) : undefined,
      },
      opts,
    );
    return parseAbsenteesDay(body);
  }

  // ── الطلاب ──
  async students(
    opts: { q?: string; circleId?: number | null; status?: string; limit?: number; offset?: number } = {},
    getOpts?: GetOptions,
  ): Promise<StudentsPage> {
    const body = await this.get(
      'students/',
      {
        q: opts.q?.trim() || undefined,
        circle_id: opts.circleId != null ? String(opts.circleId) : undefined,
        status: opts.status ?? 'active',
        limit: String(opts.limit ?? 50),
        offset: String(opts.offset ?? 0),
      },
      getOpts,
    );
    return parseStudentsPage(body);
  }

  async studentProfile(id: number, opts?: GetOptions): Promise<StudentProfile> {
    const body = await this.get(`students/${id}/`, undefined, opts);
    return parseStudentProfile(body);
  }

  async withdrawnStudents(opts?: GetOptions): Promise<{ id: number; name: string }[]> {
    const body = await this.get('students/withdrawn/', undefined, opts);
    const list = asList(body.students ?? body.items);
    return list.map((s) => ({
      id: Number(s.id ?? 0),
      name: typeof s.name === 'string' ? s.name : '',
    }));
  }

  async studentSabr(id: number): Promise<{ items: SabrItem[]; count: number; daysSinceLast: number | null }> {
    const body = await this.get(`students/${id}/sabr/`);
    const rawList = body.sabr ?? body.records ?? body.items ?? body.history;
    const items = asList(rawList).map(parseSabrItem);
    const count = typeof body.count === 'number' ? Math.trunc(body.count) : items.length;
    const daysSinceLast = typeof body.days_since_last === 'number' ? Math.trunc(body.days_since_last) : null;
    return { items, count, daysSinceLast };
  }

  async phoneRelations(): Promise<string[]> {
    try {
      const body = await this.get('phone-relations/');
      const rels = Array.isArray(body.relations) ? body.relations.map(String).filter(Boolean) : [];
      if (rels.length === 0) return [...PHONE_RELATIONS];
      const merged = [...rels];
      if (!merged.includes('الطالب نفسه')) merged.push('الطالب نفسه');
      return merged;
    } catch {
      return [...PHONE_RELATIONS];
    }
  }

  async studentPhones(studentId: number, opts?: GetOptions): Promise<PhoneEntry[]> {
    const body = await this.get(`students/${studentId}/phones/`, undefined, opts);
    return asList(body.phones).map(parsePhoneEntry);
  }

  async previewStudentPhone(
    studentId: number,
    payload: {
      action: 'add' | 'edit' | 'delete' | 'move';
      number?: string;
      label?: string;
      priority?: string;
      key?: string;
      direction?: 'up' | 'down';
    },
  ): Promise<PhonePreviewResult> {
    const body = await this.post(`students/${studentId}/phones/preview/`, payload);
    return parsePhonePreview(body);
  }

  async confirmStudentPhone(studentId: number, token: string): Promise<PhoneEntry[]> {
    const body = await this.post(`students/${studentId}/phones/confirm/`, { token });
    return asList(body.phones).map(parsePhoneEntry);
  }

  async studentDailyReport(studentId: number, date?: string, opts?: GetOptions): Promise<DailyReportData> {
    const body = await this.get(`students/${studentId}/daily-report/`, { date }, opts);
    return parseDailyReport(body);
  }

  // ── المساعد الإحصائي ──
  async assistantMeta(): Promise<JsonMap> {
    return this.get('assistant/meta/');
  }

  async assistantAsk(question: string): Promise<JsonMap> {
    return this.post('assistant/ask/', { question: question.trim() });
  }

  async assistantRun(spec: JsonMap): Promise<JsonMap> {
    return this.post('assistant/run/', { spec });
  }

  async saveAiSettings(payload: JsonMap): Promise<JsonMap> {
    return this.post('developer/ai/save/', payload);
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
    if (typeof p.naqarat === 'number' && Number.isFinite(p.naqarat)) {
      out.naqarat = Math.max(0, Math.min(999, Math.trunc(p.naqarat)));
    }
    if (typeof p.raddat === 'number' && Number.isFinite(p.raddat)) {
      out.raddat = Math.max(0, Math.min(999, Math.trunc(p.raddat)));
    }
    return out;
  }

  async addRecitation(p: AddRecitationParams): Promise<RecitationEntry> {
    const payload: JsonMap = {
      student_id: p.studentId,
      ...this.recitationBody(p),
    };
    if (p.kind === RecKind.review && p.partnerId != null) payload.partner_id = p.partnerId;
    const body = await this.post('recitations/add/', payload, !!p.clientUid);
    return parseRecitationEntry(body.recitation as JsonMap);
  }

  async updateRecitation(p: UpdateRecitationParams): Promise<RecitationEntry> {
    const payload: JsonMap = {
      id: p.id,
      ...this.recitationBody(p),
    };
    if (p.partnerTouched) {
      payload.partner_id = p.kind === RecKind.review && p.partnerId != null ? p.partnerId : '';
    }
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
  async teachers(opts?: GetOptions): Promise<TeacherRef[]> {
    const body = await this.get('teachers/', undefined, opts);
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

  async teachersDaily(date?: string, opts?: GetOptions): Promise<JsonMap> {
    return this.get('teachers/daily/', { date }, opts);
  }

  async saveTeacherDaily(payload: JsonMap): Promise<JsonMap> {
    return this.post('teachers/daily/save/', payload, true);
  }

  async teacherProfile(id: number, opts?: { from?: string; to?: string }): Promise<JsonMap> {
    return this.get(`teachers/${id}/profile/`, { from: opts?.from, to: opts?.to });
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
  async generalStats(
    opts: {
      from?: string;
      to?: string;
      scope?: string;
      who?: string;
      sort?: string;
      ageMin?: number | null;
      ageMax?: number | null;
    },
    getOpts?: GetOptions,
  ): Promise<GeneralStats> {
    const body = await this.get(
      'stats/',
      {
        from: opts.from,
        to: opts.to,
        scope: opts.scope ?? 'all',
        who: opts.who ?? 'both',
        sort: opts.sort ?? 'absence',
        age_min: opts.ageMin != null ? String(opts.ageMin) : undefined,
        age_max: opts.ageMax != null ? String(opts.ageMax) : undefined,
      },
      getOpts,
    );
    return parseGeneralStats(body);
  }

  // ── الدورات ──
  async courses(opts?: GetOptions): Promise<JsonMap[]> {
    const body = await this.get('courses/', undefined, opts);
    return asList(body.courses);
  }

  async courseDetail(id: number, date?: string): Promise<JsonMap> {
    return this.get(`courses/${id}/`, { date });
  }

  async saveCourseAttendance(id: number, payload: JsonMap): Promise<JsonMap> {
    return this.post(`courses/${id}/attendance/`, payload, true);
  }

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

  async updateCourse(id: number, payload: JsonMap): Promise<JsonMap> {
    return this.post(`courses/${id}/update/`, payload);
  }

  async deleteCourse(id: number): Promise<JsonMap> {
    return this.post(`courses/${id}/delete/`);
  }

  // ── حسابات الأساتذة (المطوّر) ──
  async teacherAccountOptions(): Promise<JsonMap> {
    return this.get('accounts/teachers/options/');
  }

  async createTeacherAccount(payload: JsonMap): Promise<JsonMap> {
    return this.post('accounts/teachers/create/', payload);
  }

  async linkTeacherAccount(payload: JsonMap): Promise<JsonMap> {
    return this.post('accounts/teachers/link/', payload);
  }

  async unlinkTeacherAccount(accountId: number): Promise<JsonMap> {
    return this.post(`accounts/teachers/${accountId}/unlink/`);
  }

  // ── حسابات المشاهدين ──
  async viewers(): Promise<JsonMap[]> {
    const body = await this.get('accounts/viewers/');
    return asList(body.viewers ?? body.accounts ?? body.users);
  }

  async createViewer(payload: JsonMap): Promise<JsonMap> {
    return this.post('accounts/viewers/create/', payload);
  }

  async deleteViewer(userId: number): Promise<JsonMap> {
    return this.post(`accounts/viewers/${userId}/delete/`);
  }

  // ── مجموعات واتساب ──
  async whatsappGroups(opts?: GetOptions): Promise<JsonMap> {
    return this.get('whatsapp/groups/', undefined, opts);
  }

  async saveWhatsappGeneral(inviteUrl: string): Promise<JsonMap> {
    const clean = inviteUrl.trim();
    return this.post('whatsapp/groups/general/', { general_invite: clean });
  }

  async checkWhatsappGroups(payload: JsonMap = {}): Promise<JsonMap> {
    return this.post('whatsapp/groups/check/', payload);
  }

  async whatsappGroupsStatus(query?: Record<string, string | undefined | null>): Promise<JsonMap> {
    return this.get('whatsapp/groups/status/', query);
  }

  async previewWhatsappAbsent(opts: {
    date: string;
    circleId?: number | null;
    message: string;
  }): Promise<WhatsappAbsentPreview> {
    const payload: JsonMap = {
      date: opts.date,
      message: opts.message,
    };
    if (opts.circleId != null) payload.circle_id = opts.circleId;
    const body = await this.post('whatsapp/absent/preview/', payload);
    return parseWhatsappAbsentPreview(body);
  }

  async confirmWhatsappAbsent(opts: {
    token: string;
    recipients: number[];
  }): Promise<WhatsappAbsentConfirmResult> {
    const body = await this.post('whatsapp/absent/confirm/', {
      token: opts.token,
      recipients: opts.recipients,
    });
    return parseWhatsappAbsentConfirmResult(body);
  }

  // ── التصدير ──
  async exportAttendanceCsv(opts: { date: string; circleId?: number | null }): Promise<string> {
    const suffix = opts.circleId != null ? `-circle-${opts.circleId}` : '';
    return this.downloadFile(
      'exports/attendance.csv',
      {
        date: opts.date,
        circle_id: opts.circleId != null ? String(opts.circleId) : undefined,
      },
      `attendance-${opts.date}${suffix}.csv`,
    );
  }

  async exportCourseAttendanceCsv(opts: { courseId: number; date?: string; from?: string; to?: string }): Promise<string> {
    return this.downloadFile(
      'exports/course-attendance.csv',
      {
        course_id: String(opts.courseId),
        date: opts.date,
        from: opts.from,
        to: opts.to,
      },
      `course-${opts.courseId}-attendance${opts.date ? `-${opts.date}` : ''}.csv`,
    );
  }

  async exportStatsPdf(opts: {
    from?: string;
    to?: string;
    scope?: string;
    who?: string;
    sort?: string;
    ageMin?: number | null;
    ageMax?: number | null;
  }): Promise<string> {
    return this.downloadFile(
      'exports/stats.pdf',
      {
        from: opts.from,
        to: opts.to,
        scope: opts.scope ?? 'all',
        who: opts.who ?? 'both',
        sort: opts.sort ?? 'absence',
        age_min: opts.ageMin != null ? String(opts.ageMin) : undefined,
        age_max: opts.ageMax != null ? String(opts.ageMax) : undefined,
      },
      `stats-${opts.from ?? 'report'}-${opts.to ?? ''}.pdf`.replace('--.', '.'),
    );
  }

  // ── ملاحظات الطلاب الداخلية ──
  async studentNotes(
    opts?: { studentId?: number | null; page?: number },
    getOpts?: GetOptions,
  ): Promise<StudentNotesPage> {
    const query: Record<string, string | undefined> = {};
    if (opts?.studentId != null) query.student_id = String(opts.studentId);
    if (opts?.page != null && opts.page > 0) query.page = String(opts.page);
    const body = await this.get('student-notes/', query, getOpts);
    return parseStudentNotesPage(body);
  }

  async addStudentNote(studentId: number, text: string): Promise<StudentNoteItem> {
    const body = await this.post('student-notes/add/', {
      student_id: studentId,
      text: text.trim(),
    });
    const noteObj = body.note && typeof body.note === 'object' ? (body.note as JsonMap) : body;
    return parseStudentNoteItem(noteObj);
  }

  async updateStudentNote(noteId: number, text: string): Promise<StudentNoteItem> {
    const body = await this.post(`student-notes/${noteId}/update/`, {
      text: text.trim(),
    });
    const noteObj = body.note && typeof body.note === 'object' ? (body.note as JsonMap) : body;
    return parseStudentNoteItem(noteObj);
  }

  async deleteStudentNote(noteId: number): Promise<void> {
    await this.post(`student-notes/${noteId}/delete/`);
  }
}
