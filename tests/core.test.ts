import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal localStorage/window shim for testing PendingQueue & AdminApi in Node
const store = new Map<string, string>();
const mockLocalStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
};
(globalThis as Record<string, unknown>).localStorage = mockLocalStorage;
(globalThis as Record<string, unknown>).window = {
  localStorage: mockLocalStorage,
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
};

import { kSurahs, kLastPage, pageStart, pageEnd, pageOf, surahPages, formatRange, surahPageOrdinal } from '../src/quran';
import { AttStatus, parseRecitationEntry, parseStudentsSheet } from '../src/models';
import { hasAppAccess, isManager, parseAppUser, parseStudentsPage } from '../src/core/appModels';
import { isoDate, parseIsoDate, addDays, prettyDate } from '../src/core/util';
import { PendingQueue } from '../src/core/pendingQueue';
import { AdminApi, ApiException } from '../src/core/api';

test('quran index has 114 surahs and valid page bounds', () => {
  assert.equal(kSurahs.length, 114);
  assert.equal(kLastPage, 604);
  assert.deepEqual(pageStart(1), [1, 1]);
  assert.deepEqual(pageEnd(604), [114, 6]);
  assert.equal(pageOf(1, 1), 1);
  assert.equal(pageOf(114, 6), 604);
  assert.deepEqual(surahPages(112), [604, 604]);
  assert.equal(surahPageOrdinal(67, 562), 1);
  assert.equal(surahPageOrdinal(67, 560), null);
  assert.equal(formatRange(1, 1, 1, 7), 'الفاتحة (كاملة)');
});

test('models and appModels parsers handle malformed null array entries safely', () => {
  const sheet = parseStudentsSheet({
    date: '2026-12-19',
    circle: { id: 1, name: 'حلقة', teacher_name: 'أستاذ', student_count: 1 },
    students: [null, { id: 10, name: 'أحمد', status: 'present', history: { cells: [null, { date: '2026-12-18', status: 'absent' }] } }],
  });
  assert.equal(sheet.students.length, 1);
  assert.equal(sheet.students[0].history.length, 1);
  assert.equal(sheet.students[0].history[0].status, AttStatus.absent);

  const page = parseStudentsPage({ total: 1, students: [null, 'bad', { id: 5, name: 'سالم' }] });
  assert.equal(page.students.length, 1);
  assert.equal(page.students[0].name, 'سالم');

  const rec = parseRecitationEntry({ id: 1, notes: '[uid:abc123] ملاحظة' });
  assert.equal(rec.notes, 'ملاحظة');

  const manager = parseAppUser({ id: 1, username: 'm', name: 'مدير', role: 'manager', role_label: 'مدير', capabilities: ['students.manage', 'circles.manage'] });
  const teacher = parseAppUser({ id: 2, username: 't', name: 'أستاذ', role: 'teacher', role_label: 'أستاذ', capabilities: ['attendance.write'] });
  assert.equal(isManager(manager), true);
  assert.equal(isManager(teacher), false);
});

test('date helpers round-trip cleanly without timezone shift', () => {
  const d = parseIsoDate('2026-12-19');
  assert.equal(isoDate(d), '2026-12-19');
  assert.equal(isoDate(addDays(d, 1)), '2026-12-20');
  assert.equal(isoDate(addDays(d, -1)), '2026-12-18');
  assert.match(prettyDate(d), /2026/);
});

test('PendingQueue preserves ops pushed while flush is in-flight and deduplicates concurrent flushes', async () => {
  store.clear();
  PendingQueue.push(1, '2026-12-19', 10, AttStatus.present);
  let calls = 0;

  const fakeApi = {
    async saveAttendance(circleId: number, date: string, records: { studentId: number; status: AttStatus }[]) {
      calls++;
      assert.equal(circleId, 1);
      assert.equal(date, '2026-12-19');
      assert.equal(records.length, 1);
      // Simulate a new offline op arriving while flush is awaiting the network
      PendingQueue.push(1, '2026-12-19', 11, AttStatus.absent);
      // Simulate student 10 being changed to late while previous present was in-flight
      PendingQueue.push(1, '2026-12-19', 10, AttStatus.late);
      await new Promise((r) => globalThis.setTimeout(r, 15));
    },
    async saveTeacherAttendance() {},
  } as unknown as AdminApi;

  await Promise.all([PendingQueue.flush(fakeApi), PendingQueue.flush(fakeApi)]);
  assert.equal(calls, 1, 'concurrent flush calls should share the same in-flight promise');
  assert.equal(PendingQueue.getCount(), 2, 'newly pushed and updated ops must be preserved');
});

test('PendingQueue keeps ops on offline/5xx error and drops on 4xx rejection', async () => {
  store.clear();
  PendingQueue.push(1, '2026-12-19', 10, AttStatus.present);

  const offlineApi = {
    async saveAttendance() {
      throw new ApiException('offline', null);
    },
    async saveTeacherAttendance() {},
  } as unknown as AdminApi;
  await PendingQueue.flush(offlineApi);
  assert.equal(PendingQueue.getCount(), 1);

  const rejectedApi = {
    async saveAttendance() {
      throw new ApiException('bad request', 400);
    },
    async saveTeacherAttendance() {},
  } as unknown as AdminApi;
  await PendingQueue.flush(rejectedApi);
  assert.equal(PendingQueue.getCount(), 0);
});

test('AdminApi rejects non-http(s) server URLs cleanly', async () => {
  const api = new AdminApi('javascript:alert(1)');
  await assert.rejects(() => api.ping(), (err: unknown) => err instanceof ApiException);
});

test('hasAppAccess grants access based on capabilities across all 5 roles and blocks empty capabilities', () => {
  const developer = parseAppUser({ id: 1, role: 'developer', capabilities: ['developer.tools', 'assistant.use'] });
  const admin = parseAppUser({ id: 2, role: 'admin', capabilities: ['circles.read', 'students.read', 'phones.manage'] });
  const teacher = parseAppUser({ id: 3, role: 'teacher', capabilities: ['circles.read', 'students.read'] });
  const teacherSabr = parseAppUser({ id: 4, role: 'teacher_sabr', capabilities: ['circles.read', 'sabr.add'] });
  const viewer = parseAppUser({ id: 5, role: 'viewer', capabilities: ['students.read', 'stats.read'] });
  const viewersAdmin = parseAppUser({ id: 6, role: 'admin', capabilities: ['viewers.manage'] });
  const dailyAttendance = parseAppUser({ id: 7, role: 'admin', capabilities: ['teachers.attendance'] });
  const empty = parseAppUser({ id: 8, role: 'viewer', capabilities: [] });

  assert.equal(hasAppAccess(developer), true);
  assert.equal(hasAppAccess(admin), true);
  assert.equal(hasAppAccess(teacher), true);
  assert.equal(hasAppAccess(teacherSabr), true);
  assert.equal(hasAppAccess(viewer), true);
  assert.equal(hasAppAccess(viewersAdmin), true);
  assert.equal(hasAppAccess(dailyAttendance), true);
  assert.equal(hasAppAccess(empty), false);
});

import {
  buildCacheKey,
  clearOfflineCache,
  formatCacheAgeAr,
  getInvalidationPrefixes,
  readCache,
  shouldCachePath,
  subscribeCacheStatus,
} from '../src/core/cache';

test('cache helpers filter endpoints, canonicalize scoped keys, and format Arabic ages', () => {
  assert.equal(shouldCachePath('circles/'), true);
  assert.equal(shouldCachePath('students/'), true);
  assert.equal(shouldCachePath('students/12/recitations/'), true);
  assert.equal(shouldCachePath('stats/'), true);
  assert.equal(shouldCachePath('absentees/'), true);
  assert.equal(shouldCachePath('courses/'), true);
  assert.equal(shouldCachePath('teachers/daily/'), true);
  assert.equal(shouldCachePath('whatsapp/groups/'), true);

  assert.equal(shouldCachePath('auth/login/'), false);
  assert.equal(shouldCachePath('me/'), false);
  assert.equal(shouldCachePath('ping/'), false);
  assert.equal(shouldCachePath('assistant/meta/'), false);
  assert.equal(shouldCachePath('whatsapp/groups/status/'), false);
  assert.equal(shouldCachePath('exports/stats.pdf'), false);

  const k1 = buildCacheKey('secret-token-1', 'https://example.com/api/app/v1/students/?b=2&a=1');
  const k2 = buildCacheKey('secret-token-1', 'https://example.com/api/app/v1/students/?a=1&b=2');
  const k3 = buildCacheKey('secret-token-2', 'https://example.com/api/app/v1/students/?a=1&b=2');
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
  assert.equal(k1.includes('secret-token-1'), false);

  assert.ok(getInvalidationPrefixes('circles/1/attendance/').includes('absentees/'));
  assert.ok(getInvalidationPrefixes('recitations/add/').includes('students/'));
  assert.ok(getInvalidationPrefixes('courses/3/update/').includes('courses/'));
  assert.ok(getInvalidationPrefixes('accounts/viewers/create/').includes('accounts/viewers/'));

  const now = 1_700_000_000_000;
  assert.equal(formatCacheAgeAr(now - 20_000, now), 'الآن');
  assert.equal(formatCacheAgeAr(now - 60_000, now), 'منذ دقيقة');
  assert.equal(formatCacheAgeAr(now - 5 * 60_000, now), 'منذ 5 دقائق');
  assert.equal(formatCacheAgeAr(now - 2 * 3_600_000, now), 'منذ ساعتين');
  assert.equal(formatCacheAgeAr(now - 3 * 86_400_000, now), 'منذ 3 أيام');
});

test('AdminApi serves cached GET data offline and invalidates after mutations', async () => {
  await clearOfflineCache();
  const origFetch = globalThis.fetch;
  const origNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let fetchCalls = 0;
  let mode: 'ok' | 'fail500' = 'ok';
  let lastStatus = { active: false, refreshing: false, offline: false, lastUpdatedAt: null as number | null };
  const unsub = subscribeCacheStatus((s) => { lastStatus = s; });

  const setOnline = (online: boolean) => {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { onLine: online },
    });
  };

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    fetchCalls++;
    const u = String(input);
    if (mode === 'fail500') {
      return new Response(JSON.stringify({ ok: false, error: 'down' }), { status: 500 });
    }
    if (u.includes('/circles/create/')) {
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true, circles: [{ id: 7, name: 'حلقة بدر', teacher_name: 'أستاذ', student_count: 12 }] }), { status: 200 });
  }) as typeof fetch;

  try {
    setOnline(true);
    const api = new AdminApi('https://cache-test.example', 'tok-abc');

    // 1. Online fetch stores result in cache
    const live = await api.circles();
    assert.equal(live.length, 1);
    assert.equal(live[0].name, 'حلقة بدر');
    assert.equal(lastStatus.active, false);

    // 2. Offline fetch returns cached data immediately without calling fetch
    const callsBeforeOffline = fetchCalls;
    setOnline(false);
    const offlineCircles = await api.circles();
    assert.equal(fetchCalls, callsBeforeOffline);
    assert.equal(offlineCircles[0].name, 'حلقة بدر');
    assert.equal(lastStatus.active, true);
    assert.equal(lastStatus.offline, true);

    // 3. Online fresh cache returns instantly without hitting fetch; forceRefresh falls back to cache on 5xx
    setOnline(true);
    const callsBeforeCachedHit = fetchCalls;
    const instantCached = await api.circles();
    assert.equal(fetchCalls, callsBeforeCachedHit, 'fresh cached GET must return immediately without network call');
    assert.equal(instantCached[0].name, 'حلقة بدر');

    mode = 'fail500';
    const fallbackCircles = await api.circles({ forceRefresh: true });
    assert.equal(fallbackCircles[0].name, 'حلقة بدر');
    assert.equal(lastStatus.active, true);

    // 4. Online mutation invalidates cached circles
    mode = 'ok';
    await api.createCircle({ name: 'حلقة جديدة', displayOrder: 2 });
    // Let fire-and-forget invalidation complete
    await new Promise((r) => globalThis.setTimeout(r, 10));
    const key = buildCacheKey('tok-abc', 'https://cache-test.example/api/app/v1/circles/');
    assert.equal(await readCache(key), null);

    // 5. clearOfflineCache resets status and removes entries
    await clearOfflineCache();
    assert.equal(lastStatus.active, false);
  } finally {
    unsub();
    globalThis.fetch = origFetch;
    if (origNav) Object.defineProperty(globalThis, 'navigator', origNav);
  }
});

import { THEME_PALETTES, getThemeBgColor, isValidPalette, isValidThemeMode } from '../src/core/theme';

test('theme helpers validate palettes and modes matching the base site', () => {
  assert.deepEqual(
    THEME_PALETTES.map((p) => p.id),
    ['brown', 'navy', 'green', 'purple'],
  );
  assert.equal(isValidPalette('navy'), true);
  assert.equal(isValidPalette('purple'), true);
  assert.equal(isValidPalette('neon'), false);
  assert.equal(isValidThemeMode('dark'), true);
  assert.equal(isValidThemeMode('light'), true);
  assert.equal(isValidThemeMode('auto'), false);

  assert.equal(getThemeBgColor('brown', 'light'), '#FAF7F2');
  assert.equal(getThemeBgColor('brown', 'dark'), '#1E1916');
  assert.equal(getThemeBgColor('navy', 'light'), '#F3EADB');
  assert.equal(getThemeBgColor('green', 'dark'), '#151E19');
  assert.equal(getThemeBgColor('purple', 'light'), '#F7F1F8');
});

import { computeDashboardMetrics, getFirstActionableCircle } from '../src/core/dashboard';

test('computeDashboardMetrics aggregates KPI counts and flags incomplete/empty circles accurately', () => {
  const circles = [
    { id: 1, name: 'أبي', teacherNames: ['أحمد'], teacherName: 'أحمد', studentCount: 2, description: '', displayOrder: 1, whatsappGroupInvite: '' },
    { id: 2, name: 'ابن ذكوان', teacherNames: ['عمر'], teacherName: 'عمر', studentCount: 2, description: '', displayOrder: 2, whatsappGroupInvite: '' },
    { id: 3, name: 'فارغة', teacherNames: [], teacherName: '', studentCount: 0, description: '', displayOrder: 3, whatsappGroupInvite: '' },
  ];
  const days = {
    1: {
      date: '2026-12-19',
      circle: { id: 1, name: 'أبي', teacherName: 'أحمد', studentCount: 2 },
      teacher: { id: 10, name: 'أحمد', status: AttStatus.present },
      students: [
        { id: 101, name: 'ط1', status: AttStatus.present, history: [], historyRate: null, lastPage: null },
        { id: 102, name: 'ط2', status: AttStatus.absent, history: [], historyRate: null, lastPage: null },
      ],
    },
    2: {
      date: '2026-12-19',
      circle: { id: 2, name: 'ابن ذكوان', teacherName: 'عمر', studentCount: 2 },
      teacher: { id: 11, name: 'عمر', status: null },
      students: [
        { id: 201, name: 'ط3', status: AttStatus.late, history: [], historyRate: null, lastPage: null },
        { id: 202, name: 'ط4', status: null, history: [], historyRate: null, lastPage: null },
      ],
    },
    3: {
      date: '2026-12-19',
      circle: { id: 3, name: 'فارغة', teacherName: '', studentCount: 0 },
      teacher: null,
      students: [],
    },
  };

  const m = computeDashboardMetrics(circles, days);
  assert.equal(m.totalStudents, 4);
  assert.equal(m.totalRecorded, 3);
  assert.equal(m.counts.present, 1);
  assert.equal(m.counts.absent, 1);
  assert.equal(m.counts.late, 1);
  assert.equal(m.counts.unrecorded, 1);
  assert.equal(m.eligibleCircles, 2);
  assert.equal(m.completedCount, 1);
  assert.equal(m.incompleteCircles.length, 1);
  assert.equal(m.incompleteCircles[0].circle.id, 2);
  assert.equal(m.incompleteCircles[0].teacherMissing, true);
  assert.equal(m.circleRows[2].state, 'empty');
  assert.equal(getFirstActionableCircle(m)?.id, 2);
});

import {
  DEFAULT_WHATSAPP_ABSENT_MESSAGE,
  parseWhatsappAbsentConfirmResult,
  parseWhatsappAbsentPreview,
  validateWhatsappTemplate,
} from '../src/core/appModels';

test('WhatsApp absentee template validator and parsers match backend schema', () => {
  assert.equal(validateWhatsappTemplate(DEFAULT_WHATSAPP_ABSENT_MESSAGE), null);
  assert.equal(validateWhatsappTemplate('مرحباً {student_name} - {circle_name} ({week_absences}/{month_absences})'), null);
  assert.notEqual(validateWhatsappTemplate(''), null);
  assert.notEqual(validateWhatsappTemplate('مرحباً {bad_key}'), null);
  assert.notEqual(validateWhatsappTemplate('مرحباً {student_name'), null);
  assert.notEqual(validateWhatsappTemplate('مرحباً student_name}'), null);

  const preview = parseWhatsappAbsentPreview({
    token: 'signed-tok',
    expires_in: 1800,
    date: '2026-12-19',
    circle: { id: 3, name: 'حلقة أبي' },
    message: 'نص الرسالة',
    people: [
      { id: 10, name: 'أحمد', circle: 'حلقة أبي', circle_id: 3, phones: ['+963900000001'], can_send: true },
      { id: 11, name: 'سالم', circle: 'حلقة أبي', circle_id: 3, phones: [], can_send: false },
    ],
  });
  assert.equal(preview.token, 'signed-tok');
  assert.equal(preview.circle?.name, 'حلقة أبي');
  assert.equal(preview.people.length, 2);
  assert.equal(preview.people[0].canSend, true);
  assert.deepEqual(preview.people[0].phones, ['+963900000001']);
  assert.equal(preview.people[1].canSend, false);

  const confirmed = parseWhatsappAbsentConfirmResult({ queued: 1, note: 'بدأ الإرسال في الخلفية.' });
  assert.equal(confirmed.queued, 1);
  assert.equal(confirmed.note, 'بدأ الإرسال في الخلفية.');
});

import { isCacheStale } from '../src/core/cache';
import { shouldRunAutoSync } from '../src/core/sync';

test('offline-first helpers: isCacheStale, shouldRunAutoSync, and PendingQueue.applyToSheet', () => {
  const now = 1_700_000_000_000;
  assert.equal(isCacheStale(now - 5_000, now, 60_000), false);
  assert.equal(isCacheStale(now - 60_000, now, 60_000), true);

  assert.equal(shouldRunAutoSync(null, now, 60_000), true);
  assert.equal(shouldRunAutoSync(now - 30_000, now, 60_000), false);
  assert.equal(shouldRunAutoSync(now - 90_000, now, 60_000), true);

  store.clear();
  PendingQueue.push(1, '2026-12-19', 10, AttStatus.absent);
  PendingQueue.push(1, '2026-12-19', null, AttStatus.present);
  const baseSheet = {
    teacher: { id: 9, name: 'أستاذ', status: null as AttStatus | null },
    students: [
      { id: 10, name: 'ط1', status: AttStatus.present as AttStatus | null },
      { id: 11, name: 'ط2', status: null as AttStatus | null },
    ],
  };
  const overlaid = PendingQueue.applyToSheet(baseSheet, 1, '2026-12-19');
  assert.equal(overlaid.teacher?.status, AttStatus.present);
  assert.equal(overlaid.students[0].status, AttStatus.absent);
  assert.equal(overlaid.students[1].status, null);
});

import {
  PHONE_RELATIONS,
  canExportFiles,
  isTeacherRole,
  parseDailyReport,
  parsePhonePreview,
  roleScopedLabels,
} from '../src/core/appModels';
import { formatDailyReportText } from '../src/core/dailyReport';

test('teacher scoping, export restrictions, phone relations, naqarat/raddat, and daily report helpers', () => {
  const admin = parseAppUser({ id: 1, role: 'admin', capabilities: ['circles.read', 'circles.manage'] });
  const teacher = parseAppUser({ id: 2, role: 'teacher', capabilities: ['circles.read', 'students.read'] });
  const teacherSabr = parseAppUser({ id: 3, role: 'teacher_sabr', capabilities: ['circles.read', 'sabr.add'] });

  assert.equal(isTeacherRole(admin), false);
  assert.equal(isTeacherRole(teacher), true);
  assert.equal(isTeacherRole(teacherSabr), true);

  assert.equal(canExportFiles(admin), true);
  assert.equal(canExportFiles(teacher), false);
  assert.equal(canExportFiles(teacherSabr), false);

  const tLabels = roleScopedLabels(teacher);
  assert.equal(tLabels.teachers, 'ملفي');
  assert.equal(tLabels.circles, 'حلقتي');
  assert.equal(tLabels.daily, 'اليومية');
  const aLabels = roleScopedLabels(admin);
  assert.equal(aLabels.teachers, 'الأساتذة');
  assert.equal(aLabels.circles, 'الحلقات');

  assert.deepEqual([...PHONE_RELATIONS], ['والد', 'والدة', 'أخ', 'أخت', 'جد', 'عم', 'خال', 'الطالب نفسه']);

  const rec = parseRecitationEntry({ id: 9, kind: 'review', naqarat: 3, raddat: 1, partner_id: 5, partner_name: 'علي' });
  assert.equal(rec.naqarat, 3);
  assert.equal(rec.raddat, 1);

  const prev = parsePhonePreview({
    token: 'tok-phone',
    description: 'إضافة رقم +963900000001 (والد)',
    expires_in: 1800,
    phones: [{ key: 'primary', label: 'والد', number: '+963900000001', display: '0900000001' }],
  });
  assert.equal(prev.token, 'tok-phone');
  assert.equal(prev.phones[0].label, 'والد');

  const dr = parseDailyReport({
    student: { id: 10, name: 'محمد', circle: 'حلقة أبي' },
    date: '2026-12-30',
    weekday: 'الأربعاء',
    attendance: { status: 'present', status_display: 'حاضر' },
    recitations: [
      { range: 'الملك (1)', kind: 'review', kind_display: 'مراجعة', grade_display: 'ممتاز', naqarat: 2, raddat: 1, partner_name: 'سالم', partner_role: 'reciter', notes: '' },
    ],
    sabr: [{ notes: 'جزء عم ممتاز' }],
    totals: { pages: 1, naqarat: 2, raddat: 1 },
  });
  assert.equal(dr.student.name, 'محمد');
  assert.equal(dr.totals.naqarat, 2);
  const txt = formatDailyReportText(dr);
  assert.match(txt, /محمد/);
  assert.match(txt, /حاضر/);
  assert.match(txt, /نقرات: 2/);
  assert.match(txt, /جزء عم ممتاز/);
});

import { describeMicrophoneError, pickSupportedAudioMimeType } from '../src/core/tinyAsr';

test('tinyAsr microphone error messages and MIME fallback', () => {
  const denied = new Error('denied');
  denied.name = 'NotAllowedError';
  assert.match(describeMicrophoneError(denied), /رفض صلاحية الميكروفون/);

  const missing = new Error('missing');
  missing.name = 'NotFoundError';
  assert.match(describeMicrophoneError(missing), /ميكروفون متاح/);

  const busy = new Error('busy');
  busy.name = 'NotReadableError';
  assert.match(describeMicrophoneError(busy), /تطبيق آخر/);

  assert.equal(pickSupportedAudioMimeType(), undefined);
});

import { hasNativeFileBridge, sanitizePngFilename, savePngReport, sharePngReport } from '../src/core/nativeFiles';

test('nativeFiles sanitizes filenames and delegates save/share to TahaFiles bridge', async () => {
  assert.equal(sanitizePngFilename('../my report?.png'), '__my_report_.png');
  assert.equal(sanitizePngFilename('daily-101'), 'daily-101.png');

  const g = globalThis as unknown as {
    window?: { TahaFiles?: { savePng?: (b: string, n: string) => string; sharePng?: (b: string, n: string, t: string) => string } };
  };
  const origWindow = g.window;
  const origFileReader = globalThis.FileReader;

  class MockFileReader {
    result: string | null = null;
    onloadend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readAsDataURL() {
      this.result = 'data:image/png;base64,iVBORw0KGgo=';
      this.onloadend?.();
    }
  }
  globalThis.FileReader = MockFileReader as unknown as typeof FileReader;

  let savedName = '';
  let sharedArgs: [string, string, string] | null = null;
  g.window = {
    TahaFiles: {
      savePng: (_b64, name) => {
        savedName = name;
        return JSON.stringify({ ok: true, location: `Pictures/MasjidTaha/${name}` });
      },
      sharePng: (b64, name, text) => {
        sharedArgs = [b64, name, text];
        return JSON.stringify({ ok: true });
      },
    },
  };

  try {
    assert.equal(hasNativeFileBridge(), true);
    const fakeBlob = new Blob(['png'], { type: 'image/png' });
    const saveRes = await savePngReport(fakeBlob, 'report-101-2026-12-30');
    assert.equal(saveRes.ok, true);
    assert.equal(saveRes.ok && saveRes.method, 'native');
    assert.equal(savedName, 'report-101-2026-12-30.png');

    const shareRes = await sharePngReport(fakeBlob, 'report-101.png', 'تقرير', 'ملخص التقرير');
    assert.equal(shareRes.ok, true);
    assert.equal(shareRes.ok && shareRes.method, 'native');
    assert.deepEqual(sharedArgs, ['iVBORw0KGgo=', 'report-101.png', 'ملخص التقرير']);

    g.window.TahaFiles!.savePng = () => JSON.stringify({ ok: false, error: 'تعذّر الحفظ' });
    const failRes = await savePngReport(fakeBlob, 'r.png');
    assert.equal(failRes.ok, false);
    assert.equal(!failRes.ok && failRes.message, 'تعذّر الحفظ');
  } finally {
    g.window = origWindow;
    globalThis.FileReader = origFileReader;
  }
});

import {
  aggregatePeriodReport,
  computeReportRange,
  formatDailyReportText as formatPeriodText,
} from '../src/core/dailyReport';
import { normalizeWaDigits, sharePngToParentWhatsapp } from '../src/core/nativeFiles';
import { computeStudentInvite, resolveGroupLinks } from '../src/core/waInvites';
import { RecGrade, RecKind, RecMode } from '../src/models';

test('period reports compute daily/weekly/monthly ranges and aggregate real records', () => {
  const daily = computeReportRange('2026-12-30', 'daily');
  assert.equal(daily.from, '2026-12-30');
  assert.equal(daily.to, '2026-12-30');

  const weekly = computeReportRange('2026-12-30', 'weekly');
  assert.equal(weekly.from, '2026-12-24');
  assert.equal(weekly.to, '2026-12-30');
  assert.match(weekly.headerTitle, /الأسبوعي/);

  const monthly = computeReportRange('2026-11-15', 'monthly');
  assert.equal(monthly.from, '2026-11-01');
  assert.equal(monthly.to, '2026-11-30');
  assert.match(monthly.badgeText, /تشرين الثاني 2026/);

  const report = aggregatePeriodReport({
    period: 'weekly',
    anchorDate: '2026-12-30',
    profile: {
      student: { id: 101, name: 'يوسف', notes: '', circleId: 1, circleName: 'حلقة نافع', age: 12, phones: [] },
      present: 0,
      late: 0,
      excused: 0,
      absent: 0,
      total: 0,
      rate30: null,
      rate90: null,
      recentAttendance: [
        { date: '2026-12-30', status: AttStatus.present },
        { date: '2026-12-28', status: AttStatus.late },
        { date: '2026-12-26', status: AttStatus.absent },
        { date: '2026-12-01', status: AttStatus.present }, // outside week
      ],
      recitationCount: 0,
      recitationCount30: 0,
      recitationPages: 0,
      lastPage: null,
      daysSinceLastRecitation: null,
      recentRecitations: [],
      hasSabr: true,
      sabrCount: 0,
      sabrDaysSinceLast: null,
      recentSabr: [],
      courses: [],
    },
    recitations: [
      {
        id: 1,
        studentId: 101,
        date: '2026-12-29',
        kind: RecKind.review,
        mode: RecMode.pages,
        fromPage: 10,
        toPage: 12,
        surah: null,
        surahName: '',
        rangeDisplay: 'ص 10–12',
        grade: RecGrade.excellent,
        notes: '',
        ayahCount: 0,
        fraction: null,
        partnerId: null,
        partnerName: '',
        partnerRole: '',
        naqarat: 2,
        raddat: 1,
      },
      {
        id: 2,
        studentId: 101,
        date: '2026-11-10', // outside week
        kind: RecKind.newMem,
        mode: RecMode.pages,
        fromPage: 1,
        toPage: 5,
        surah: null,
        surahName: '',
        rangeDisplay: 'ص 1–5',
        grade: RecGrade.good,
        notes: '',
        ayahCount: 0,
        fraction: null,
        partnerId: null,
        partnerName: '',
        partnerRole: '',
        naqarat: 9,
        raddat: 9,
      },
    ],
    sabr: [
      { id: 1, date: '2026-12-27', notes: 'الجزء 30 — ممتاز', daysAgo: 3 },
      { id: 2, date: '2026-12-01', notes: 'قديم', daysAgo: 29 },
    ],
  });

  assert.equal(report.attendanceCounts?.present, 1);
  assert.equal(report.attendanceCounts?.late, 1);
  assert.equal(report.attendanceCounts?.absent, 1);
  assert.equal(report.attendanceCounts?.total, 3);
  assert.equal(report.attendanceCounts?.rate, 67);
  assert.equal(report.recitations.length, 1);
  assert.equal(report.totals.pages, 3);
  assert.equal(report.totals.naqarat, 2);
  assert.equal(report.totals.raddat, 1);
  assert.equal(report.sabr.length, 1);

  const txt = formatPeriodText(report);
  assert.match(txt, /تقرير الإنجاز الأسبوعي/);
  assert.match(txt, /حاضر 1/);
  assert.match(txt, /الجزء 30 — ممتاز/);
});

test('sharePngToParentWhatsapp delegates to native TahaFiles.sharePngToPhone and normalizes phone digits', async () => {
  assert.equal(normalizeWaDigits('00963 991-112-233'), '963991112233');

  const g = globalThis as unknown as {
    window?: { TahaFiles?: { sharePngToPhone?: (b: string, n: string, p: string, t: string) => string } };
  };
  const origWindow = g.window;
  const origFileReader = globalThis.FileReader;
  class MockFileReader {
    result: string | null = null;
    onloadend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readAsDataURL() {
      this.result = 'data:image/png;base64,AAA=';
      this.onloadend?.();
    }
  }
  globalThis.FileReader = MockFileReader as unknown as typeof FileReader;
  let captured: [string, string, string, string] | null = null;
  g.window = {
    TahaFiles: {
      sharePngToPhone: (b, n, p, t) => {
        captured = [b, n, p, t];
        return JSON.stringify({ ok: true, mode: 'whatsapp' });
      },
    },
  };
  try {
    const res = await sharePngToParentWhatsapp(new Blob(['x'], { type: 'image/png' }), 'rep.png', '+963 991-112-233', 'مرحباً');
    assert.equal(res.ok, true);
    assert.equal(res.ok && res.method, 'native-whatsapp');
    assert.deepEqual(captured, ['AAA=', 'rep.png', '963991112233', 'مرحباً']);

    const bad = await sharePngToParentWhatsapp(new Blob(['x']), 'rep.png', '   ', 'مرحباً');
    assert.equal(bad.ok, false);
  } finally {
    g.window = origWindow;
    globalThis.FileReader = origFileReader;
  }
});

test('waInvites builds targeted invite links only for missing groups', () => {
  const links = resolveGroupLinks('https://chat.whatsapp.com/GENERAL', [
    { id: 1, name: 'حلقة نافع', url: 'https://chat.whatsapp.com/CIRCLE1' },
  ]);
  const student = {
    id: 101,
    name: 'أحمد',
    notes: '',
    circleId: 1,
    circleName: 'حلقة نافع',
    age: 11,
    phones: [{ key: 'primary', label: 'والد', number: '+963991112233', display: '0991112233' }],
  };

  const both = computeStudentInvite({
    row: { key: 101, name: 'أحمد', circle: 'حلقة نافع', circleId: 1, inCircle: 'missing', inGeneral: 'missing' },
    student,
    links,
  });
  assert.equal(both.buttonLabel, 'دعوة للمجموعتين');
  assert.ok(both.waHref?.includes('wa.me/963991112233'));
  assert.ok(decodeURIComponent(both.waHref!).includes('CIRCLE1'));
  assert.ok(decodeURIComponent(both.waHref!).includes('GENERAL'));

  const circleOnly = computeStudentInvite({
    row: { key: 101, name: 'أحمد', circle: 'حلقة نافع', circleId: 1, inCircle: 'missing', inGeneral: 'joined' },
    student,
    links,
  });
  assert.equal(circleOnly.buttonLabel, 'دعوة للحلقة');
  assert.ok(decodeURIComponent(circleOnly.waHref!).includes('CIRCLE1'));
  assert.ok(!decodeURIComponent(circleOnly.waHref!).includes('GENERAL'));

  const noPhone = computeStudentInvite({
    row: { key: 102, name: 'سالم', circle: 'حلقة نافع', circleId: 1, inCircle: 'missing', inGeneral: 'missing' },
    student: { ...student, id: 102, phones: [] },
    links,
  });
  assert.equal(noPhone.waHref, null);
  assert.equal(noPhone.reasonIfDisabled, 'بلا رقم هاتف');
});

import { prettyIso, prettyDateTime } from '../src/core/util';
import { buildStudentVcards, escapeVcfValue } from '../src/core/vcf';
import {
  STUDENT_NOTE_MAX_LENGTH,
  computeMovePriority,
  isUnsupportedPhoneActionError,
  parseStudentNoteItem,
  parseStudentNotesPage,
} from '../src/core/appModels';
import { extractJoinedPhoneInfo } from '../src/core/waInvites';

test('Levantine Arabic month names appear in prettyIso and monthly ranges', () => {
  assert.match(prettyIso('2026-01-15'), /كانون الثاني/);
  assert.match(prettyIso('2026-02-10'), /شباط/);
  assert.match(prettyIso('2026-12-30'), /كانون الأول/);
  assert.match(computeReportRange('2026-01-20', 'monthly').badgeText, /كانون الثاني 2026/);
});

test('buildStudentVcards produces valid vCard 3.0 entries with escaped values', () => {
  assert.equal(escapeVcfValue('أحمد; علي, محمد\nسطر'), 'أحمد\\; علي\\, محمد\\nسطر');
  const vcf = buildStudentVcards([
    {
      id: 1,
      name: 'أحمد العلي',
      notes: '',
      circleId: 2,
      circleName: 'حلقة نافع',
      age: 12,
      phones: [
        { key: 'primary', label: 'والد', number: '+963991112233', display: '0991112233' },
        { key: 'alt1', label: 'الطالب نفسه', number: '0994445566', display: '0994445566' },
      ],
    },
    {
      id: 2,
      name: 'بلا أرقام',
      notes: '',
      circleId: 2,
      circleName: 'حلقة نافع',
      age: 10,
      phones: [],
    },
  ]);
  assert.match(vcf, /BEGIN:VCARD/);
  assert.match(vcf, /VERSION:3\.0/);
  assert.match(vcf, /FN:أحمد العلي \(حلقة نافع\)/);
  assert.match(vcf, /TEL;TYPE=CELL,PREF:\+963991112233/);
  assert.match(vcf, /TEL;TYPE=CELL:0994445566/);
  assert.match(vcf, /X-ABLabel:والد/);
  assert.match(vcf, /X-ABLabel:الطالب نفسه/);
  assert.equal(vcf.includes('بلا أرقام'), false);
});

test('formatDailyReportText respects ReportSections checkboxes', () => {
  const sample = parseDailyReport({
    student: { id: 10, name: 'عمر', circle: 'حلقة أبي' },
    date: '2026-12-30',
    weekday: 'الأربعاء',
    attendance: { status: 'present', status_display: 'حاضر' },
    recitations: [
      { range: 'الملك (1)', kind: 'new', kind_display: 'حفظ', grade_display: 'ممتاز', naqarat: 1, raddat: 0, partner_name: '', partner_role: '', notes: '' },
    ],
    sabr: [{ notes: 'جزء عم' }],
    totals: { pages: 1, naqarat: 1, raddat: 0 },
  });

  const attOnly = formatPeriodText(sample, { attendance: true, recitations: false, sabr: false });
  assert.match(attOnly, /الحضور:/);
  assert.equal(attOnly.includes('التسميع والسرد'), false);
  assert.equal(attOnly.includes('المحفوظات والسبر'), false);

  const attAndRec = formatPeriodText(sample, { attendance: true, recitations: true, sabr: false });
  assert.match(attAndRec, /الحضور:/);
  assert.match(attAndRec, /التسميع والسرد/);
  assert.equal(attAndRec.includes('المحفوظات والسبر'), false);
});

test('student-notes parsers, Levantine timestamps, cache rules, and AdminApi endpoints', async () => {
  assert.equal(STUDENT_NOTE_MAX_LENGTH, 4000);
  const sampleNote = {
    id: 42,
    student: { id: 123, name: 'أحمد' },
    text: 'يحتاج متابعة الحفظ',
    created_at: '2026-11-24T08:00:00+00:00',
    updated_at: '2026-11-24T08:05:00+00:00',
    created_by: 'teacher1',
    edited_by: 'admin',
    can_edit: true,
  };
  const parsed = parseStudentNoteItem(sampleNote);
  assert.equal(parsed.id, 42);
  assert.equal(parsed.studentId, 123);
  assert.equal(parsed.studentName, 'أحمد');
  assert.equal(parsed.createdBy, 'teacher1');
  assert.equal(parsed.editedBy, 'admin');
  assert.equal(parsed.canEdit, true);

  const page = parseStudentNotesPage({
    ok: true,
    notes: [sampleNote],
    page: 1,
    pages: 2,
    total: 26,
  });
  assert.equal(page.notes.length, 1);
  assert.equal(page.page, 1);
  assert.equal(page.pages, 2);
  assert.equal(page.total, 26);

  assert.match(prettyDateTime('2026-11-24T08:00:00+00:00'), /تشرين الثاني/);
  assert.equal(shouldCachePath('student-notes/'), true);
  assert.ok(getInvalidationPrefixes('student-notes/add/').includes('student-notes/'));
  assert.ok(getInvalidationPrefixes('student-notes/42/update/').includes('student-notes/'));
  assert.ok(getInvalidationPrefixes('student-notes/42/delete/').includes('student-notes/'));

  const origFetch = globalThis.fetch;
  const origNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const calls: { url: string; method: string; auth: string | null; body: string | null }[] = [];
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const url = String(input);
    calls.push({
      url,
      method: init?.method ?? 'GET',
      auth: headers.get('Authorization'),
      body: typeof init?.body === 'string' ? init.body : null,
    });
    if (url.includes('/student-notes/add/')) {
      return new Response(JSON.stringify({ ok: true, note: sampleNote }), { status: 200 });
    }
    if (url.includes('/student-notes/42/update/')) {
      return new Response(
        JSON.stringify({ ok: true, note: { ...sampleNote, text: 'تحسن في الحفظ هذا الأسبوع', edited_by: 'admin' } }),
        { status: 200 },
      );
    }
    if (url.includes('/student-notes/42/delete/')) {
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true, notes: [sampleNote], page: 1, pages: 1, total: 1 }), { status: 200 });
  }) as typeof fetch;

  try {
    await clearOfflineCache();
    const api = new AdminApi('https://notes-test.example', 'tok-notes');
    const list = await api.studentNotes({ studentId: 123, page: 1 });
    assert.equal(list.notes.length, 1);
    assert.equal(calls[0].method, 'GET');
    assert.equal(calls[0].auth, 'Bearer tok-notes');
    assert.equal(calls[0].url, 'https://notes-test.example/api/app/v1/student-notes/?student_id=123&page=1');

    const added = await api.addStudentNote(123, '  يحتاج متابعة الحفظ  ');
    assert.equal(added.id, 42);
    assert.equal(calls[1].method, 'POST');
    assert.equal(calls[1].url, 'https://notes-test.example/api/app/v1/student-notes/add/');
    assert.deepEqual(JSON.parse(calls[1].body ?? '{}'), { student_id: 123, text: 'يحتاج متابعة الحفظ' });

    const updated = await api.updateStudentNote(42, 'تحسن في الحفظ هذا الأسبوع');
    assert.equal(updated.text, 'تحسن في الحفظ هذا الأسبوع');
    assert.equal(calls[2].url, 'https://notes-test.example/api/app/v1/student-notes/42/update/');
    assert.deepEqual(JSON.parse(calls[2].body ?? '{}'), { text: 'تحسن في الحفظ هذا الأسبوع' });

    await api.deleteStudentNote(42);
    assert.equal(calls[3].url, 'https://notes-test.example/api/app/v1/student-notes/42/delete/');
    assert.deepEqual(JSON.parse(calls[3].body ?? '{}'), {});
  } finally {
    globalThis.fetch = origFetch;
    if (origNav) Object.defineProperty(globalThis, 'navigator', origNav);
    await clearOfflineCache();
  }
});

test('extractJoinedPhoneInfo matches joined phone digits against student.phones', () => {
  const student = {
    id: 10,
    name: 'أحمد',
    notes: '',
    circleId: 1,
    circleName: 'حلقة نافع',
    age: 11,
    phones: [
      { key: 'primary', label: 'والد', number: '+963991112233', display: '0991112233' },
      { key: 'alt1', label: 'والدة', number: '+963994445566', display: '0994445566' },
    ],
  };

  const matched = extractJoinedPhoneInfo(
    { status: 'joined', phone: '963994445566' },
    {},
    'circle',
    student,
  );
  assert.equal(matched?.label, 'والدة');
  assert.equal(matched?.display, '0994445566');

  const explicit = extractJoinedPhoneInfo(
    { status: 'joined', phone: '+963988000111', label: 'الطالب نفسه' },
    {},
    'general',
    student,
  );
  assert.equal(explicit?.label, 'الطالب نفسه');
  assert.equal(explicit?.display, '+963988000111');

  const empty = extractJoinedPhoneInfo('joined', {}, 'circle', student);
  assert.equal(empty, null);
});

test('computeMovePriority and isUnsupportedPhoneActionError handle phone reordering accurately', () => {
  assert.equal(computeMovePriority(1, 'up', 2), '1');
  assert.equal(computeMovePriority(0, 'down', 2), '2');
  assert.equal(computeMovePriority(0, 'up', 2), '1');
  assert.equal(computeMovePriority(1, 'down', 2), '2');
  assert.equal(computeMovePriority(2, 'up', 3), '2');
  assert.equal(computeMovePriority(1, 'down', 3), '3');

  assert.equal(isUnsupportedPhoneActionError('إجراء غير مدعوم.'), true);
  assert.equal(isUnsupportedPhoneActionError('إجراء غير معروف'), true);
  assert.equal(isUnsupportedPhoneActionError('عملية غير صالحة'), true);
  assert.equal(isUnsupportedPhoneActionError('Invalid action'), true);
  assert.equal(isUnsupportedPhoneActionError('أولوية الرقم مطلوبة.'), false);
  assert.equal(isUnsupportedPhoneActionError('الأولوية غير صالحة.'), false);
  assert.equal(isUnsupportedPhoneActionError('رقم الهاتف غير صالح.'), false);
});




