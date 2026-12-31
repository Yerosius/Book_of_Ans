import type {
  ChapterId,
  DarkThemeId,
  LightThemeId,
  ReadingRecord,
  ReducedMotionPreference,
  ThemePreference,
} from '../types/oracle';
import { MAX_HISTORY_RECORDS, MAX_QUESTION_LENGTH } from './oracle';
import {
  isValidDarkThemeId,
  isValidLightThemeId,
  isValidReducedMotionPreference,
  isValidThemePreference,
} from './themes';

export const BACKUP_FORMAT = 'book_of_answers_backup';
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_FILE_BYTES = 32 * 1024 * 1024; // 32 MB cap
const MAX_NOTE_LENGTH = 120;
const MAX_TEXT_LENGTH = 200;

const VALID_CHAPTER_IDS: ReadonlySet<ChapterId> = new Set([
  'choice',
  'bond',
  'timing',
  'letting',
  'journey',
  'reflection',
]);

export interface BackupPreferences {
  soundEnabled?: boolean;
  musicEnabled?: boolean;
  themePreference?: ThemePreference;
  lightThemeId?: LightThemeId;
  darkThemeId?: DarkThemeId;
  reducedMotionPreference?: ReducedMotionPreference;
}

export type BackupScope = 'all' | 'bookmarks';

export interface BackupPayload {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  scope?: BackupScope;
  exportedAt: number;
  usageCount: number;
  history: ReadingRecord[];
  preferences?: BackupPreferences;
}

export interface ValidatedBackupData {
  scope: BackupScope;
  exportedAt: number;
  usageCount: number;
  history: ReadingRecord[];
  preferences: BackupPreferences;
}

export type ParseBackupResult =
  | { ok: true; data: ValidatedBackupData; skippedCount: number }
  | { ok: false; error: string };

export interface MergeRecordsResult {
  records: ReadingRecord[];
  addedCount: number;
  updatedCount: number;
}

function clampString(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  return value.length > maxLen ? value.slice(0, maxLen) : value;
}

function sanitizeRecord(item: unknown): ReadingRecord | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const raw = item as Record<string, unknown>;

  const id = clampString(raw.id, 120)?.trim();
  const answer = clampString(raw.answer, MAX_TEXT_LENGTH)?.trim();
  const page = raw.page;
  if (!id || !answer || typeof page !== 'number' || !Number.isFinite(page) || page <= 0) {
    return null;
  }

  const chapterId =
    typeof raw.chapterId === 'string' && VALID_CHAPTER_IDS.has(raw.chapterId as ChapterId)
      ? (raw.chapterId as ChapterId)
      : 'reflection';

  const isSilentQuestion = Boolean(raw.isSilentQuestion);
  const question = isSilentQuestion
    ? '静默之问'
    : clampString(raw.question, MAX_QUESTION_LENGTH) ?? '静默之问';
  const answerId = clampString(raw.answerId, 80) ?? `p-${Math.floor(page)}`;
  const note = clampString(raw.note, MAX_NOTE_LENGTH) ?? '';
  const keyword = clampString(raw.keyword, 40) ?? '';
  const omen = clampString(raw.omen, 40) ?? '';
  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) && raw.createdAt > 0
      ? Math.floor(raw.createdAt)
      : Date.now();
  const isFavorite = Boolean(raw.isFavorite);

  const sanitized: ReadingRecord = {
    id,
    question,
    isSilentQuestion,
    answerId,
    page: Math.floor(page),
    chapterId,
    answer,
    note,
    keyword,
    omen,
    createdAt,
    isFavorite,
  };

  if (
    typeof raw.noteUpdatedAt === 'number' &&
    Number.isFinite(raw.noteUpdatedAt) &&
    raw.noteUpdatedAt > 0
  ) {
    sanitized.noteUpdatedAt = Math.floor(raw.noteUpdatedAt);
  }

  if (typeof raw.resolved === 'boolean') {
    sanitized.resolved = raw.resolved;
  }

  if (
    typeof raw.plateIndex === 'number' &&
    Number.isInteger(raw.plateIndex) &&
    raw.plateIndex >= 0 &&
    raw.plateIndex < 200
  ) {
    sanitized.plateIndex = raw.plateIndex;
  }

  return sanitized;
}

function sanitizePreferences(raw: unknown): BackupPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const prefs: BackupPreferences = {};

  if (typeof obj.soundEnabled === 'boolean') prefs.soundEnabled = obj.soundEnabled;
  if (typeof obj.musicEnabled === 'boolean') prefs.musicEnabled = obj.musicEnabled;
  if (isValidThemePreference(typeof obj.themePreference === 'string' ? obj.themePreference : null)) {
    prefs.themePreference = obj.themePreference as ThemePreference;
  }
  if (isValidLightThemeId(typeof obj.lightThemeId === 'string' ? obj.lightThemeId : null)) {
    prefs.lightThemeId = obj.lightThemeId as LightThemeId;
  }
  if (isValidDarkThemeId(typeof obj.darkThemeId === 'string' ? obj.darkThemeId : null)) {
    prefs.darkThemeId = obj.darkThemeId as DarkThemeId;
  }
  if (
    isValidReducedMotionPreference(
      typeof obj.reducedMotionPreference === 'string' ? obj.reducedMotionPreference : null,
    )
  ) {
    prefs.reducedMotionPreference = obj.reducedMotionPreference as ReducedMotionPreference;
  }

  return prefs;
}

export function buildBackupPayload(input: {
  history: ReadingRecord[];
  usageCount: number;
  scope?: BackupScope;
  preferences?: BackupPreferences;
  nowMs?: number;
}): BackupPayload {
  const scope: BackupScope = input.scope === 'bookmarks' ? 'bookmarks' : 'all';
  const filtered =
    scope === 'bookmarks'
      ? input.history.filter((rec) => rec.isFavorite)
      : input.history;
  const safeHistory = filtered.slice(0, MAX_HISTORY_RECORDS);
  const safeUsage = Math.max(
    0,
    Math.floor(Number.isFinite(input.usageCount) ? input.usageCount : safeHistory.length),
  );
  const payload: BackupPayload = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    scope,
    exportedAt: input.nowMs ?? Date.now(),
    usageCount: Math.max(safeUsage, safeHistory.length),
    history: safeHistory,
  };
  if (input.preferences && scope === 'all') {
    payload.preferences = input.preferences;
  }
  return payload;
}

export function serializeBackup(input: {
  history: ReadingRecord[];
  usageCount: number;
  scope?: BackupScope;
  preferences?: BackupPreferences;
  nowMs?: number;
}): string {
  return JSON.stringify(buildBackupPayload(input), null, 2);
}

export function buildBackupFilename(
  nowMs: number = Date.now(),
  scope: BackupScope = 'all',
): string {
  const date = new Date(nowMs);
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const prefix = scope === 'bookmarks' ? '答案之書-书签备份' : '答案之書-备份';
  return `${prefix}-${yyyy}-${mm}-${dd}.json`;
}

export function filterRecordsForImportScope(
  records: ReadingRecord[],
  scope: BackupScope,
): ReadingRecord[] {
  return scope === 'bookmarks' ? records.filter((rec) => rec.isFavorite) : records;
}

export function parseAndValidateBackup(rawText: string): ParseBackupResult {
  if (rawText.length > MAX_BACKUP_FILE_BYTES) {
    return { ok: false, error: '备份文件过大，无法导入。' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: '文件不是有效的 JSON 格式。' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '备份文件内容格式不正确。' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.format !== BACKUP_FORMAT || obj.version !== BACKUP_VERSION) {
    return { ok: false, error: '不是受支持的《答案之書》备份文件。' };
  }

  if (!Array.isArray(obj.history)) {
    return { ok: false, error: '备份中缺少记录列表。' };
  }

  const scope: BackupScope = obj.scope === 'bookmarks' ? 'bookmarks' : 'all';
  const validRecords: ReadingRecord[] = [];
  let skippedCount = 0;
  for (const item of obj.history) {
    const rec = sanitizeRecord(item);
    if (rec) {
      validRecords.push(rec);
    } else {
      skippedCount += 1;
    }
  }

  const exportedAt =
    typeof obj.exportedAt === 'number' && Number.isFinite(obj.exportedAt) && obj.exportedAt > 0
      ? Math.floor(obj.exportedAt)
      : Date.now();
  const usageCount =
    typeof obj.usageCount === 'number' && Number.isFinite(obj.usageCount) && obj.usageCount >= 0
      ? Math.floor(obj.usageCount)
      : validRecords.length;

  const preferences = sanitizePreferences(obj.preferences);

  if (validRecords.length === 0 && Object.keys(preferences).length === 0) {
    return {
      ok: false,
      error: skippedCount > 0 ? '备份中没有可恢复的有效记录。' : '备份文件为空。',
    };
  }

  return {
    ok: true,
    data: {
      scope,
      exportedAt,
      usageCount: Math.max(usageCount, validRecords.length),
      history: validRecords,
      preferences,
    },
    skippedCount,
  };
}

export function mergeReadingRecords(
  existing: ReadingRecord[],
  incoming: ReadingRecord[],
  maxRecords: number = MAX_HISTORY_RECORDS,
): MergeRecordsResult {
  const byId = new Map<string, ReadingRecord>();
  for (const rec of existing) {
    byId.set(rec.id, rec);
  }

  let addedCount = 0;
  let updatedCount = 0;

  for (const rec of incoming) {
    const prev = byId.get(rec.id);
    if (!prev) {
      byId.set(rec.id, rec);
      addedCount += 1;
      continue;
    }
    const prevFreshness = prev.noteUpdatedAt ?? prev.createdAt;
    const nextFreshness = rec.noteUpdatedAt ?? rec.createdAt;
    if (
      nextFreshness > prevFreshness ||
      (nextFreshness === prevFreshness &&
        (rec.isFavorite !== prev.isFavorite || rec.note !== prev.note))
    ) {
      byId.set(rec.id, {
        ...prev,
        ...rec,
        isFavorite: rec.isFavorite,
        note: rec.note,
        noteUpdatedAt: rec.noteUpdatedAt ?? prev.noteUpdatedAt,
      });
      updatedCount += 1;
    }
  }

  const sorted = Array.from(byId.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, maxRecords);

  return {
    records: sorted,
    addedCount,
    updatedCount,
  };
}
