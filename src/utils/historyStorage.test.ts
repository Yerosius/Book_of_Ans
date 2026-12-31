import assert from 'node:assert/strict';
import test from 'node:test';
import { ORACLE_ANSWERS } from '../data/answers';
import type { ReadingRecord } from '../types/oracle';
import {
  createHistoryStorageManager,
  computeRecordDiff,
  type HistoryBatchMutation,
  type HistoryDbDriver,
  type StorageLike,
} from './historyStorage';
import {
  createReadingRecord,
  HISTORY_STORAGE_KEY,
  USAGE_COUNT_STORAGE_KEY,
} from './oracle';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  dump: () => Record<string, string>;
} {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
    dump: () => Object.fromEntries(store.entries()),
  };
}

function createMockDbDriver(options?: {
  initialRecords?: ReadingRecord[];
  initialUsage?: number | null;
  failOnRead?: boolean;
  failOnWrite?: boolean;
}): HistoryDbDriver & {
  batches: HistoryBatchMutation[];
  getStoredRecords: () => ReadingRecord[];
  getStoredUsage: () => number | null;
  closeCount: () => number;
} {
  const recordsById = new Map<string, ReadingRecord>(
    (options?.initialRecords ?? []).map((r) => [r.id, r]),
  );
  let usageCount: number | null = options?.initialUsage ?? null;
  let closes = 0;
  const batches: HistoryBatchMutation[] = [];

  return {
    async readAll() {
      if (options?.failOnRead) {
        throw new Error('IDB read error');
      }
      return {
        records: Array.from(recordsById.values()),
        usageCount,
      };
    },
    async applyBatch(mutation) {
      if (options?.failOnWrite) {
        throw new Error('IDB write error');
      }
      batches.push(mutation);
      for (const rec of mutation.toPut) {
        recordsById.set(rec.id, rec);
      }
      for (const id of mutation.toDeleteIds) {
        recordsById.delete(id);
      }
      if (mutation.usageCount !== undefined) {
        usageCount = mutation.usageCount;
      }
    },
    close() {
      closes += 1;
    },
    batches,
    getStoredRecords: () => Array.from(recordsById.values()),
    getStoredUsage: () => usageCount,
    closeCount: () => closes,
  };
}

test('computeRecordDiff identifies only modified/added records and deleted ids', () => {
  const r1 = createReadingRecord(ORACLE_ANSWERS[0], '问题一', false, 1000);
  const r2 = createReadingRecord(ORACLE_ANSWERS[1], '问题二', false, 2000);
  const r3 = createReadingRecord(ORACLE_ANSWERS[2], '问题三', false, 3000);

  const prev = new Map([r1, r2, r3].map((r) => [r.id, r]));
  const r2Edited: ReadingRecord = { ...r2, note: '新增批注', noteUpdatedAt: 4000 };
  const r4 = createReadingRecord(ORACLE_ANSWERS[3], '问题四', false, 5000);

  const diff = computeRecordDiff(prev, [r4, r2Edited, r1]);
  assert.deepEqual(
    diff.toPut.map((r) => r.id).sort(),
    [r2.id, r4.id].sort(),
  );
  assert.deepEqual(diff.toDeleteIds, [r3.id]);
});

test('hydrate migrates legacy localStorage records + usageCount to IndexedDB and cleans legacy keys post-commit', async () => {
  const legacyRec1 = createReadingRecord(ORACLE_ANSWERS[0], '旧问题', false, 1000);
  const legacyRec2: ReadingRecord = {
    ...createReadingRecord(ORACLE_ANSWERS[1], '新批注问题', false, 2000),
    note: '新本地批注',
    noteUpdatedAt: 3000,
    isFavorite: true,
  };
  const olderIdbCopy: ReadingRecord = {
    ...legacyRec2,
    note: '较早批注',
    noteUpdatedAt: 2200,
    isFavorite: false,
  };

  const storage = createMemoryStorage({
    [HISTORY_STORAGE_KEY]: JSON.stringify([legacyRec2, legacyRec1]),
    [USAGE_COUNT_STORAGE_KEY]: '18',
    book_of_answers_theme_v1: 'dark',
  });
  const driver = createMockDbDriver({
    initialRecords: [olderIdbCopy],
    initialUsage: 5,
  });

  const manager = createHistoryStorageManager({ driver, storage });
  const snapshot = await manager.hydrate();

  assert.equal(snapshot.backend, 'indexeddb');
  assert.equal(snapshot.migrated, true);
  assert.equal(snapshot.usageCount, 18);
  assert.equal(snapshot.records.length, 2);
  assert.equal(snapshot.records[0]?.note, '新本地批注');
  assert.equal(driver.getStoredUsage(), 18);
  assert.equal(driver.getStoredRecords().length, 2);

  // Legacy history/usage keys removed only after IDB write succeeded; UI prefs untouched
  assert.equal(storage.getItem(HISTORY_STORAGE_KEY), null);
  assert.equal(storage.getItem(USAGE_COUNT_STORAGE_KEY), null);
  assert.equal(storage.getItem('book_of_answers_theme_v1'), 'dark');
});

test('hydrate preserves legacy localStorage and falls back cleanly if IndexedDB fails', async () => {
  const legacyRec = createReadingRecord(ORACLE_ANSWERS[4], '回退测试', false, 1000);
  const storage = createMemoryStorage({
    [HISTORY_STORAGE_KEY]: JSON.stringify([legacyRec]),
    [USAGE_COUNT_STORAGE_KEY]: '9',
  });

  const failWriteDriver = createMockDbDriver({ failOnWrite: true });
  const manager = createHistoryStorageManager({ driver: failWriteDriver, storage });
  const snapshot = await manager.hydrate();

  assert.equal(snapshot.backend, 'localstorage');
  assert.equal(snapshot.migrated, false);
  assert.equal(snapshot.records.length, 1);
  assert.equal(snapshot.usageCount, 9);
  // Legacy keys must NOT be cleared when IDB write fails
  assert.ok(storage.getItem(HISTORY_STORAGE_KEY) !== null);
  assert.ok(storage.getItem(USAGE_COUNT_STORAGE_KEY) !== null);
});

test('syncRecords performs incremental writes and resetPersistenceState closes DB cleanly', async () => {
  const r1 = createReadingRecord(ORACLE_ANSWERS[0], '第一问', false, 1000);
  const r2 = createReadingRecord(ORACLE_ANSWERS[1], '第二问', false, 2000);
  const driver = createMockDbDriver({ initialRecords: [r2, r1], initialUsage: 2 });
  const storage = createMemoryStorage();

  const manager = createHistoryStorageManager({ driver, storage });
  await manager.hydrate();

  // No-op sync should emit zero batches
  await manager.syncRecords([r2, r1]);
  assert.equal(driver.batches.length, 0);

  // Edit single record -> puts only 1 record
  const r1Edited: ReadingRecord = { ...r1, resolved: true, resolvedAt: 3000 };
  await manager.syncRecords([r2, r1Edited]);
  assert.equal(driver.batches.length, 1);
  assert.equal(driver.batches[0]?.toPut.length, 1);
  assert.equal(driver.batches[0]?.toPut[0]?.id, r1.id);
  assert.equal(driver.batches[0]?.toDeleteIds.length, 0);

  // Sync usageCount increments meta store
  await manager.syncUsageCount(3);
  assert.equal(driver.getStoredUsage(), 3);

  // Reset closes connection cleanly
  manager.resetPersistenceState();
  assert.equal(driver.closeCount(), 1);
});
