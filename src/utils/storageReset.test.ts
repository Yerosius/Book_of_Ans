import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearAllSiteLocalData,
  clearSiteOfflineCaches,
  formatCycleLabel,
  loadCycleCount,
  loadCycleStartedAt,
  saveCycleCount,
  saveCycleStartedAt,
} from './storageReset';

function withMockBrowserGlobals(
  setup: {
    caches?: Map<string, boolean>;
    workers?: Array<{ unregistered: boolean }>;
    deletedDbs?: string[];
  },
  fn: () => Promise<void>,
): Promise<void> {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevNavigator = (globalThis as { navigator?: unknown }).navigator;
  const prevDocument = (globalThis as { document?: unknown }).document;

  const localStore = new Map<string, string>([['book_pref', '1']]);
  const sessionStore = new Map<string, string>([['session_pref', '1']]);
  const cacheMap = setup.caches ?? new Map<string, boolean>();
  const workers = setup.workers ?? [];
  const deletedDbs = setup.deletedDbs ?? [];

  (globalThis as { window?: unknown }).window = {
    localStorage: {
      clear: () => localStore.clear(),
      getItem: (k: string) => localStore.get(k) ?? null,
    },
    sessionStorage: {
      clear: () => sessionStore.clear(),
      getItem: (k: string) => sessionStore.get(k) ?? null,
    },
    caches: {
      keys: async () => Array.from(cacheMap.keys()),
      delete: async (key: string) => cacheMap.delete(key),
    },
    indexedDB: {
      databases: async () => [{ name: 'book-of-answers-db' }],
      deleteDatabase: (name: string) => {
        deletedDbs.push(name);
        const req: {
          onsuccess: (() => void) | null;
          onerror: (() => void) | null;
          onblocked: (() => void) | null;
        } = { onsuccess: null, onerror: null, onblocked: null };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    },
    setTimeout,
    clearTimeout,
    _localStore: localStore,
    _sessionStore: sessionStore,
  };

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      serviceWorker: {
        getRegistrations: async () =>
          workers.map((w) => ({
            unregister: async () => {
              w.unregistered = true;
              return true;
            },
          })),
      },
    },
  });

  (globalThis as { document?: unknown }).document = {
    cookie: '',
  };

  return fn().finally(() => {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
    if (prevNavigator === undefined) {
      delete (globalThis as { navigator?: unknown }).navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: prevNavigator,
      });
    }
    if (prevDocument === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      (globalThis as { document?: unknown }).document = prevDocument;
    }
  });
}

test('clearSiteOfflineCaches purges caches & unregisters service workers without deleting IndexedDB or localStorage', async () => {
  const caches = new Map<string, boolean>([
    ['workbox-precache-v2', true],
    ['book-fonts-cache', true],
  ]);
  const workers = [{ unregistered: false }, { unregistered: false }];
  const deletedDbs: string[] = [];

  await withMockBrowserGlobals({ caches, workers, deletedDbs }, async () => {
    const result = await clearSiteOfflineCaches();
    assert.equal(result.deletedCaches, 2);
    assert.equal(result.unregisteredWorkers, 2);
    assert.equal(caches.size, 0);
    assert.ok(workers.every((w) => w.unregistered));
    assert.deepEqual(deletedDbs, []);
    const win = globalThis.window as unknown as {
      _localStore: Map<string, string>;
      _sessionStore: Map<string, string>;
    };
    assert.equal(win._localStore.get('book_pref'), '1');
    assert.equal(win._sessionStore.get('session_pref'), '1');
  });
});

test('clearAllSiteLocalData wipes localStorage, sessionStorage, caches, service workers, and IndexedDB', async () => {
  const caches = new Map<string, boolean>([['workbox-precache-v2', true]]);
  const workers = [{ unregistered: false }];
  const deletedDbs: string[] = [];

  await withMockBrowserGlobals({ caches, workers, deletedDbs }, async () => {
    await clearAllSiteLocalData();
    assert.equal(caches.size, 0);
    assert.ok(workers.every((w) => w.unregistered));
    assert.ok(deletedDbs.includes('book-of-answers-db'));
    const win = globalThis.window as unknown as {
      _localStore: Map<string, string>;
      _sessionStore: Map<string, string>;
    };
    assert.equal(win._localStore.size, 0);
    assert.equal(win._sessionStore.size, 0);
  });
});

test('cycle count load/save and formatCycleLabel handle playthrough labels', () => {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
  assert.equal(loadCycleCount(storage), 1);
  saveCycleCount(2, storage);
  assert.equal(loadCycleCount(storage), 2);
  saveCycleCount(-5, storage);
  assert.equal(loadCycleCount(storage), 1);

  assert.equal(formatCycleLabel(1), '一周目');
  assert.equal(formatCycleLabel(2), '二周目');
  assert.equal(formatCycleLabel(10), '十周目');
  assert.equal(formatCycleLabel(12), '十二周目');
  assert.equal(formatCycleLabel(23), '二十三周目');
  assert.equal(formatCycleLabel(105), '第 105 周目');

  assert.equal(loadCycleStartedAt(storage), null);
  const ts = 1767225600000;
  saveCycleStartedAt(ts, storage);
  assert.equal(loadCycleStartedAt(storage), ts);
});
