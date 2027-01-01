import assert from 'node:assert/strict';
import test from 'node:test';
import { ORACLE_ANSWERS } from '../data/answers';
import type { ReadingRecord } from '../types/oracle';
import {
  createHistoryStorageManager,
  computeRecordDiff,
  mergeDescendingRecordLists,
  recordsShallowEqual,
  sanitizeRecordList,
  type HistoryBatchMutation,
  type HistoryDbDriver,
  type StorageLike,
} from './historyStorage';
import {
  createReadingRecord,
  HISTORY_STORAGE_KEY,
  USAGE_COUNT_STORAGE_KEY,
} from './oracle';


function makeRecord(
  overrides: Partial<ReadingRecord> & { createdAt: number },
  answerIndex = 0,
): ReadingRecord {
  const base = createReadingRecord(
    ORACLE_ANSWERS[answerIndex % ORACLE_ANSWERS.length],
    overrides.question ?? '这个问题怎么样',
    false,
    overrides.createdAt,
  );
  return { ...base, ...overrides } as ReadingRecord;
}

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
  enablePagination?: boolean;
}): HistoryDbDriver & {
  batches: HistoryBatchMutation[];
  readAllCalls: () => number;
  readPageCalls: () => number;
  getStoredRecords: () => ReadingRecord[];
  getStoredUsage: () => number | null;
  closeCount: () => number;
} {
  const recordsById = new Map<string, ReadingRecord>(
    (options?.initialRecords ?? []).map((r) => [r.id, r]),
  );
  let usageCount: number | null = options?.initialUsage ?? null;
  let closes = 0;
  let readAllCount = 0;
  let readPageCount = 0;
  const batches: HistoryBatchMutation[] = [];

  const paginationDriver: Pick<HistoryDbDriver, 'readPage' | 'readArchiveFlags'> =
    options?.enablePagination === false
      ? {}
      : {
          async readPage(params) {
            if (options?.failOnRead) {
              throw new Error('IDB readPage error');
            }
            readPageCount += 1;
            const sorted = Array.from(recordsById.values()).sort(
              (a, b) => b.createdAt - a.createdAt,
            );
            const filtered = sorted.filter((rec) => {
              if (
                typeof params.beforeCreatedAt === 'number' &&
                rec.createdAt > params.beforeCreatedAt
              ) {
                return false;
              }
              if (params.excludeIds?.has(rec.id)) {
                return false;
              }
              return true;
            });
            return {
              records: filtered.slice(0, params.limit),
              totalCount: recordsById.size,
              usageCount,
              hasMore: filtered.length > params.limit,
            };
          },
          async readArchiveFlags() {
            const values = Array.from(recordsById.values());
            return {
              hasAnyFavorite: values.some((r) => Boolean(r.isFavorite)),
              hasAnyResolved: values.some((r) => Boolean(r.resolved)),
            };
          },
        };

  return {
    async readAll() {
      if (options?.failOnRead) {
        throw new Error('IDB read error');
      }
      readAllCount += 1;
      return {
        records: Array.from(recordsById.values()),
        usageCount,
      };
    },
    ...paginationDriver,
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
    readAllCalls: () => readAllCount,
    readPageCalls: () => readPageCount,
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

test('hydrate + loadMore paginates incrementally without touching readAll or duplicating tied timestamps', async () => {
  const seed: ReadingRecord[] = [];
  for (let i = 0; i < 12; i += 1) {
    // Share createdAt across pairs to verify tied-timestamp cursor pagination never skips or duplicates
    const createdAt = 10_000 + Math.floor(i / 2) * 1000;
    const base = createReadingRecord(
      ORACLE_ANSWERS[i % ORACLE_ANSWERS.length],
      `第${i + 1}问`,
      false,
      createdAt,
    );
    seed.push({
      ...base,
      id: `rec-${String(i).padStart(2, '0')}`,
      isFavorite: i === 1, // Older record far beyond initial limit
      resolved: i === 0, // Oldest record resolved
    });
  }

  const driver = createMockDbDriver({
    initialRecords: seed,
    initialUsage: 42,
    enablePagination: true,
  });
  const manager = createHistoryStorageManager({
    driver,
    storage: createMemoryStorage(),
  });

  const initial = await manager.hydrate(5);
  assert.equal(initial.backend, 'indexeddb');
  assert.equal(initial.records.length, 5);
  assert.equal(initial.totalCount, 12);
  assert.equal(initial.hasMore, true);
  assert.equal(initial.hasAnyFavorite, true);
  assert.equal(initial.hasAnyResolved, true);
  assert.equal(driver.readAllCalls(), 0);
  assert.equal(driver.readPageCalls(), 1);

  const page2 = await manager.loadMore(initial.records, 5);
  assert.equal(page2.records.length, 10);
  assert.equal(page2.hasMore, true);
  assert.equal(driver.readAllCalls(), 0);

  const page3 = await manager.loadMore(page2.records, 5);
  assert.equal(page3.records.length, 12);
  assert.equal(page3.hasMore, false);
  assert.equal(new Set(page3.records.map((r) => r.id)).size, 12);
});

test('syncRecords while partially hydrated never deletes unloaded IndexedDB records and loadAll preserves in-memory edits', async () => {
  const seed: ReadingRecord[] = [];
  for (let i = 0; i < 8; i += 1) {
    seed.push({
      ...createReadingRecord(ORACLE_ANSWERS[i], `问题${i}`, false, 1000 * (i + 1)),
      id: `r-${i}`,
    });
  }

  const driver = createMockDbDriver({
    initialRecords: seed,
    initialUsage: 8,
    enablePagination: true,
  });
  const manager = createHistoryStorageManager({
    driver,
    storage: createMemoryStorage(),
  });

  const initial = await manager.hydrate(3);
  assert.equal(initial.records.length, 3);
  assert.equal(initial.hasMore, true);

  // Edit newest record + delete one loaded record while 5 older records remain unloaded
  const editedFirst: ReadingRecord = {
    ...initial.records[0],
    note: '新加批注',
    noteUpdatedAt: 99999,
  };
  const nextLoaded = [editedFirst, initial.records[2]]; // initial.records[1] deleted
  await manager.syncRecords(nextLoaded);

  // Unloaded records (r-0..r-4) must remain untouched in IndexedDB!
  const storedAfterPartialSync = driver.getStoredRecords();
  assert.equal(storedAfterPartialSync.length, 7);
  assert.equal(
    storedAfterPartialSync.some((r) => r.id === initial.records[1].id),
    false,
  );
  assert.equal(
    storedAfterPartialSync.find((r) => r.id === editedFirst.id)?.note,
    '新加批注',
  );

  // loadAll hydrates all remaining 5 unloaded records + keeps deleted item removed & edited item updated
  const full = await manager.loadAll(nextLoaded);
  assert.equal(full.hasMore, false);
  assert.equal(full.records.length, 7);
  assert.equal(full.records.find((r) => r.id === editedFirst.id)?.note, '新加批注');
});

test('sanitizeRecordList keeps order without sorting when input is already descending', () => {
  const descending = [
    makeRecord({ createdAt: 300, question: '三' }, 0),
    makeRecord({ createdAt: 200, question: '二' }, 1),
    makeRecord({ createdAt: 100, question: '一' }, 2),
  ];
  const result = sanitizeRecordList(descending, 50);
  assert.deepEqual(result.map((r) => r.createdAt), [300, 200, 100]);
  // Distinct objects, valid shapes only
  assert.notEqual(result[0], descending[0]);
});

test('sanitizeRecordList sorts unsorted input, drops invalid shapes and caps at maxRecords', () => {
  const valid = (createdAt: number, question: string, answerIndex: number) =>
    makeRecord({ createdAt, question }, answerIndex);
  const missingId = { ...valid(50, '缺 id', 0) } as Partial<ReadingRecord>;
  delete (missingId as { id?: string }).id;

  const mixed = [
    valid(100, '旧', 1),
    valid(400, '新', 2),
    valid(250, '中', 3),
    'junk' as unknown as ReadingRecord,
    null as unknown as ReadingRecord,
    missingId as unknown as ReadingRecord,
    valid(50, '最旧', 4),
  ];
  const result = sanitizeRecordList(mixed, 3);
  assert.equal(result.length, 3);
  assert.deepEqual(result.map((r) => r.createdAt), [400, 250, 100]);
  assert.equal(result.some((r) => r.question === '最旧'), false);

  assert.deepEqual(sanitizeRecordList([], 10), []);
  assert.deepEqual(sanitizeRecordList(mixed, 0), []);
});

test('mergeDescendingRecordLists linearly merges two descending lists with primary-first ties', () => {
  const primary = [
    makeRecord({ createdAt: 500, question: 'p1' }, 0),
    makeRecord({ createdAt: 300, question: 'p2' }, 1),
  ];
  const secondary = [
    makeRecord({ createdAt: 500, question: 's1' }, 2),
    makeRecord({ createdAt: 400, question: 's2' }, 3),
    makeRecord({ createdAt: 100, question: 's3' }, 4),
  ];
  const merged = mergeDescendingRecordLists(primary, secondary);
  assert.deepEqual(merged.map((r) => r.question), ['p1', 's1', 's2', 'p2', 's3']);

  assert.deepEqual(mergeDescendingRecordLists([], secondary).map((r) => r.id), secondary.map((r) => r.id));
  assert.deepEqual(mergeDescendingRecordLists(primary, []).map((r) => r.id), primary.map((r) => r.id));
  assert.deepEqual(mergeDescendingRecordLists([], []), []);
});

test('recordsShallowEqual treats differing original fields as unequal', () => {
  const base = makeRecord({ createdAt: 1 }, 0);
  const same = { ...base };
  const diffOriginal = { ...base, original: 'different original' };
  assert.equal(recordsShallowEqual(base, same), true);
  assert.equal(recordsShallowEqual(base, diffOriginal), false);
});
