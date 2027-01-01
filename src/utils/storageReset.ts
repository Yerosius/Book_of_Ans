import { HISTORY_DB_NAME, resetHistoryPersistenceState } from './historyStorage';

async function unregisterAllServiceWorkers(): Promise<number> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return 0;
  }
  try {
    const sw = navigator.serviceWorker;
    if (typeof sw.getRegistrations !== 'function') {
      return 0;
    }
    const registrations = await sw.getRegistrations();
    const results = await Promise.all(
      registrations.map(async (reg) => {
        try {
          return await reg.unregister();
        } catch {
          return false;
        }
      }),
    );
    return results.filter(Boolean).length;
  } catch {
    return 0;
  }
}

async function clearWindowCacheStorage(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return 0;
  }
  try {
    if (typeof window.caches.keys !== 'function') {
      return 0;
    }
    const keys = await window.caches.keys();
    const results = await Promise.all(
      keys.map(async (key) => {
        try {
          return await window.caches.delete(key);
        } catch {
          return false;
        }
      }),
    );
    return results.filter(Boolean).length;
  } catch {
    return 0;
  }
}

/**
 * Forces deletion of all Cache Storage buckets and unregisters any active
 * Service Workers for this origin while preserving IndexedDB/localStorage data.
 */
export async function clearSiteOfflineCaches(): Promise<{
  deletedCaches: number;
  unregisteredWorkers: number;
}> {
  if (typeof window === 'undefined') {
    return { deletedCaches: 0, unregisteredWorkers: 0 };
  }
  const [deletedCaches, unregisteredWorkers] = await Promise.all([
    clearWindowCacheStorage(),
    unregisterAllServiceWorkers(),
  ]);
  return { deletedCaches, unregisteredWorkers };
}

/**
 * Completely clears all client-side browser storage owned by this origin:
 * localStorage, sessionStorage, Cache Storage, Service Workers, IndexedDB databases, and cookies.
 */
export async function clearAllSiteLocalData(): Promise<void> {
  if (typeof window === 'undefined') return;

  // Release any open IndexedDB connection and cancel queued writes before deleting databases
  try {
    resetHistoryPersistenceState();
  } catch {
    // Ignore reset errors
  }

  try {
    window.localStorage.clear();
  } catch {
    // Ignore restricted storage environments
  }

  try {
    window.sessionStorage.clear();
  } catch {
    // Ignore restricted storage environments
  }

  // Expire accessible first-party cookies on current origin
  try {
    const rawCookies = document.cookie;
    if (rawCookies) {
      const names = rawCookies
        .split(';')
        .map((pair) => pair.split('=')[0]?.trim())
        .filter((name): name is string => Boolean(name));
      for (const name of names) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
      }
    }
  } catch {
    // Ignore cookie access errors
  }

  // Clear Cache Storage and Service Worker registrations
  await clearSiteOfflineCaches();

  // Remove any IndexedDB databases registered for this origin
  try {
    const idb = window.indexedDB as IDBFactory & {
      databases?: () => Promise<Array<{ name?: string }>>;
    };
    if (idb && typeof idb.deleteDatabase === 'function') {
      const dbNames = new Set<string>([HISTORY_DB_NAME]);
      if (typeof idb.databases === 'function') {
        try {
          const dbs = await idb.databases();
          for (const db of dbs) {
            if (db.name) dbNames.add(db.name);
          }
        } catch {
          // Proceed with known HISTORY_DB_NAME
        }
      }
      await Promise.all(
        Array.from(dbNames).map(
          (name) =>
            new Promise<void>((resolve) => {
              let settled = false;
              const finish = () => {
                if (!settled) {
                  settled = true;
                  resolve();
                }
              };
              const timer = window.setTimeout(finish, 800);
              try {
                const req = idb.deleteDatabase(name);
                req.onsuccess = () => {
                  window.clearTimeout(timer);
                  finish();
                };
                req.onerror = () => {
                  window.clearTimeout(timer);
                  finish();
                };
                req.onblocked = () => {
                  window.clearTimeout(timer);
                  finish();
                };
              } catch {
                window.clearTimeout(timer);
                finish();
              }
            }),
        ),
      );
    }
  } catch {
    // Ignore restricted IndexedDB environments
  }
}

export const CYCLE_COUNT_STORAGE_KEY = 'book_of_answers_cycle_v1';
export const CYCLE_START_STORAGE_KEY = 'book_of_answers_cycle_started_at_v1';

type CycleStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function loadCycleCount(storage?: CycleStorage | null): number {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return 1;
  try {
    const raw = target.getItem(CYCLE_COUNT_STORAGE_KEY);
    if (!raw) return 1;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
  } catch {
    return 1;
  }
}

export function saveCycleCount(
  cycle: number,
  storage?: CycleStorage | null,
): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return;
  const safe = Number.isFinite(cycle) && cycle >= 1 ? Math.floor(cycle) : 1;
  try {
    target.setItem(CYCLE_COUNT_STORAGE_KEY, String(safe));
  } catch {
    // Ignore restricted storage environments
  }
}

export function loadCycleStartedAt(storage?: CycleStorage | null): number | null {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return null;
  try {
    const raw = target.getItem(CYCLE_START_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCycleStartedAt(
  timestamp: number,
  storage?: CycleStorage | null,
): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return;
  const safe =
    Number.isFinite(timestamp) && timestamp > 0 ? Math.floor(timestamp) : Date.now();
  try {
    target.setItem(CYCLE_START_STORAGE_KEY, String(safe));
  } catch {
    // Ignore restricted storage environments
  }
}

const CYCLE_CN_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

export function formatCycleLabel(cycle: number): string {
  const n = Math.max(1, Math.floor(Number.isFinite(cycle) ? cycle : 1));
  if (n < 10) return `${CYCLE_CN_DIGITS[n]}周目`;
  if (n === 10) return '十周目';
  if (n < 20) return `十${CYCLE_CN_DIGITS[n - 10]}周目`;
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const ones = n % 10;
    return `${CYCLE_CN_DIGITS[tens]}十${ones ? CYCLE_CN_DIGITS[ones] : ''}周目`;
  }
  return `第 ${n} 周目`;
}

