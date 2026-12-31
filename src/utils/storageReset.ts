import { HISTORY_DB_NAME, resetHistoryPersistenceState } from './historyStorage';

/**
 * Completely clears all client-side browser storage owned by this origin:
 * localStorage, sessionStorage, Cache Storage, IndexedDB databases, and cookies.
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

  // Clear Cache Storage (Service Worker / offline caches)
  try {
    if ('caches' in window && typeof window.caches.keys === 'function') {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // Ignore cache API failures
  }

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
