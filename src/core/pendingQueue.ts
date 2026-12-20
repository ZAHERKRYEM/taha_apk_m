// طابور الحضور دون اتصال عبر localStorage (مطابق لـ lib/core/pending_queue.dart)

import { AttStatus, statusFromValue } from '../models';
import type { AdminApi } from './api';

const STORAGE_KEY = 'taha_pending_attendance';

interface PendingOp {
  c: number; // circleId
  d: string; // YYYY-MM-DD
  s: number | null; // studentId (null => teacher)
  v: string; // AttStatus value
}

type CountListener = (count: number) => void;
const listeners = new Set<CountListener>();

function readOps(): PendingOp[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PendingOp[]) : [];
  } catch {
    return [];
  }
}

function writeOps(ops: PendingOp[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ops));
  } catch {
    // ignore storage errors
  }
  listeners.forEach((fn) => fn(ops.length));
}

let flushingPromise: Promise<void> | null = null;

const opKey = (o: PendingOp) => `${o.c}|${o.d}|${o.s ?? 'T'}`;

export const PendingQueue = {
  getCount(): number {
    return readOps().length;
  },

  subscribe(fn: CountListener): () => void {
    listeners.add(fn);
    fn(readOps().length);
    return () => {
      listeners.delete(fn);
    };
  },

  push(circleId: number, date: string, studentId: number | null, status: AttStatus): void {
    const ops = readOps().filter((o) => !(o.c === circleId && o.d === date && o.s === studentId));
    ops.push({ c: circleId, d: date, s: studentId, v: status });
    writeOps(ops);
  },

  async flush(api: AdminApi): Promise<void> {
    if (flushingPromise) return flushingPromise;
    flushingPromise = (async () => {
      const snapshot = readOps();
      if (snapshot.length === 0) {
        listeners.forEach((fn) => fn(0));
        return;
      }
      const processed = new Map<string, string>();
      const failedKeys = new Set<string>();
      const groups = new Map<string, PendingOp[]>();
      for (const o of snapshot) {
        const k = `${o.c}|${o.d}`;
        const list = groups.get(k) ?? [];
        list.push(o);
        groups.set(k, list);
      }
      let offline = false;
      for (const list of groups.values()) {
        if (offline) {
          for (const o of list) failedKeys.add(opKey(o));
          continue;
        }
        const circle = list[0].c;
        const date = list[0].d;
        try {
          const students = list
            .filter((o) => o.s !== null)
            .map((o) => ({ studentId: o.s as number, status: statusFromValue(o.v)! }))
            .filter((x) => x.status != null);
          if (students.length > 0) await api.saveAttendance(circle, date, students);
          for (const o of list.filter((x) => x.s === null)) {
            const st = statusFromValue(o.v);
            if (st) await api.saveTeacherAttendance(circle, date, st);
          }
          for (const o of list) processed.set(opKey(o), o.v);
        } catch (e) {
          const statusCode = (e as { statusCode?: number | null })?.statusCode;
          if (statusCode == null || statusCode >= 500) {
            offline = true;
            for (const o of list) failedKeys.add(opKey(o));
          } else {
            // 4xx: rejected by server permanently, drop the exact version we sent
            for (const o of list) processed.set(opKey(o), o.v);
          }
        }
      }
      // Re-read storage so ops pushed/changed during the in-flight flush are preserved
      const latest = readOps();
      const remaining = latest.filter((o) => {
        const key = opKey(o);
        if (failedKeys.has(key)) return true;
        const sentVal = processed.get(key);
        return sentVal === undefined || sentVal !== o.v;
      });
      writeOps(remaining);
    })().finally(() => {
      flushingPromise = null;
    });
    return flushingPromise;
  },

  applyToSheet<T extends { teacher: { status: AttStatus | null } | null; students: { id: number; status: AttStatus | null }[] }>(
    sheet: T,
    circleId: number,
    date: string,
  ): T {
    const ops = readOps().filter((o) => o.c === circleId && o.d === date);
    if (ops.length === 0) return sheet;
    const studentMap = new Map<number, AttStatus>();
    let teacherStatus: AttStatus | null | undefined;
    for (const o of ops) {
      const st = statusFromValue(o.v);
      if (!st) continue;
      if (o.s === null) teacherStatus = st;
      else studentMap.set(o.s, st);
    }
    return {
      ...sheet,
      teacher:
        sheet.teacher && teacherStatus !== undefined
          ? { ...sheet.teacher, status: teacherStatus }
          : sheet.teacher,
      students:
        studentMap.size > 0
          ? sheet.students.map((s) => (studentMap.has(s.id) ? { ...s, status: studentMap.get(s.id)! } : s))
          : sheet.students,
    };
  },
};

