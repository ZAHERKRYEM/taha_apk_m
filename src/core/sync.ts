// منسّق المزامنة الدورية وتجهيز الكاش المحلي للعمل الكامل دون إنترنت

import type { AdminApi } from './api';
import { AppUser, userCan } from './appModels';
import { isOfflineBrowser, reportLiveSuccess } from './cache';
import { PendingQueue } from './pendingQueue';
import { addDays, isoDate, today } from './util';

export const SYNC_INTERVAL_MS = 15 * 60 * 1000; // كل 15 دقيقة
export const RESUME_SYNC_MIN_GAP_MS = 5 * 60 * 1000; // عند العودة للتطبيق بعد 5 دقائق
const K_LAST_SYNC = 'taha_last_sync_at';

export interface SyncStatus {
  syncing: boolean;
  lastSyncAt: number | null;
  lastError: string | null;
  offline: boolean;
}

type SyncStatusListener = (status: SyncStatus) => void;
type SyncCompleteListener = (lastSyncAt: number) => void;

const statusListeners = new Set<SyncStatusListener>();
const completeListeners = new Set<SyncCompleteListener>();

function readLastSyncAt(): number | null {
  try {
    const raw = window.localStorage.getItem(K_LAST_SYNC);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function writeLastSyncAt(ts: number | null): void {
  try {
    if (ts == null) window.localStorage.removeItem(K_LAST_SYNC);
    else window.localStorage.setItem(K_LAST_SYNC, String(ts));
  } catch {
    // ignore storage failures
  }
}

let state: SyncStatus = {
  syncing: false,
  lastSyncAt: typeof window !== 'undefined' ? readLastSyncAt() : null,
  lastError: null,
  offline: isOfflineBrowser(),
};

let inFlight: Promise<boolean> | null = null;

function emit(next: SyncStatus): void {
  state = next;
  statusListeners.forEach((fn) => fn(state));
}

export function getSyncStatus(): SyncStatus {
  return state;
}

export function subscribeSyncStatus(fn: SyncStatusListener): () => void {
  statusListeners.add(fn);
  fn(state);
  return () => {
    statusListeners.delete(fn);
  };
}

export function subscribeSyncCompleted(fn: SyncCompleteListener): () => void {
  completeListeners.add(fn);
  return () => {
    completeListeners.delete(fn);
  };
}

export function setSyncOfflineFlag(offline: boolean): void {
  if (state.offline === offline) return;
  emit({ ...state, offline });
}

export function resetSyncState(): void {
  writeLastSyncAt(null);
  emit({
    syncing: false,
    lastSyncAt: null,
    lastError: null,
    offline: isOfflineBrowser(),
  });
}

/** دالة نقية للتحقق من وجوب تشغيل المزامنة التلقائية */
export function shouldRunAutoSync(
  lastSyncAt: number | null,
  now = Date.now(),
  minGapMs = SYNC_INTERVAL_MS,
): boolean {
  if (lastSyncAt == null) return true;
  return now - lastSyncAt >= minGapMs;
}

async function runInBatches<T>(items: T[], size: number, fn: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += size) {
    const chunk = items.slice(i, i + size);
    await Promise.allSettled(chunk.map(fn));
  }
}

export async function runPeriodicSync(
  api: AdminApi,
  user: AppUser,
  opts?: { force?: boolean; onRefreshMe?: () => Promise<void> },
): Promise<boolean> {
  if (inFlight) return inFlight;

  if (isOfflineBrowser()) {
    emit({ ...state, syncing: false, offline: true });
    return false;
  }

  if (!opts?.force && !shouldRunAutoSync(state.lastSyncAt, Date.now(), RESUME_SYNC_MIN_GAP_MS)) {
    return false;
  }

  inFlight = (async () => {
    emit({ ...state, syncing: true, offline: false, lastError: null });
    const force = { forceRefresh: true };
    const todayDate = today();
    const todayIso = isoDate(todayDate);
    const fromIso = isoDate(addDays(todayDate, -29));
    let anySuccess = false;

    try {
      // 1. Upload queued offline attendance changes first
      await PendingQueue.flush(api);

      // 2. Refresh capabilities silently
      if (opts?.onRefreshMe) {
        await opts.onRefreshMe().catch(() => {});
      }

      const can = (cap: string) => userCan(user, cap);

      // 3. Prefetch core datasets for full offline availability
      if (can('circles.read')) {
        try {
          const circles = await api.circles(force);
          anySuccess = true;
          await runInBatches(circles, 3, async (c) => {
            await api.circleDay(c.id, todayIso, force);
          });
        } catch {
          // keep existing cached circles/sheets
        }
      }

      const sideTasks: Promise<unknown>[] = [];

      if (can('absentees.read')) {
        sideTasks.push(api.absentees(todayIso, undefined, force));
      }
      if (can('students.read')) {
        sideTasks.push(api.students({ status: 'active', limit: 200, offset: 0 }, force));
        sideTasks.push(api.withdrawnStudents(force));
      }
      if (can('stats.read')) {
        sideTasks.push(
          api.generalStats(
            { from: fromIso, to: todayIso, scope: 'all', who: 'both', sort: 'absence' },
            force,
          ),
        );
      }
      if (can('teachers.read')) {
        sideTasks.push(api.teachers(force));
      }
      if (can('teachers.attendance')) {
        sideTasks.push(api.teachersDaily(todayIso, force));
      }
      if (can('courses.read')) {
        sideTasks.push(api.courses(force));
      }
      if (can('phones.manage')) {
        sideTasks.push(api.whatsappGroups(force));
      }

      if (sideTasks.length > 0) {
        const results = await Promise.allSettled(sideTasks);
        if (results.some((r) => r.status === 'fulfilled')) anySuccess = true;
      }

      if (anySuccess) {
        const now = Date.now();
        writeLastSyncAt(now);
        reportLiveSuccess();
        emit({ syncing: false, lastSyncAt: now, lastError: null, offline: false });
        completeListeners.forEach((fn) => fn(now));
        return true;
      }

      emit({
        ...state,
        syncing: false,
        offline: isOfflineBrowser(),
        lastError: 'تعذّرت المزامنة حالياً — تستمر البيانات المحفوظة بالعمل.',
      });
      return false;
    } catch {
      emit({
        ...state,
        syncing: false,
        offline: isOfflineBrowser(),
        lastError: 'تعذّرت المزامنة حالياً — تستمر البيانات المحفوظة بالعمل.',
      });
      return false;
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}
