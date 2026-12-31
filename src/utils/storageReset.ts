/**
 * Completely clears all client-side browser storage owned by this origin:
 * localStorage, sessionStorage, Cache Storage, IndexedDB databases, and cookies.
 */
export async function clearAllSiteLocalData(): Promise<void> {
  if (typeof window === 'undefined') return;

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
    if (idb && typeof idb.databases === 'function') {
      const dbs = await idb.databases();
      await Promise.all(
        dbs
          .map((db) => db.name)
          .filter((name): name is string => Boolean(name))
          .map(
            (name) =>
              new Promise<void>((resolve) => {
                try {
                  const req = idb.deleteDatabase(name);
                  req.onsuccess = () => resolve();
                  req.onerror = () => resolve();
                  req.onblocked = () => resolve();
                } catch {
                  resolve();
                }
              }),
          ),
      );
    }
  } catch {
    // Ignore browsers without indexedDB.databases()
  }
}
