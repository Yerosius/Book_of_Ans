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
export const HISTORY_DB_VERSION = 2;
export const RECORDS_STORE_NAME = 'records';
export const RECORDS_CREATED_AT_INDEX = 'by_createdAt';
export const META_STORE_NAME = 'meta';
export const USAGE_META_KEY = 'usageCount';

export const DEFAULT_INITIAL_LOAD_LIMIT = 150;
export const DEFAULT_LAZY_PAGE_SIZE = 150;

export type HistoryStorageBackend = 'indexeddb' | 'localstorage';

export interface HistoryStorageSnapshot {
  records: ReadingRecord[];
  usageCount: number;
  totalCount: number;
  hasMore: boolean;
  hasAnyFavorite: boolean;
  hasAnyResolved: boolean;
  backend: HistoryStorageBackend;
  migrated: boolean;
}

export interface HistoryLoadChunkResult {
  records: ReadingRecord[];
  totalCount: number;
  hasMore: boolean;
  hasAnyFavorite: boolean;
  hasAnyResolved: boolean;
}

export interface HistoryBatchMutation {
  toPut: ReadingRecord[];
  toDeleteIds: string[];
  usageCount?: number;
}

export interface HistoryReadPageParams {
  beforeCreatedAt?: number | null;
  excludeIds?: ReadonlySet<string>;
  limit: number;
}

export interface HistoryReadPageResult {
  records: unknown[];
  totalCount: number;
  usageCount: number | null;
  hasMore: boolean;
}

export interface HistoryArchiveFlags {
  hasAnyFavorite: boolean;
  hasAnyResolved: boolean;
}

export interface HistoryDbDriver {
  readAll(): Promise<{ records: unknown[]; usageCount: number | null }>;
  readPage?(params: HistoryReadPageParams): Promise<HistoryReadPageResult>;
  readArchiveFlags?(): Promise<HistoryArchiveFlags>;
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
  if (maxRecords <= 0) return [];
  const normalized: ReadingRecord[] = [];
  let alreadyDescending = true;
  let prevCreatedAt = Number.POSITIVE_INFINITY;
  for (const item of items) {
    if (!isRecordShapeValid(item)) continue;
    const createdAt =
      typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
        ? item.createdAt
        : Date.now();
    if (createdAt > prevCreatedAt) {
      alreadyDescending = false;
    }
    prevCreatedAt = createdAt;
    normalized.push({
      ...item,
      page: item.page > 0 ? Math.floor(item.page) : 174,
      createdAt,
    });
  }
  if (normalized.length > maxRecords) {
    if (!alreadyDescending) {
      normalized.sort((a, b) => b.createdAt - a.createdAt);
    }
    normalized.length = maxRecords;
    return normalized;
  }
  // V8's sort is already O(n) on sorted runs, but skipping it entirely avoids
  // the comparator loop when IndexedDB cursor pages / app state arrive sorted.
  if (!alreadyDescending && normalized.length > 1) {
    normalized.sort((a, b) => b.createdAt - a.createdAt);
  }
  return normalized;
}

/**
 * Linearly merges two lists already sorted by createdAt descending into one
 * descending list. When timestamps tie, entries from `primary` stay ahead of
 * `secondary`, matching a stable concat + sort.
 */
export function mergeDescendingRecordLists(
  primary: readonly ReadingRecord[],
  secondary: readonly ReadingRecord[],
): ReadingRecord[] {
  if (primary.length === 0) return [...secondary];
  if (secondary.length === 0) return [...primary];
  const merged = new Array<ReadingRecord>(primary.length + secondary.length);
  let i = 0;
  let j = 0;
  let k = 0;
  while (i < primary.length && j < secondary.length) {
    if (primary[i].createdAt >= secondary[j].createdAt) {
      merged[k++] = primary[i++];
    } else {
      merged[k++] = secondary[j++];
    }
  }
  while (i < primary.length) merged[k++] = primary[i++];
  while (j < secondary.length) merged[k++] = secondary[j++];
  return merged;
}

function isDescendingByCreatedAt(records: readonly ReadingRecord[]): boolean {
  for (let i = 1; i < records.length; i += 1) {
    if (records[i].createdAt > records[i - 1].createdAt) return false;
  }
  return true;
}

function combineDescendingLists(
  primary: readonly ReadingRecord[],
  secondary: readonly ReadingRecord[],
): ReadingRecord[] {
  if (primary.length === 0) return [...secondary];
  if (secondary.length === 0) return [...primary];
  if (isDescendingByCreatedAt(primary) && isDescendingByCreatedAt(secondary)) {
    return mergeDescendingRecordLists(primary, secondary);
  }
  return [...primary, ...secondary].sort((a, b) => b.createdAt - a.createdAt);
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
      a.original === b.original &&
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
        let recordsStore: IDBObjectStore;
        if (!db.objectStoreNames.contains(RECORDS_STORE_NAME)) {
          recordsStore = db.createObjectStore(RECORDS_STORE_NAME, { keyPath: 'id' });
        } else {
          recordsStore = req.transaction!.objectStore(RECORDS_STORE_NAME);
        }
        if (!recordsStore.indexNames.contains(RECORDS_CREATED_AT_INDEX)) {
          recordsStore.createIndex(RECORDS_CREATED_AT_INDEX, 'createdAt', {
            unique: false,
          });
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

  const readPage = async (
    params: HistoryReadPageParams,
  ): Promise<HistoryReadPageResult> => {
    const db = await openDb();
    const safeLimit = Math.max(1, Math.floor(params.limit));
    return new Promise((resolve, reject) => {
      const tx = db.transaction([RECORDS_STORE_NAME, META_STORE_NAME], 'readonly');
      const store = tx.objectStore(RECORDS_STORE_NAME);
      const countReq = store.count();
      const metaReq = tx.objectStore(META_STORE_NAME).get(USAGE_META_KEY);

      let totalCount = 0;
      let rawUsage: number | null = null;
      const collected: unknown[] = [];
      let hasMore = false;

      countReq.onsuccess = () => {
        totalCount = typeof countReq.result === 'number' ? countReq.result : 0;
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

      const source: IDBObjectStore | IDBIndex = store.indexNames.contains(
        RECORDS_CREATED_AT_INDEX,
      )
        ? store.index(RECORDS_CREATED_AT_INDEX)
        : store;
      const range =
        typeof params.beforeCreatedAt === 'number' &&
        Number.isFinite(params.beforeCreatedAt) &&
        source !== store
          ? IDBKeyRange.upperBound(params.beforeCreatedAt, false)
          : null;

      const cursorReq = source.openCursor(range, 'prev');
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        const val = cursor.value as { id?: unknown } | undefined;
        const id = typeof val?.id === 'string' ? val.id : null;
        if (!id || !params.excludeIds?.has(id)) {
          if (collected.length < safeLimit) {
            collected.push(cursor.value);
          } else {
            hasMore = true;
            return; // Stop scanning once one extra unseen record confirms more pages exist
          }
        }
        cursor.continue();
      };

      tx.oncomplete = () =>
        resolve({
          records: collected,
          totalCount,
          usageCount: rawUsage,
          hasMore,
        });
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB page read failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB page read aborted'));
    });
  };

  const readArchiveFlags = async (): Promise<HistoryArchiveFlags> => {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([RECORDS_STORE_NAME], 'readonly');
      const store = tx.objectStore(RECORDS_STORE_NAME);
      let hasAnyFavorite = false;
      let hasAnyResolved = false;

      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        const val = cursor.value as { isFavorite?: unknown; resolved?: unknown } | undefined;
        if (val?.isFavorite === true) hasAnyFavorite = true;
        if (val?.resolved === true) hasAnyResolved = true;
        if (hasAnyFavorite && hasAnyResolved) {
          return; // Short-circuit early once both flags are confirmed
        }
        cursor.continue();
      };

      tx.oncomplete = () => resolve({ hasAnyFavorite, hasAnyResolved });
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB flag scan failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB flag scan aborted'));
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

  return { readAll, readPage, readArchiveFlags, applyBatch, close };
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
  let loadedCursorCreatedAt: number | null = null;
  let totalStoredCount = 0;
  let allRecordsLoaded = true;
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

  const updateCursorFromRecords = (records: readonly ReadingRecord[]) => {
    let minCreatedAt = loadedCursorCreatedAt;
    for (const rec of records) {
      if (minCreatedAt === null || rec.createdAt < minCreatedAt) {
        minCreatedAt = rec.createdAt;
      }
    }
    loadedCursorCreatedAt = minCreatedAt;
  };

  const hydrate = async (
    initialLimit: number = DEFAULT_INITIAL_LOAD_LIMIT,
  ): Promise<HistoryStorageSnapshot> => {
    const startEpoch = resetEpoch;
    const safeLimit = Math.max(1, Math.floor(initialLimit));
    const storage = resolveStorage();
    const legacy = readLegacyState(storage);

    try {
      if (legacy.hasLegacyHistory || legacy.hasLegacyUsage) {
        const idbRaw = await driver.readAll();
        if (startEpoch !== resetEpoch) {
          return {
            records: [],
            usageCount: 0,
            totalCount: 0,
            hasMore: false,
            hasAnyFavorite: false,
            hasAnyResolved: false,
            backend: 'indexeddb',
            migrated: false,
          };
        }

        const idbRecords = sanitizeRecordList(idbRaw.records, maxRecords);
        const idbUsage = idbRaw.usageCount ?? 0;
        const merged = mergeReadingRecords(idbRecords, legacy.records, maxRecords);
        const mergedUsage = Math.max(idbUsage, legacy.usageCount, merged.records.length);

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
            totalCount: 0,
            hasMore: false,
            hasAnyFavorite: false,
            hasAnyResolved: false,
            backend: 'indexeddb',
            migrated: false,
          };
        }

        clearLegacyKeys(storage);

        const initialSlice = merged.records.slice(0, safeLimit);
        const hasMore = merged.records.length > safeLimit;
        activeBackend = 'indexeddb';
        lastSyncedById = new Map(initialSlice.map((item) => [item.id, item]));
        lastSyncedUsage = mergedUsage;
        totalStoredCount = merged.records.length;
        allRecordsLoaded = !hasMore;
        loadedCursorCreatedAt = null;
        updateCursorFromRecords(initialSlice);

        return {
          records: initialSlice,
          usageCount: mergedUsage,
          totalCount: merged.records.length,
          hasMore,
          hasAnyFavorite: merged.records.some((r) => r.isFavorite),
          hasAnyResolved: merged.records.some((r) => Boolean(r.resolved)),
          backend: 'indexeddb',
          migrated: true,
        };
      }

      if (typeof driver.readPage === 'function') {
        const page = await driver.readPage({ limit: safeLimit });
        if (startEpoch !== resetEpoch) {
          return {
            records: [],
            usageCount: 0,
            totalCount: 0,
            hasMore: false,
            hasAnyFavorite: false,
            hasAnyResolved: false,
            backend: 'indexeddb',
            migrated: false,
          };
        }

        const initialSlice = sanitizeRecordList(page.records, maxRecords);
        const totalCount = Math.max(page.totalCount, initialSlice.length);
        const hasMore = page.hasMore || initialSlice.length < totalCount;
        const finalUsage = Math.max(page.usageCount ?? 0, totalCount);

        let hasAnyFavorite = initialSlice.some((r) => r.isFavorite);
        let hasAnyResolved = initialSlice.some((r) => Boolean(r.resolved));
        if (hasMore && (!hasAnyFavorite || !hasAnyResolved) && typeof driver.readArchiveFlags === 'function') {
          try {
            const flags = await driver.readArchiveFlags();
            if (startEpoch === resetEpoch) {
              hasAnyFavorite = hasAnyFavorite || flags.hasAnyFavorite;
              hasAnyResolved = hasAnyResolved || flags.hasAnyResolved;
            }
          } catch {
            // Keep slice flags fallback
          }
        }

        activeBackend = 'indexeddb';
        lastSyncedById = new Map(initialSlice.map((item) => [item.id, item]));
        lastSyncedUsage = finalUsage;
        totalStoredCount = totalCount;
        allRecordsLoaded = !hasMore;
        loadedCursorCreatedAt = null;
        updateCursorFromRecords(initialSlice);

        return {
          records: initialSlice,
          usageCount: finalUsage,
          totalCount,
          hasMore,
          hasAnyFavorite,
          hasAnyResolved,
          backend: 'indexeddb',
          migrated: false,
        };
      }

      const idbRaw = await driver.readAll();
      if (startEpoch !== resetEpoch) {
        return {
          records: [],
          usageCount: 0,
          totalCount: 0,
          hasMore: false,
          hasAnyFavorite: false,
          hasAnyResolved: false,
          backend: 'indexeddb',
          migrated: false,
        };
      }

      const allRecords = sanitizeRecordList(idbRaw.records, maxRecords);
      const initialSlice = allRecords.slice(0, safeLimit);
      const hasMore = allRecords.length > safeLimit;
      const finalUsage = Math.max(idbRaw.usageCount ?? 0, allRecords.length);

      activeBackend = 'indexeddb';
      lastSyncedById = new Map(initialSlice.map((item) => [item.id, item]));
      lastSyncedUsage = finalUsage;
      totalStoredCount = allRecords.length;
      allRecordsLoaded = !hasMore;
      loadedCursorCreatedAt = null;
      updateCursorFromRecords(initialSlice);

      return {
        records: initialSlice,
        usageCount: finalUsage,
        totalCount: allRecords.length,
        hasMore,
        hasAnyFavorite: allRecords.some((r) => r.isFavorite),
        hasAnyResolved: allRecords.some((r) => Boolean(r.resolved)),
        backend: 'indexeddb',
        migrated: false,
      };
    } catch {
      activeBackend = 'localstorage';
      const fallbackUsage = Math.max(legacy.usageCount, legacy.records.length);
      lastSyncedById = new Map(legacy.records.map((item) => [item.id, item]));
      lastSyncedUsage = fallbackUsage;
      totalStoredCount = legacy.records.length;
      allRecordsLoaded = true;
      loadedCursorCreatedAt = null;
      updateCursorFromRecords(legacy.records);
      return {
        records: legacy.records,
        usageCount: fallbackUsage,
        totalCount: legacy.records.length,
        hasMore: false,
        hasAnyFavorite: legacy.records.some((r) => r.isFavorite),
        hasAnyResolved: legacy.records.some((r) => Boolean(r.resolved)),
        backend: 'localstorage',
        migrated: false,
      };
    }
  };

  const loadMore = async (
    currentInMemoryRecords: readonly ReadingRecord[],
    limit: number = DEFAULT_LAZY_PAGE_SIZE,
  ): Promise<HistoryLoadChunkResult> => {
    const startEpoch = resetEpoch;
    const safeLimit = Math.max(1, Math.floor(limit));
    await writeQueue;
    if (startEpoch !== resetEpoch) {
      return {
        records: [...currentInMemoryRecords],
        totalCount: currentInMemoryRecords.length,
        hasMore: false,
        hasAnyFavorite: currentInMemoryRecords.some((r) => r.isFavorite),
        hasAnyResolved: currentInMemoryRecords.some((r) => Boolean(r.resolved)),
      };
    }

    if (allRecordsLoaded || activeBackend === 'localstorage') {
      return {
        records: [...currentInMemoryRecords],
        totalCount: Math.max(totalStoredCount, currentInMemoryRecords.length),
        hasMore: false,
        hasAnyFavorite: currentInMemoryRecords.some((r) => r.isFavorite),
        hasAnyResolved: currentInMemoryRecords.some((r) => Boolean(r.resolved)),
      };
    }

    const excludeIds = new Set<string>(lastSyncedById.keys());
    for (const rec of currentInMemoryRecords) {
      excludeIds.add(rec.id);
    }

    try {
      let nextChunk: ReadingRecord[] = [];
      let totalCount = totalStoredCount;
      let hasMore = false;

      if (typeof driver.readPage === 'function') {
        const page = await driver.readPage({
          beforeCreatedAt: loadedCursorCreatedAt,
          excludeIds,
          limit: safeLimit,
        });
        if (startEpoch !== resetEpoch) {
          return {
            records: [...currentInMemoryRecords],
            totalCount: currentInMemoryRecords.length,
            hasMore: false,
            hasAnyFavorite: currentInMemoryRecords.some((r) => r.isFavorite),
            hasAnyResolved: currentInMemoryRecords.some((r) => Boolean(r.resolved)),
          };
        }
        nextChunk = sanitizeRecordList(page.records, maxRecords).filter(
          (rec) => !excludeIds.has(rec.id),
        );
        totalCount = Math.max(page.totalCount, currentInMemoryRecords.length + nextChunk.length);
        hasMore = page.hasMore;
      } else {
        const raw = await driver.readAll();
        if (startEpoch !== resetEpoch) {
          return {
            records: [...currentInMemoryRecords],
            totalCount: currentInMemoryRecords.length,
            hasMore: false,
            hasAnyFavorite: currentInMemoryRecords.some((r) => r.isFavorite),
            hasAnyResolved: currentInMemoryRecords.some((r) => Boolean(r.resolved)),
          };
        }
        const unseen = sanitizeRecordList(raw.records, maxRecords).filter(
          (rec) => !excludeIds.has(rec.id),
        );
        nextChunk = unseen.slice(0, safeLimit);
        hasMore = unseen.length > safeLimit;
        totalCount = Math.max(
          currentInMemoryRecords.length + unseen.length,
          currentInMemoryRecords.length + nextChunk.length,
        );
      }

      for (const rec of nextChunk) {
        lastSyncedById.set(rec.id, rec);
      }
      updateCursorFromRecords(nextChunk);
      totalStoredCount = totalCount;
      allRecordsLoaded = !hasMore;

      const combined = combineDescendingLists(currentInMemoryRecords, nextChunk);
      return {
        records: combined,
        totalCount,
        hasMore,
        hasAnyFavorite: combined.some((r) => r.isFavorite),
        hasAnyResolved: combined.some((r) => Boolean(r.resolved)),
      };
    } catch {
      return {
        records: [...currentInMemoryRecords],
        totalCount: Math.max(totalStoredCount, currentInMemoryRecords.length),
        hasMore: false,
        hasAnyFavorite: currentInMemoryRecords.some((r) => r.isFavorite),
        hasAnyResolved: currentInMemoryRecords.some((r) => Boolean(r.resolved)),
      };
    }
  };

  const loadAll = async (
    currentInMemoryRecords: readonly ReadingRecord[],
  ): Promise<HistoryLoadChunkResult> => {
    const startEpoch = resetEpoch;
    await writeQueue;
    if (startEpoch !== resetEpoch) {
      return {
        records: [...currentInMemoryRecords],
        totalCount: currentInMemoryRecords.length,
        hasMore: false,
        hasAnyFavorite: currentInMemoryRecords.some((r) => r.isFavorite),
        hasAnyResolved: currentInMemoryRecords.some((r) => Boolean(r.resolved)),
      };
    }

    if (allRecordsLoaded || activeBackend === 'localstorage') {
      return {
        records: [...currentInMemoryRecords],
        totalCount: currentInMemoryRecords.length,
        hasMore: false,
        hasAnyFavorite: currentInMemoryRecords.some((r) => r.isFavorite),
        hasAnyResolved: currentInMemoryRecords.some((r) => Boolean(r.resolved)),
      };
    }

    try {
      const raw = await driver.readAll();
      if (startEpoch !== resetEpoch) {
        return {
          records: [...currentInMemoryRecords],
          totalCount: currentInMemoryRecords.length,
          hasMore: false,
          hasAnyFavorite: currentInMemoryRecords.some((r) => r.isFavorite),
          hasAnyResolved: currentInMemoryRecords.some((r) => Boolean(r.resolved)),
        };
      }

      const inMemoryById = new Map(currentInMemoryRecords.map((r) => [r.id, r]));
      const allFromIdb = sanitizeRecordList(raw.records, maxRecords);
      const unseenFromIdb: ReadingRecord[] = [];

      for (const rec of allFromIdb) {
        if (!inMemoryById.has(rec.id)) {
          unseenFromIdb.push(rec);
          lastSyncedById.set(rec.id, rec);
        }
      }

      const mergedList = combineDescendingLists(currentInMemoryRecords, unseenFromIdb);
      updateCursorFromRecords(mergedList);
      totalStoredCount = mergedList.length;
      allRecordsLoaded = true;

      return {
        records: mergedList,
        totalCount: mergedList.length,
        hasMore: false,
        hasAnyFavorite: mergedList.some((r) => r.isFavorite),
        hasAnyResolved: mergedList.some((r) => Boolean(r.resolved)),
      };
    } catch {
      allRecordsLoaded = true;
      return {
        records: [...currentInMemoryRecords],
        totalCount: currentInMemoryRecords.length,
        hasMore: false,
        hasAnyFavorite: currentInMemoryRecords.some((r) => r.isFavorite),
        hasAnyResolved: currentInMemoryRecords.some((r) => Boolean(r.resolved)),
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
        totalStoredCount = bounded.length;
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
        const addedCount = diff.toPut.filter((r) => !lastSyncedById.has(r.id)).length;
        totalStoredCount = Math.max(
          bounded.length,
          totalStoredCount + addedCount - diff.toDeleteIds.length,
        );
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
    loadedCursorCreatedAt = null;
    totalStoredCount = 0;
    allRecordsLoaded = true;
    activeBackend = 'indexeddb';
    driver.close();
  };

  const closeDatabase = (): void => {
    driver.close();
  };

  return {
    hydrate,
    loadMore,
    loadAll,
    syncRecords,
    syncUsageCount,
    resetPersistenceState,
    closeDatabase,
    flushWriteQueue: () => writeQueue,
  };
}

const defaultManager = createHistoryStorageManager();

export const hydrateHistoryStore = defaultManager.hydrate;
export const loadMoreHistoryRecords = defaultManager.loadMore;
export const loadAllHistoryRecords = defaultManager.loadAll;
export const syncHistoryRecords = defaultManager.syncRecords;
export const syncUsageCount = defaultManager.syncUsageCount;
export const resetHistoryPersistenceState = defaultManager.resetPersistenceState;
export const closeHistoryDatabase = defaultManager.closeDatabase;
