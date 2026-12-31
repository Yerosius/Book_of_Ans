import assert from 'node:assert/strict';
import test from 'node:test';
import type { ReadingRecord } from '../types/oracle';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  buildBackupFilename,
  MAX_BACKUP_FILE_BYTES,
  mergeReadingRecords,
  parseAndValidateBackup,
  serializeBackup,
} from './backup';

const SAMPLE_RECORD: ReadingRecord = {
  id: 'rec-1',
  question: '今天适合出发吗？',
  isSilentQuestion: false,
  answerId: 'a-42',
  page: 42,
  chapterId: 'journey',
  answer: '此刻正是时候',
  note: '收拾行李',
  noteUpdatedAt: 1700000005000,
  keyword: '启程',
  omen: '风帆',
  createdAt: 1700000000000,
  isFavorite: true,
  plateIndex: 3,
};

test('serializeBackup and parseAndValidateBackup round-trip records and valid preferences', () => {
  const json = serializeBackup({
    history: [SAMPLE_RECORD],
    usageCount: 28,
    nowMs: 1700000010000,
    preferences: {
      soundEnabled: false,
      musicEnabled: true,
      themePreference: 'dark',
      lightThemeId: 'celadon',
      darkThemeId: 'burgundy',
      reducedMotionPreference: 'reduce',
    },
  });

  const result = parseAndValidateBackup(json);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.skippedCount, 0);
  assert.equal(result.data.usageCount, 28);
  assert.equal(result.data.history.length, 1);
  assert.deepEqual(result.data.history[0], SAMPLE_RECORD);
  assert.deepEqual(result.data.preferences, {
    soundEnabled: false,
    musicEnabled: true,
    themePreference: 'dark',
    lightThemeId: 'celadon',
    darkThemeId: 'burgundy',
    reducedMotionPreference: 'reduce',
  });
});

test('parseAndValidateBackup rejects invalid JSON, wrong format, and oversized files', () => {
  assert.equal(parseAndValidateBackup('not json').ok, false);
  assert.equal(parseAndValidateBackup('{"format":"other","version":1,"history":[]}').ok, false);
  assert.equal(
    parseAndValidateBackup(
      JSON.stringify({ format: BACKUP_FORMAT, version: 99, history: [SAMPLE_RECORD] }),
    ).ok,
    false,
  );
  assert.equal(parseAndValidateBackup(' '.repeat(MAX_BACKUP_FILE_BYTES + 1)).ok, false);
});

test('parseAndValidateBackup keeps valid records and skips malformed entries', () => {
  const payload = JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: 1700000010000,
    usageCount: 2,
    history: [
      SAMPLE_RECORD,
      { id: '', answer: '无效', page: 1 },
      { id: 'bad-page', answer: '无效', page: -5 },
      null,
    ],
    preferences: {
      themePreference: 'invalid-theme',
      soundEnabled: 'yes',
      musicEnabled: false,
    },
  });

  const result = parseAndValidateBackup(payload);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.data.history.length, 1);
  assert.equal(result.skippedCount, 3);
  assert.deepEqual(result.data.preferences, { musicEnabled: false });
});

test('mergeReadingRecords deduplicates by id, prefers newer note edits, and sorts descending', () => {
  const older: ReadingRecord = { ...SAMPLE_RECORD, id: 'rec-old', createdAt: 1000 };
  const newer: ReadingRecord = { ...SAMPLE_RECORD, id: 'rec-new', createdAt: 3000 };
  const localRec: ReadingRecord = {
    ...SAMPLE_RECORD,
    id: 'rec-1',
    createdAt: 2000,
    note: '旧批注',
    noteUpdatedAt: 2100,
  };
  const updatedIncoming: ReadingRecord = {
    ...localRec,
    note: '新批注',
    noteUpdatedAt: 2500,
  };

  const merged = mergeReadingRecords([localRec, older], [updatedIncoming, newer], 100);
  assert.equal(merged.addedCount, 1);
  assert.equal(merged.updatedCount, 1);
  assert.deepEqual(
    merged.records.map((r) => r.id),
    ['rec-new', 'rec-1', 'rec-old'],
  );
  assert.equal(merged.records[1]?.note, '新批注');
});

test('buildBackupFilename produces dated JSON filename', () => {
  const ms = new Date(2026, 11, 30, 12, 0, 0).getTime();
  assert.equal(buildBackupFilename(ms), '答案之書-备份-2026-12-30.json');
  assert.equal(buildBackupFilename(ms, 'bookmarks'), '答案之書-书签备份-2026-12-30.json');
});

test('bookmarks-only backup exports only favorites and omits preferences', async () => {
  const { filterRecordsForImportScope } = await import('./backup');
  const regular: ReadingRecord = { ...SAMPLE_RECORD, id: 'rec-reg', isFavorite: false };
  const json = serializeBackup({
    history: [SAMPLE_RECORD, regular],
    usageCount: 10,
    scope: 'bookmarks',
    preferences: { soundEnabled: false },
  });
  const parsed = parseAndValidateBackup(json);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.data.scope, 'bookmarks');
  assert.equal(parsed.data.history.length, 1);
  assert.equal(parsed.data.history[0]?.id, 'rec-1');
  assert.deepEqual(parsed.data.preferences, {});
  assert.deepEqual(
    filterRecordsForImportScope([SAMPLE_RECORD, regular], 'bookmarks').map((r) => r.id),
    ['rec-1'],
  );
  assert.equal(filterRecordsForImportScope([SAMPLE_RECORD, regular], 'all').length, 2);
});
