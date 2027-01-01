import { CHAPTER_MAP, ORACLE_ANSWER_BY_ID } from '../data/answers';
import type { ReadingRecord } from '../types/oracle';
import { toChineseUppercaseNumber } from './oracle';

export type HistoryFavoriteFilter = 'any' | 'only' | 'exclude';
export type HistoryResolvedFilter = 'any' | 'only' | 'exclude';
export type HistorySortOrder = 'newest' | 'oldest';
export type HistoryDatePreset = 'any' | 'today' | '7d' | '30d' | '1y' | 'custom';

export interface HistoryDateRange {
  preset: HistoryDatePreset;
  /** Local YYYY-MM-DD lower bound (used when preset === 'custom') */
  from?: string;
  /** Local YYYY-MM-DD upper bound (used when preset === 'custom') */
  to?: string;
}

export const DEFAULT_HISTORY_DATE_RANGE: HistoryDateRange = {
  preset: 'any',
};

export interface HistoryStatusFilter {
  favorite: HistoryFavoriteFilter;
  resolved: HistoryResolvedFilter;
}

export const DEFAULT_HISTORY_STATUS_FILTER: HistoryStatusFilter = {
  favorite: 'any',
  resolved: 'any',
};

export interface HistoryQueryOptions {
  query?: string;
  favorite?: HistoryFavoriteFilter;
  resolved?: HistoryResolvedFilter;
  dateRange?: HistoryDateRange;
  nowMs?: number;
  sort?: HistorySortOrder | 'preserve';
}

export interface HistoryViewPrefs extends HistoryStatusFilter {
  sort: HistorySortOrder;
}

export const DEFAULT_HISTORY_VIEW_PREFS: HistoryViewPrefs = {
  sort: 'newest',
  favorite: 'any',
  resolved: 'any',
};

export const SEARCH_HISTORY_STORAGE_KEY = 'book_of_answers_search_history_v1';
export const HISTORY_VIEW_PREFS_STORAGE_KEY = 'book_of_answers_history_view_v1';
export const MAX_SEARCH_HISTORY_TERMS = 12;
export const MAX_SEARCH_HISTORY_TERM_LENGTH = 60;

type MinimalStorage = Pick<Storage, 'getItem' | 'setItem'>;

const FAVORITE_FILTER_VALUES: readonly HistoryFavoriteFilter[] = ['any', 'only', 'exclude'];
const RESOLVED_FILTER_VALUES: readonly HistoryResolvedFilter[] = ['any', 'only', 'exclude'];

/**
 * Per-record lowercase search haystack, cached by object identity. Records are
 * immutable in app state (edits produce new objects), so the WeakMap entry is
 * built at most once per record and released with it.
 */
const searchTextCache = new WeakMap<ReadingRecord, string>();

export function getHistorySearchText(record: ReadingRecord): string {
  const cached = searchTextCache.get(record);
  if (cached !== undefined) return cached;

  const original =
    record.original || ORACLE_ANSWER_BY_ID[record.answerId]?.original || '';
  const chapterTitle = CHAPTER_MAP[record.chapterId]?.title ?? '';
  const text = [
    record.question,
    record.answer,
    original,
    record.note,
    record.keyword,
    record.omen,
    chapterTitle,
    String(record.page),
    toChineseUppercaseNumber(record.page),
  ]
    .filter((part) => part.length > 0)
    .join('\n')
    .toLowerCase();

  searchTextCache.set(record, text);
  return text;
}

export function isEmptyHistoryQuery(query: string): boolean {
  return query.trim().length === 0;
}

export function isDefaultHistoryStatusFilter(filter: HistoryStatusFilter): boolean {
  return filter.favorite === 'any' && filter.resolved === 'any';
}

export function countActiveHistoryStatusFilters(filter: HistoryStatusFilter): number {
  let count = 0;
  if (filter.favorite !== 'any') count += 1;
  if (filter.resolved !== 'any') count += 1;
  return count;
}

export function isDefaultHistoryDateRange(range?: HistoryDateRange | null): boolean {
  if (!range || range.preset === 'any') return true;
  if (range.preset === 'custom') {
    return !range.from?.trim() && !range.to?.trim();
  }
  return false;
}

function parseLocalDateBound(dateStr: string | undefined, endOfDay: boolean): number | null {
  if (!dateStr) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = endOfDay
    ? new Date(year, month, day, 23, 59, 59, 999)
    : new Date(year, month, day, 0, 0, 0, 0);
  const ms = dt.getTime();
  return Number.isFinite(ms) ? ms : null;
}

/** Resolves a HistoryDateRange into inclusive local-time epoch millisecond bounds. */
export function resolveDateRangeBounds(
  range?: HistoryDateRange | null,
  nowMs: number = Date.now(),
): { startMs: number | null; endMs: number | null } {
  if (!range || range.preset === 'any') {
    return { startMs: null, endMs: null };
  }
  if (range.preset === 'custom') {
    let startMs = parseLocalDateBound(range.from, false);
    let endMs = parseLocalDateBound(range.to, true);
    if (startMs !== null && endMs !== null && startMs > endMs) {
      const fromSwapped = parseLocalDateBound(range.to, false);
      const toSwapped = parseLocalDateBound(range.from, true);
      startMs = fromSwapped;
      endMs = toSwapped;
    }
    return { startMs, endMs };
  }
  const now = new Date(nowMs);
  const endMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
  const daysBack =
    range.preset === 'today' ? 0 : range.preset === '7d' ? 6 : range.preset === '30d' ? 29 : 364;
  const startMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysBack,
    0,
    0,
    0,
    0,
  ).getTime();
  return { startMs, endMs };
}

function formatShortDate(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return dateStr;
  return `${Number(match[2])}/${Number(match[3])}`;
}

export function formatHistoryDateRangeLabel(range?: HistoryDateRange | null): string {
  if (!range || range.preset === 'any') return '';
  if (range.preset === 'today') return '今天';
  if (range.preset === '7d') return '近7天';
  if (range.preset === '30d') return '近30天';
  if (range.preset === '1y') return '近一年';
  const from = range.from?.trim() ?? '';
  const to = range.to?.trim() ?? '';
  if (from && to) {
    return `${formatShortDate(from)}–${formatShortDate(to)}`;
  }
  if (from) return `${formatShortDate(from)} 起`;
  if (to) return `至 ${formatShortDate(to)}`;
  return '';
}

/**
 * Filters history records by keyword + status + date-range dimensions in a single pass.
 * Status and date dimensions combine with AND semantics.
 */
export function filterAndSortHistoryRecords(
  records: readonly ReadingRecord[],
  options: HistoryQueryOptions = {},
): ReadingRecord[] {
  const {
    query = '',
    favorite = 'any',
    resolved = 'any',
    dateRange,
    nowMs,
    sort = 'newest',
  } = options;
  const normalizedQuery = query.trim().toLowerCase();
  const { startMs, endMs } = resolveDateRangeBounds(dateRange, nowMs);
  const hasDateFilter = startMs !== null || endMs !== null;
  if (
    normalizedQuery.length === 0 &&
    favorite === 'any' &&
    resolved === 'any' &&
    !hasDateFilter &&
    sort === 'preserve'
  ) {
    return records.slice();
  }

  const filtered: ReadingRecord[] = [];
  for (const record of records) {
    if (favorite === 'only' && !record.isFavorite) continue;
    if (favorite === 'exclude' && record.isFavorite) continue;
    const isResolved = Boolean(record.resolved);
    if (resolved === 'only' && !isResolved) continue;
    if (resolved === 'exclude' && isResolved) continue;
    if (startMs !== null && record.createdAt < startMs) continue;
    if (endMs !== null && record.createdAt > endMs) continue;
    if (normalizedQuery.length > 0 && !getHistorySearchText(record).includes(normalizedQuery)) {
      continue;
    }
    filtered.push(record);
  }

  if (sort !== 'preserve' && filtered.length > 1) {
    filtered.sort((a, b) =>
      sort === 'oldest' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt,
    );
  }
  return filtered;
}

export function matchesHistoryQuery(record: ReadingRecord, query: string): boolean {
  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) return true;
  return getHistorySearchText(record).includes(normalized);
}

export function isHistorySortOrder(value: unknown): value is HistorySortOrder {
  return value === 'newest' || value === 'oldest';
}

export function normalizeHistoryViewPrefs(input: unknown): HistoryViewPrefs {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ...DEFAULT_HISTORY_VIEW_PREFS };
  }
  const raw = input as Record<string, unknown>;
  const favorite = FAVORITE_FILTER_VALUES.includes(raw.favorite as HistoryFavoriteFilter)
    ? (raw.favorite as HistoryFavoriteFilter)
    : 'any';
  const resolved = RESOLVED_FILTER_VALUES.includes(raw.resolved as HistoryResolvedFilter)
    ? (raw.resolved as HistoryResolvedFilter)
    : 'any';
  const sort = isHistorySortOrder(raw.sort) ? raw.sort : 'newest';
  return { favorite, resolved, sort };
}

export function loadHistoryViewPrefs(
  storage: MinimalStorage | null | undefined,
): HistoryViewPrefs {
  if (!storage) return { ...DEFAULT_HISTORY_VIEW_PREFS };
  try {
    const raw = storage.getItem(HISTORY_VIEW_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_HISTORY_VIEW_PREFS };
    return normalizeHistoryViewPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_HISTORY_VIEW_PREFS };
  }
}

export function saveHistoryViewPrefs(
  storage: MinimalStorage | null | undefined,
  prefs: HistoryViewPrefs,
): void {
  if (!storage) return;
  try {
    storage.setItem(HISTORY_VIEW_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private-browsing failures silently
  }
}

export function normalizeSearchHistoryTerms(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const item of input) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, MAX_SEARCH_HISTORY_TERM_LENGTH);
    if (!trimmed) continue;
    const dedupeKey = trimmed.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    terms.push(trimmed);
    if (terms.length >= MAX_SEARCH_HISTORY_TERMS) break;
  }
  return terms;
}

export function loadSearchHistoryFromStorage(
  storage: MinimalStorage | null | undefined,
): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(SEARCH_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    return normalizeSearchHistoryTerms(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveSearchHistoryToStorage(
  storage: MinimalStorage | null | undefined,
  terms: readonly string[],
): void {
  if (!storage) return;
  try {
    const normalized = normalizeSearchHistoryTerms(terms);
    if (normalized.length === 0) {
      // Keep an empty array marker; clearAllSiteLocalData wipes localStorage entirely
      storage.setItem(SEARCH_HISTORY_STORAGE_KEY, '[]');
    } else {
      storage.setItem(SEARCH_HISTORY_STORAGE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // Ignore storage quota or private-browsing failures silently
  }
}

export function pushSearchHistoryTerm(
  terms: readonly string[],
  rawTerm: string,
): string[] {
  const trimmed = rawTerm.trim().slice(0, MAX_SEARCH_HISTORY_TERM_LENGTH);
  if (!trimmed) return [...terms];
  const dedupeKey = trimmed.toLowerCase();
  const next = terms.filter((term) => term.trim().toLowerCase() !== dedupeKey);
  next.unshift(trimmed);
  return next.slice(0, MAX_SEARCH_HISTORY_TERMS);
}

export function removeSearchHistoryTerm(
  terms: readonly string[],
  rawTerm: string,
): string[] {
  const dedupeKey = rawTerm.trim().toLowerCase();
  return terms.filter((term) => term.trim().toLowerCase() !== dedupeKey);
}

export function searchHistoryTermsEqual(
  a: readonly string[],
  b: readonly string[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}
