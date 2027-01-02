// طبقة التخزين المؤقت دون اتصال عبر IndexedDB مع بديل بالذاكرة للاختبارات أو المتصفحات المقيدة

export interface CacheEntry {
  key: string;
  data: unknown;
  updatedAt: number;
}

export interface CacheStatus {
  /** هل تُعرض حالياً بيانات محفوظة من الكاش؟ */
  active: boolean;
  /** هل توجد محاولة تحديث جارية بالخلفية؟ */
  refreshing: boolean;
  /** هل السبب عدم توفر الاتصال أم بطء الخادم؟ */
  offline: boolean;
  /** طابع زمني (مللي ثانية) لآخر نسخة محفوظة عُرضت */
  lastUpdatedAt: number | null;
}

type CacheStatusListener = (status: CacheStatus) => void;

const DB_NAME = 'taha_offline_cache';
const DB_VERSION = 1;
const STORE_NAME = 'entries';

const NON_CACHEABLE_PREFIXES = [
  'auth/',
  'me/',
  'ping/',
  'assistant/',
  'developer/',
  'whatsapp/groups/status/',
  'exports/',
];

const INVALIDATION_RULES: Array<{ match: (path: string) => boolean; prefixes: string[] }> = [
  {
    match: (p) => p.includes('/attendance/') && p.startsWith('circles/'),
    prefixes: ['circles/', 'absentees/', 'stats/', 'teachers/'],
  },
  {
    match: (p) => p.startsWith('circles/'),
    prefixes: ['circles/', 'absentees/', 'stats/'],
  },
  {
    match: (p) => p.startsWith('students/') || p.startsWith('recitations/'),
    prefixes: ['students/', 'circles/', 'absentees/', 'stats/'],
  },
  {
    match: (p) => p.startsWith('teachers/'),
    prefixes: ['teachers/', 'circles/', 'stats/'],
  },
  {
    match: (p) => p.startsWith('courses/'),
    prefixes: ['courses/', 'stats/'],
  },
  {
    match: (p) => p.startsWith('accounts/teachers/'),
    prefixes: ['accounts/teachers/', 'teachers/'],
  },
  {
    match: (p) => p.startsWith('accounts/viewers/'),
    prefixes: ['accounts/viewers/'],
  },
  {
    match: (p) => p.startsWith('whatsapp/groups/'),
    prefixes: ['whatsapp/groups/'],
  },
  {
    match: (p) => p.startsWith('student-notes/'),
    prefixes: ['student-notes/'],
  },
];

// ── Pure helpers (unit-testable) ──

export function shouldCachePath(path: string): boolean {
  const clean = path.replace(/^\/+/, '');
  return !NON_CACHEABLE_PREFIXES.some((prefix) => clean.startsWith(prefix));
}

export function getInvalidationPrefixes(path: string): string[] {
  const clean = path.replace(/^\/+/, '');
  for (const rule of INVALIDATION_RULES) {
    if (rule.match(clean)) return rule.prefixes;
  }
  return [];
}

/** تجزئة خفيفة وغير عكسية لعزل الكاش حسب الجلسة دون حفظ التوكن الخام */
export function hashScope(scope: string | null): string {
  const s = scope || 'anon';
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function buildCacheKey(scope: string | null, urlString: string): string {
  let canonical = urlString;
  try {
    const u = new URL(urlString);
    const params = Array.from(u.searchParams.entries()).sort(([a, av], [b, bv]) =>
      a === b ? av.localeCompare(bv) : a.localeCompare(b),
    );
    u.search = '';
    for (const [k, v] of params) u.searchParams.append(k, v);
    canonical = u.toString();
  } catch {
    // keep raw string
  }
  return `${hashScope(scope)}|${canonical}`;
}

export function isOfflineBrowser(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export const DEFAULT_CACHE_TTL_MS = 10 * 60 * 1000;

export function isCacheStale(updatedAt: number, now = Date.now(), maxAgeMs = DEFAULT_CACHE_TTL_MS): boolean {
  return now - updatedAt >= maxAgeMs;
}

export function isNetworkOrServerStatusError(statusCode: number | null | undefined): boolean {
  return statusCode == null || statusCode >= 500;
}

export function formatCacheAgeAr(updatedAt: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - updatedAt) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin === 1) return 'منذ دقيقة';
  if (diffMin === 2) return 'منذ دقيقتين';
  if (diffMin < 11) return `منذ ${diffMin} دقائق`;
  if (diffMin < 60) return `منذ ${diffMin} دقيقة`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr === 1) return 'منذ ساعة';
  if (diffHr === 2) return 'منذ ساعتين';
  if (diffHr < 11) return `منذ ${diffHr} ساعات`;
  if (diffHr < 24) return `منذ ${diffHr} ساعة`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'منذ يوم';
  if (diffDays === 2) return 'منذ يومين';
  if (diffDays < 11) return `منذ ${diffDays} أيام`;
  return `منذ ${diffDays} يوماً`;
}

// ── Storage backend (IndexedDB + in-memory fallback) ──

const memoryFallback = new Map<string, CacheEntry>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let cacheEpoch = 0;

function hasIndexedDb(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export function getCacheEpoch(): number {
  return cacheEpoch;
}

export async function readCache(key: string): Promise<CacheEntry | null> {
  const mem = memoryFallback.get(key);
  if (mem) return mem;
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const entry = req.result as CacheEntry | undefined;
        if (entry && typeof entry.updatedAt === 'number') {
          memoryFallback.set(key, entry);
          resolve(entry);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeCache(key: string, data: unknown, expectedEpoch?: number): Promise<void> {
  if (expectedEpoch !== undefined && expectedEpoch !== cacheEpoch) return;
  const entry: CacheEntry = { key, data, updatedAt: Date.now() };
  memoryFallback.set(key, entry);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function invalidateCacheByPrefixes(prefixes: string[]): Promise<void> {
  if (prefixes.length === 0) return;
  cacheEpoch++;
  const matches = (key: string) =>
    prefixes.some((p) => key.includes(`/api/app/v1/${p}`));

  for (const key of Array.from(memoryFallback.keys())) {
    if (matches(key)) memoryFallback.delete(key);
  }

  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const key = String(cursor.key);
        if (matches(key)) cursor.delete();
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearOfflineCache(): Promise<void> {
  cacheEpoch++;
  memoryFallback.clear();
  resetCacheStatus();
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

// ── Cache status notifications for UI banner ──

const statusListeners = new Set<CacheStatusListener>();
let status: CacheStatus = {
  active: false,
  refreshing: false,
  offline: false,
  lastUpdatedAt: null,
};
let activeBgRefreshes = 0;

function emitStatus(next: CacheStatus) {
  status = next;
  statusListeners.forEach((fn) => fn(status));
}

export function reportCacheServed(updatedAt: number, opts: { offline: boolean; refreshing: boolean }): void {
  if (opts.refreshing) activeBgRefreshes++;
  emitStatus({
    active: true,
    refreshing: activeBgRefreshes > 0 || opts.refreshing,
    offline: opts.offline,
    lastUpdatedAt: updatedAt,
  });
}

export function reportLiveSuccess(): void {
  activeBgRefreshes = 0;
  if (!status.active && !status.refreshing && !status.offline && status.lastUpdatedAt === null) return;
  emitStatus({
    active: false,
    refreshing: false,
    offline: false,
    lastUpdatedAt: null,
  });
}

export function reportBgRefreshDone(succeeded: boolean): void {
  activeBgRefreshes = Math.max(0, activeBgRefreshes - 1);
  if (succeeded) {
    reportLiveSuccess();
    return;
  }
  if (!status.active) return;
  emitStatus({
    ...status,
    refreshing: activeBgRefreshes > 0,
    offline: true,
  });
}

export function resetCacheStatus(): void {
  activeBgRefreshes = 0;
  emitStatus({
    active: false,
    refreshing: false,
    offline: false,
    lastUpdatedAt: null,
  });
}

export function subscribeCacheStatus(fn: CacheStatusListener): () => void {
  statusListeners.add(fn);
  fn(status);
  return () => {
    statusListeners.delete(fn);
  };
}
