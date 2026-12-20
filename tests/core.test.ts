import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal localStorage/window shim for testing PendingQueue & AdminApi in Node
const store = new Map<string, string>();
(globalThis as Record<string, unknown>).window = {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  },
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

