import type { ReadingRecord } from '../types/oracle';
import { mergeReadingRecords } from './backup';
import {
  HISTORY_STORAGE_KEY,
  loadHistoryFromStorage,
  loadUsageCountFromStorage,
  MAX_HISTORY_RECORDS,
  saveHistoryToStorage,
  saveUsageCountToStorage,
  USAGE_COUNT_STORAGE_KEY,
} from './oracle';

export const HISTORY_DB_NAME = 'book_of_answers_db_v1';
export const HISTORY_DB_VERSION = 1;
export const RECORDS_STORE_NAME = 'records';
export const META_STORE_NAME = 'meta';
export const USAGE_META_KEY = 'usageCount';

export type HistoryStorageBackend = 'indexeddb' | 'localstorage';

export interface HistoryStorageSnapshot {
  records: ReadingRecord[];
  usageCount: number;
  backend: HistoryStorageBackend;
  migrated: boolean;
}

export interface HistoryBatchMutation {
  toPut: ReadingRecord[];
  toDeleteIds: string[];
  usageCount?: number;
}

export interface HistoryDbDriver {
  readAll(): Promise<{ records: unknown[]; usageCount: number | null }>;
  applyBatch(mutation: HistoryBatchMutation): Promise<void>;
  close(): void;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function isRecordShapeValid(item: unknown): item is ReadingRecord {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const candidate = item as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.answer === 'string' &&
    typeof candidate.page === 'number' &&
    Number.isFinite(candidate.page)
  );
}

export function sanitizeRecordList(
  items: unknown[],
  maxRecords: number = MAX_HISTORY_RECORDS,
): ReadingRecord[] {
  const normalized: ReadingRecord[] = [];
  for (const item of items) {
    if (!isRecordShapeValid(item)) continue;
    normalized.push({
      ...item,
      page: item.page > 0 ? Math.floor(item.page) : 174,
      createdAt:
        typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
          ? item.createdAt
          : Date.now(),
    });
  }
  return normalized
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, maxRecords);
}

export function recordsShallowEqual(a: ReadingRecord, b: ReadingRecord): boolean {
  return (
    a === b ||
    (a.id === b.id &&
      a.question === b.question &&
      a.isSilentQuestion === b.isSilentQuestion &&
      a.answerId === b.answerId &&
      a.page === b.page &&
      a.chapterId === b.chapterId &&
      a.answer === b.answer &&
      a.note === b.note &&
      a.noteUpdatedAt === b.noteUpdatedAt &&
      a.keyword === b.keyword &&
      a.omen === b.omen &&
      a.createdAt === b.createdAt &&
      a.isFavorite === b.isFavorite &&
      a.resolved === b.resolved &&
      a.resolvedAt === b.resolvedAt &&
      a.resolvedGroupId === b.resolvedGroupId &&
      a.plateIndex === b.plateIndex)
  );
}

export function computeRecordDiff(
  prevMap: ReadonlyMap<string, ReadingRecord>,
  nextRecords: readonly ReadingRecord[],
): {
  toPut: ReadingRecord[];
  toDeleteIds: string[];
  nextMap: Map<string, ReadingRecord>;
} {
  const toPut: ReadingRecord[] = [];
  const nextMap = new Map<string, ReadingRecord>();

  for (const rec of nextRecords) {
    nextMap.set(rec.id, rec);
    const prev = prevMap.get(rec.id);
    if (!prev || !recordsShallowEqual(prev, rec)) {
      toPut.push(rec);
    }
  }

  const toDeleteIds: string[] = [];
  for (const prevId of prevMap.keys()) {
    if (!nextMap.has(prevId)) {
      toDeleteIds.push(prevId);
    }
  }

  return { toPut, toDeleteIds, nextMap };
}

function createIndexedDbDriver(): HistoryDbDriver {
  let dbInstance: IDBDatabase | null = null;
  let openPromise: Promise<IDBDatabase> | null = null;

  const close = () => {
    openPromise = null;
    if (dbInstance) {
      try {
        dbInstance.close();
      } catch {
        // Ignore close errors
      }
      dbInstance = null;
    }
  };

  const openDb = (): Promise<IDBDatabase> => {
    if (dbInstance) return Promise.resolve(dbInstance);
    if (openPromise) return openPromise;

    openPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof window === 'undefined' || !window.indexedDB) {
        openPromise = null;
        reject(new Error('IndexedDB unavailable'));
        return;
      }

      let req: IDBOpenDBRequest;
      try {
        req = window.indexedDB.open(HISTORY_DB_NAME, HISTORY_DB_VERSION);
      } catch (err) {
        openPromise = null;
        reject(err);
        return;
      }

      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(RECORDS_STORE_NAME)) {
          db.createObjectStore(RECORDS_STORE_NAME, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(META_STORE_NAME)) {
          db.createObjectStore(META_STORE_NAME, { keyPath: 'key' });
        }
      };

      req.onsuccess = () => {
        const db = req.result;
        dbInstance = db;
        db.onversionchange = () => {
          close();
        };
        resolve(db);
      };

      req.onerror = () => {
        openPromise = null;
        reject(req.error ?? new Error('Failed to open IndexedDB'));
      };

      req.onblocked = () => {
        openPromise = null;
        reject(new Error('IndexedDB open blocked'));
      };
    });

    return openPromise;
  };

  const readAll = async (): Promise<{ records: unknown[]; usageCount: number | null }> => {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([RECORDS_STORE_NAME, META_STORE_NAME], 'readonly');
      const recordsReq = tx.objectStore(RECORDS_STORE_NAME).getAll();
      const metaReq = tx.objectStore(META_STORE_NAME).get(USAGE_META_KEY);

      let rawRecords: unknown[] = [];
      let rawUsage: number | null = null;

      recordsReq.onsuccess = () => {
        rawRecords = Array.isArray(recordsReq.result) ? recordsReq.result : [];
      };
      metaReq.onsuccess = () => {
        const entry = metaReq.result as { key?: string; value?: unknown } | undefined;
        if (
          entry &&
          typeof entry.value === 'number' &&
          Number.isFinite(entry.value) &&
          entry.value >= 0
        ) {
          rawUsage = Math.floor(entry.value);
        }
      };

      tx.oncomplete = () => resolve({ records: rawRecords, usageCount: rawUsage });
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB read failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB read aborted'));
    });
  };

  const applyBatch = async (mutation: HistoryBatchMutation): Promise<void> => {
    if (
      mutation.toPut.length === 0 &&
      mutation.toDeleteIds.length === 0 &&
      mutation.usageCount === undefined
    ) {
      return;
    }

    const db = await openDb();
    return new Promise((resolve, reject) => {
      const stores =
        mutation.usageCount !== undefined
          ? [RECORDS_STORE_NAME, META_STORE_NAME]
          : [RECORDS_STORE_NAME];
      const tx = db.transaction(stores, 'readwrite');
      const recordsStore = tx.objectStore(RECORDS_STORE_NAME);

      for (const rec of mutation.toPut) {
        recordsStore.put(rec);
      }
      for (const id of mutation.toDeleteIds) {
        recordsStore.delete(id);
      }
      if (mutation.usageCount !== undefined) {
        tx.objectStore(META_STORE_NAME).put({
          key: USAGE_META_KEY,
          value: Math.max(0, Math.floor(mutation.usageCount)),
        });
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
    });
  };

  return { readAll, applyBatch, close };
}

function getBrowserLocalStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createHistoryStorageManager(options?: {
  driver?: HistoryDbDriver;
  storage?: StorageLike | null;
  maxRecords?: number;
}) {
  const driver = options?.driver ?? createIndexedDbDriver();
  const resolveStorage = (): StorageLike | null =>
    options && 'storage' in options ? (options.storage ?? null) : getBrowserLocalStorage();
  const maxRecords = options?.maxRecords ?? MAX_HISTORY_RECORDS;

  let activeBackend: HistoryStorageBackend = 'indexeddb';
  let lastSyncedById = new Map<string, ReadingRecord>();
  let lastSyncedUsage: number | null = null;
  let resetEpoch = 0;
  let writeQueue: Promise<void> = Promise.resolve();

  const readLegacyState = (storage: StorageLike | null) => {
    if (!storage) {
      return {
        records: [] as ReadingRecord[],
        usageCount: 0,
        hasLegacyHistory: false,
        hasLegacyUsage: false,
      };
    }
    let hasLegacyHistory = false;
    let hasLegacyUsage = false;
    try {
      hasLegacyHistory = storage.getItem(HISTORY_STORAGE_KEY) !== null;
      hasLegacyUsage = storage.getItem(USAGE_COUNT_STORAGE_KEY) !== null;
    } catch {
      // Ignore storage inspection failure
    }
    const records = sanitizeRecordList(loadHistoryFromStorage(storage), maxRecords);
    const usageCount = loadUsageCountFromStorage(storage, records.length);
    return { records, usageCount, hasLegacyHistory, hasLegacyUsage };
  };

  const clearLegacyKeys = (storage: StorageLike | null) => {
    if (!storage) return;
    try {
      storage.removeItem(HISTORY_STORAGE_KEY);
      storage.removeItem(USAGE_COUNT_STORAGE_KEY);
    } catch {
      // Ignore storage cleanup failures
    }
  };

  const hydrate = async (): Promise<HistoryStorageSnapshot> => {
    const startEpoch = resetEpoch;
    const storage = resolveStorage();
    const legacy = readLegacyState(storage);

    try {
      const idbRaw = await driver.readAll();
      if (startEpoch !== resetEpoch) {
        return {
          records: [],
          usageCount: 0,
          backend: 'indexeddb',
          migrated: false,
        };
      }

      const idbRecords = sanitizeRecordList(idbRaw.records, maxRecords);
      const idbUsage = idbRaw.usageCount ?? 0;

      if (legacy.hasLegacyHistory || legacy.hasLegacyUsage) {
        const merged = mergeReadingRecords(idbRecords, legacy.records, maxRecords);
        const mergedUsage = Math.max(
          idbUsage,
          legacy.usageCount,
          merged.records.length,
        );

        const idbMap = new Map(idbRecords.map((item) => [item.id, item]));
        const diff = computeRecordDiff(idbMap, merged.records);
        const needsUsageWrite = idbRaw.usageCount !== mergedUsage;

        if (diff.toPut.length > 0 || diff.toDeleteIds.length > 0 || needsUsageWrite) {
          await driver.applyBatch({
            toPut: diff.toPut,
            toDeleteIds: diff.toDeleteIds,
            usageCount: needsUsageWrite ? mergedUsage : undefined,
          });
        }

        if (startEpoch !== resetEpoch) {
          return {
            records: [],
            usageCount: 0,
            backend: 'indexeddb',
            migrated: false,
          };
        }

        // Only clear legacy localStorage after IndexedDB commit succeeds
        clearLegacyKeys(storage);

        activeBackend = 'indexeddb';
        lastSyncedById = diff.nextMap;
        lastSyncedUsage = mergedUsage;

        return {
          records: merged.records,
          usageCount: mergedUsage,
          backend: 'indexeddb',
          migrated: true,
        };
      }

      const finalUsage = Math.max(idbUsage, idbRecords.length);
      activeBackend = 'indexeddb';
      lastSyncedById = new Map(idbRecords.map((item) => [item.id, item]));
      lastSyncedUsage = finalUsage;

      return {
        records: idbRecords,
        usageCount: finalUsage,
        backend: 'indexeddb',
        migrated: false,
      };
    } catch {
      activeBackend = 'localstorage';
      const fallbackUsage = Math.max(legacy.usageCount, legacy.records.length);
      lastSyncedById = new Map(legacy.records.map((item) => [item.id, item]));
      lastSyncedUsage = fallbackUsage;
      return {
        records: legacy.records,
        usageCount: fallbackUsage,
        backend: 'localstorage',
        migrated: false,
      };
    }
  };

  const syncRecords = (records: ReadingRecord[]): Promise<void> => {
    const targetEpoch = resetEpoch;
    const bounded = sanitizeRecordList(records, maxRecords);

    writeQueue = writeQueue.then(async () => {
      if (targetEpoch !== resetEpoch) return;
      const storage = resolveStorage();

      if (activeBackend === 'localstorage') {
        if (storage) saveHistoryToStorage(storage, bounded);
        lastSyncedById = new Map(bounded.map((item) => [item.id, item]));
        return;
      }

      const diff = computeRecordDiff(lastSyncedById, bounded);
      if (diff.toPut.length === 0 && diff.toDeleteIds.length === 0) {
        return;
      }

      try {
        await driver.applyBatch({
          toPut: diff.toPut,
          toDeleteIds: diff.toDeleteIds,
        });
        if (targetEpoch !== resetEpoch) return;
        lastSyncedById = diff.nextMap;
      } catch {
        // Fallback to localStorage if IndexedDB fails mid-session
        activeBackend = 'localstorage';
        if (storage) saveHistoryToStorage(storage, bounded);
        lastSyncedById = diff.nextMap;
      }
    });

    return writeQueue;
  };

  const syncUsageCount = (count: number): Promise<void> => {
    const targetEpoch = resetEpoch;
    const safeCount = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));

    writeQueue = writeQueue.then(async () => {
      if (targetEpoch !== resetEpoch) return;
      if (lastSyncedUsage === safeCount) return;
      const storage = resolveStorage();

      if (activeBackend === 'localstorage') {
        if (storage) saveUsageCountToStorage(storage, safeCount);
        lastSyncedUsage = safeCount;
        return;
      }

      try {
        await driver.applyBatch({
          toPut: [],
          toDeleteIds: [],
          usageCount: safeCount,
        });
        if (targetEpoch !== resetEpoch) return;
        lastSyncedUsage = safeCount;
      } catch {
        activeBackend = 'localstorage';
        if (storage) saveUsageCountToStorage(storage, safeCount);
        lastSyncedUsage = safeCount;
      }
    });

    return writeQueue;
  };

  const resetPersistenceState = (): void => {
    resetEpoch += 1;
    lastSyncedById = new Map();
    lastSyncedUsage = null;
    activeBackend = 'indexeddb';
    driver.close();
  };

  const closeDatabase = (): void => {
    driver.close();
  };

  return {
    hydrate,
    syncRecords,
    syncUsageCount,
    resetPersistenceState,
    closeDatabase,
    flushWriteQueue: () => writeQueue,
  };
}

const defaultManager = createHistoryStorageManager();

export const hydrateHistoryStore = defaultManager.hydrate;
export const syncHistoryRecords = defaultManager.syncRecords;
export const syncUsageCount = defaultManager.syncUsageCount;
export const resetHistoryPersistenceState = defaultManager.resetPersistenceState;
export const closeHistoryDatabase = defaultManager.closeDatabase;
