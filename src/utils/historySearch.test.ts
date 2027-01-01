import assert from 'node:assert/strict';
import test from 'node:test';
import { ORACLE_ANSWERS } from '../data/answers';
import type { ReadingRecord } from '../types/oracle';
import { createReadingRecord } from './oracle';
import {
  countActiveHistoryStatusFilters,
  DEFAULT_HISTORY_DATE_RANGE,
  DEFAULT_HISTORY_STATUS_FILTER,
  DEFAULT_HISTORY_VIEW_PREFS,
  filterAndSortHistoryRecords,
  formatHistoryDateRangeLabel,
  getHistorySearchText,
  isDefaultHistoryDateRange,
  isDefaultHistoryStatusFilter,
  isEmptyHistoryQuery,
  isHistorySortOrder,
  loadHistoryViewPrefs,
  loadSearchHistoryEntriesFromStorage,
  loadSearchHistoryFromStorage,
  matchesHistoryQuery,
  MAX_SEARCH_HISTORY_TERMS,
  MAX_SEARCH_HISTORY_TERM_LENGTH,
  normalizeHistoryViewPrefs,
  normalizeSearchHistoryTerms,
  pushSearchHistoryEntry,
  pushSearchHistoryTerm,
  removeSearchHistoryTerm,
  resolveDateRangeBounds,
  saveHistoryViewPrefs,
  saveSearchHistoryEntriesToStorage,
  saveSearchHistoryToStorage,
  searchHistoryTermsEqual,
} from './historySearch';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    dump: () => Object.fromEntries(store.entries()),
  };
}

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

test('getHistorySearchText builds a lowercase haystack across all searchable fields', () => {
  const record = makeRecord(
    {
      createdAt: 1700000000000,
      question: '要不要换工作',
      note: '下周去面一家小公司',
      keyword: '抉择',
      omen: '纸页微微发烫',
    },
    6,
  );

  const text = getHistorySearchText(record);
  assert.ok(text.includes('要不要换工作'));
  assert.ok(text.includes(record.answer.toLowerCase()));
  assert.ok(text.includes((record.original ?? '').toLowerCase()));
  assert.ok(text.includes('下周去面一家小公司'));
  assert.ok(text.includes('抉择'));
  assert.ok(text.includes('纸页微微发烫'));
  assert.ok(text.includes(String(record.page)));
  assert.equal(text, text.toLowerCase());
});

test('getHistorySearchText caches per record identity and releases with it', () => {
  const record = makeRecord({ createdAt: 1700000000000 }, 3);
  const first = getHistorySearchText(record);
  const second = getHistorySearchText(record);
  assert.equal(first, second);
  // Cache must be identity-based: a mutated copy gets its own haystack
  const mutated = { ...record, note: '新的批注内容' };
  assert.ok(getHistorySearchText(mutated).includes('新的批注内容'));
  assert.ok(!getHistorySearchText(record).includes('新的批注内容'));
});

test('filterAndSortHistoryRecords filters by keyword across question, answer, note and original text', () => {
  const records = [
    makeRecord({ createdAt: 3000, question: '项目能按期上线吗' }, 0),
    makeRecord({ createdAt: 2000, question: '随便问', note: '记得买咖啡' }, 1),
    makeRecord({ createdAt: 1000, question: '今天适合出门吗' }, 2),
  ];
  // Add original-text keyword into record 3 via its own answer original
  records[2].note = '带有 unique-keyword 的批注';

  const byQuestion = filterAndSortHistoryRecords(records, { query: '上线' });
  assert.deepEqual(byQuestion.map((r) => r.createdAt), [3000]);

  const byNote = filterAndSortHistoryRecords(records, { query: '咖啡' });
  assert.deepEqual(byNote.map((r) => r.createdAt), [2000]);

  const byNote2 = filterAndSortHistoryRecords(records, { query: 'UNIQUE-KEYWORD' });
  assert.deepEqual(byNote2.map((r) => r.createdAt), [1000]);

  const empty = filterAndSortHistoryRecords(records, { query: '不存在的词' });
  assert.equal(empty.length, 0);
});

test('filterAndSortHistoryRecords combines favorite and resolved status with AND semantics', () => {
  const records = [
    makeRecord({ createdAt: 4000, isFavorite: true, resolved: true, resolvedAt: 4000 }, 0),
    makeRecord({ createdAt: 3000, isFavorite: true }, 1),
    makeRecord({ createdAt: 2000, resolved: true, resolvedAt: 2000 }, 2),
    makeRecord({ createdAt: 1000 }, 3),
  ];

  const favoritesOnly = filterAndSortHistoryRecords(records, { favorite: 'only' });
  assert.deepEqual(favoritesOnly.map((r) => r.createdAt), [4000, 3000]);

  const resolvedOnly = filterAndSortHistoryRecords(records, { resolved: 'only' });
  assert.deepEqual(resolvedOnly.map((r) => r.createdAt), [4000, 2000]);

  const favoriteUnresolved = filterAndSortHistoryRecords(records, {
    favorite: 'only',
    resolved: 'exclude',
  });
  assert.deepEqual(favoriteUnresolved.map((r) => r.createdAt), [3000]);

  const excludeFavorites = filterAndSortHistoryRecords(records, { favorite: 'exclude' });
  assert.deepEqual(excludeFavorites.map((r) => r.createdAt), [2000, 1000]);

  const unresolvedNonFavorite = filterAndSortHistoryRecords(records, {
    favorite: 'exclude',
    resolved: 'exclude',
  });
  assert.deepEqual(unresolvedNonFavorite.map((r) => r.createdAt), [1000]);
});

test('filterAndSortHistoryRecords sorts newest/oldest and can preserve incoming order', () => {
  const records = [
    makeRecord({ createdAt: 100, question: '随便问一句' }, 0),
    makeRecord({ createdAt: 300 }, 1),
    makeRecord({ createdAt: 200 }, 2),
  ];

  const newest = filterAndSortHistoryRecords(records, { sort: 'newest' });
  assert.deepEqual(newest.map((r) => r.createdAt), [300, 200, 100]);

  const oldest = filterAndSortHistoryRecords(records, { sort: 'oldest' });
  assert.deepEqual(oldest.map((r) => r.createdAt), [100, 200, 300]);

  const preserve = filterAndSortHistoryRecords(records, { sort: 'preserve' });
  assert.deepEqual(preserve.map((r) => r.createdAt), [100, 300, 200]);
  // preserve must still apply query/status filters
  const preserveFiltered = filterAndSortHistoryRecords(records, {
    query: '随便问',
    sort: 'preserve',
  });
  assert.equal(preserveFiltered.length, 1);
});

test('filterAndSortHistoryRecords returns a shallow copy when nothing is active and sort is preserve', () => {
  const records = [makeRecord({ createdAt: 1 }, 0), makeRecord({ createdAt: 2 }, 1)];
  const result = filterAndSortHistoryRecords(records, { sort: 'preserve' });
  assert.notEqual(result, records);
  assert.deepEqual(result, records);
});

test('filterAndSortHistoryRecords matches chapter title, page number and Chinese numerals', () => {
  const records = [makeRecord({ createdAt: 1, page: 145 }, 0)];
  assert.equal(filterAndSortHistoryRecords(records, { query: '壹佰肆拾伍' }).length, 1);
  assert.equal(filterAndSortHistoryRecords(records, { query: '145' }).length, 1);
});

test('matchesHistoryQuery handles trimming, case folding and empty queries', () => {
  const record = makeRecord({ createdAt: 1, question: 'Should I travel' }, 0);
  assert.equal(matchesHistoryQuery(record, ''), true);
  assert.equal(matchesHistoryQuery(record, '   '), true);
  assert.equal(matchesHistoryQuery(record, '  TRAVEL '), true);
  assert.equal(matchesHistoryQuery(record, 'bogus'), false);
});

test('isEmptyHistoryQuery / isDefaultHistoryStatusFilter / countActiveHistoryStatusFilters behave', () => {
  assert.equal(isEmptyHistoryQuery('  '), true);
  assert.equal(isEmptyHistoryQuery(' 词 '), false);
  assert.equal(isDefaultHistoryStatusFilter(DEFAULT_HISTORY_STATUS_FILTER), true);
  assert.equal(
    isDefaultHistoryStatusFilter({ favorite: 'only', resolved: 'any' }),
    false,
  );
  assert.equal(countActiveHistoryStatusFilters(DEFAULT_HISTORY_STATUS_FILTER), 0);
  assert.equal(countActiveHistoryStatusFilters({ favorite: 'only', resolved: 'any' }), 1);
  assert.equal(countActiveHistoryStatusFilters({ favorite: 'only', resolved: 'exclude' }), 2);
});

test('isHistorySortOrder and normalizeHistoryViewPrefs reject invalid input', () => {
  assert.equal(isHistorySortOrder('newest'), true);
  assert.equal(isHistorySortOrder('oldest'), true);
  assert.equal(isHistorySortOrder('bogus'), false);

  assert.deepEqual(normalizeHistoryViewPrefs(null), DEFAULT_HISTORY_VIEW_PREFS);
  assert.deepEqual(normalizeHistoryViewPrefs('nonsense'), DEFAULT_HISTORY_VIEW_PREFS);
  assert.deepEqual(normalizeHistoryViewPrefs([]), DEFAULT_HISTORY_VIEW_PREFS);
  assert.deepEqual(
    normalizeHistoryViewPrefs({ favorite: 'bogus', resolved: 'only', sort: 'oldest' }),
    { favorite: 'any', resolved: 'only', sort: 'oldest' },
  );
  assert.deepEqual(
    normalizeHistoryViewPrefs({ favorite: 'exclude', resolved: 'exclude', sort: 'oldest' }),
    { favorite: 'exclude', resolved: 'exclude', sort: 'oldest' },
  );
});

test('loadHistoryViewPrefs falls back to defaults on corrupt JSON and save/load round-trips', () => {
  const corrupt = createMemoryStorage({ book_of_answers_history_view_v1: '{broken' });
  assert.deepEqual(loadHistoryViewPrefs(corrupt), DEFAULT_HISTORY_VIEW_PREFS);
  assert.deepEqual(loadHistoryViewPrefs(null), DEFAULT_HISTORY_VIEW_PREFS);

  const storage = createMemoryStorage();
  const prefs = { favorite: 'only' as const, resolved: 'exclude' as const, sort: 'oldest' as const };
  saveHistoryViewPrefs(storage, prefs);
  assert.deepEqual(loadHistoryViewPrefs(storage), prefs);
  // Saving nothing must not throw
  saveHistoryViewPrefs(null, prefs);
});

test('normalizeSearchHistoryTerms dedupes case-insensitively, trims and enforces limits', () => {
  const input = [
    '  工作  ',
    '工作',
    'WORK',
    'x'.repeat(MAX_SEARCH_HISTORY_TERM_LENGTH + 20),
    '',
    '   ',
    42,
    null,
  ];
  const terms = normalizeSearchHistoryTerms(input);
  // '工作' / 'WORK' are distinct haystacks; only exact same key dedupes
  assert.equal(terms.length, 3);
  assert.equal(terms[0], '工作');
  assert.equal(terms[1], 'WORK');
  assert.equal(terms[2], 'x'.repeat(MAX_SEARCH_HISTORY_TERM_LENGTH));
  assert.deepEqual(normalizeSearchHistoryTerms('nope'), []);
  assert.deepEqual(normalizeSearchHistoryTerms([1, 2, 3]), []);
});

test('normalizeSearchHistoryTerms caps at the maximum term count', () => {
  const input = Array.from({ length: MAX_SEARCH_HISTORY_TERMS + 5 }, (_, i) => `词-${i}`);
  assert.equal(normalizeSearchHistoryTerms(input).length, MAX_SEARCH_HISTORY_TERMS);
});

test('loadSearchHistoryFromStorage tolerates corrupt data and save writes normalized JSON', () => {
  const corrupt = createMemoryStorage({ book_of_answers_search_history_v1: '[1,2,' });
  assert.deepEqual(loadSearchHistoryFromStorage(corrupt), []);
  assert.deepEqual(loadSearchHistoryFromStorage(null), []);

  const storage = createMemoryStorage();
  saveSearchHistoryToStorage(storage, ['A', ' b ', 'a']);
  assert.deepEqual(loadSearchHistoryFromStorage(storage), ['A', 'b']);

  saveSearchHistoryToStorage(storage, []);
  assert.equal(storage.getItem('book_of_answers_search_history_v1'), '[]');
});

test('pushSearchHistoryTerm moves repeated terms to front and caps the list', () => {
  let terms = pushSearchHistoryTerm([], 'first');
  terms = pushSearchHistoryTerm(terms, 'second');
  assert.deepEqual(terms, ['second', 'first']);

  // Re-pushing an existing term (case-insensitive) dedupes and hoists it
  terms = pushSearchHistoryTerm(terms, 'FIRST');
  assert.deepEqual(terms, ['FIRST', 'second']);

  // Blank terms are ignored
  assert.deepEqual(pushSearchHistoryTerm(terms, '   '), terms);

  // Overflow drops the oldest term
  for (let i = 0; i < MAX_SEARCH_HISTORY_TERMS; i += 1) {
    terms = pushSearchHistoryTerm(terms, `term-${i}`);
  }
  assert.equal(terms.length, MAX_SEARCH_HISTORY_TERMS);
  assert.equal(terms[0], `term-${MAX_SEARCH_HISTORY_TERMS - 1}`);
  assert.ok(!terms.includes('FIRST'));
});

test('removeSearchHistoryTerm and searchHistoryTermsEqual work on trimmed case-insensitive keys', () => {
  const terms = ['工作', '生活', '学习'];
  assert.deepEqual(removeSearchHistoryTerm(terms, ' 生活 '), ['工作', '学习']);
  assert.deepEqual(removeSearchHistoryTerm(terms, '不存在'), terms);
  assert.equal(searchHistoryTermsEqual(['a', 'b'], ['a', 'b']), true);
  assert.equal(searchHistoryTermsEqual(['a', 'b'], ['b', 'a']), false);
  assert.equal(searchHistoryTermsEqual(['a'], ['a', 'b']), false);
  assert.equal(searchHistoryTermsEqual([], []), true);
});

test('isDefaultHistoryDateRange recognizes any and empty custom ranges', () => {
  assert.equal(isDefaultHistoryDateRange(null), true);
  assert.equal(isDefaultHistoryDateRange(undefined), true);
  assert.equal(isDefaultHistoryDateRange(DEFAULT_HISTORY_DATE_RANGE), true);
  assert.equal(isDefaultHistoryDateRange({ preset: 'custom', from: '  ', to: '' }), true);
  assert.equal(isDefaultHistoryDateRange({ preset: '7d' }), false);
  assert.equal(isDefaultHistoryDateRange({ preset: 'custom', from: '2026-01-10' }), false);
  assert.equal(isDefaultHistoryDateRange({ preset: 'custom', to: '2026-01-20' }), false);
});

test('resolveDateRangeBounds handles presets, custom dates, and swapped custom bounds', () => {
  const now = new Date(2026, 4, 15, 14, 30, 0, 0).getTime();

  assert.deepEqual(resolveDateRangeBounds({ preset: 'any' }, now), {
    startMs: null,
    endMs: null,
  });

  const today = resolveDateRangeBounds({ preset: 'today' }, now);
  assert.equal(today.startMs, new Date(2026, 4, 15, 0, 0, 0, 0).getTime());
  assert.equal(today.endMs, new Date(2026, 4, 15, 23, 59, 59, 999).getTime());

  const week = resolveDateRangeBounds({ preset: '7d' }, now);
  assert.equal(week.startMs, new Date(2026, 4, 9, 0, 0, 0, 0).getTime());
  assert.equal(week.endMs, new Date(2026, 4, 15, 23, 59, 59, 999).getTime());

  const month = resolveDateRangeBounds({ preset: '30d' }, now);
  assert.equal(month.startMs, new Date(2026, 3, 16, 0, 0, 0, 0).getTime());
  assert.equal(month.endMs, new Date(2026, 4, 15, 23, 59, 59, 999).getTime());

  const year = resolveDateRangeBounds({ preset: '1y' }, now);
  assert.equal(year.startMs, new Date(2025, 4, 16, 0, 0, 0, 0).getTime());
  assert.equal(year.endMs, new Date(2026, 4, 15, 23, 59, 59, 999).getTime());

  const swapped = resolveDateRangeBounds(
    { preset: 'custom', from: '2026-05-20', to: '2026-05-10' },
    now,
  );
  assert.equal(swapped.startMs, new Date(2026, 4, 10, 0, 0, 0, 0).getTime());
  assert.equal(swapped.endMs, new Date(2026, 4, 20, 23, 59, 59, 999).getTime());

  const onlyFrom = resolveDateRangeBounds({ preset: 'custom', from: '2026-05-01' }, now);
  assert.equal(onlyFrom.startMs, new Date(2026, 4, 1, 0, 0, 0, 0).getTime());
  assert.equal(onlyFrom.endMs, null);
});

test('formatHistoryDateRangeLabel formats presets and custom ranges', () => {
  assert.equal(formatHistoryDateRangeLabel({ preset: 'any' }), '');
  assert.equal(formatHistoryDateRangeLabel({ preset: 'today' }), '今天');
  assert.equal(formatHistoryDateRangeLabel({ preset: '7d' }), '近柒天');
  assert.equal(formatHistoryDateRangeLabel({ preset: '30d' }), '近叁拾天');
  assert.equal(formatHistoryDateRangeLabel({ preset: '1y' }), '近壹年');
  assert.equal(
    formatHistoryDateRangeLabel({ preset: 'custom', from: '2026-01-05', to: '2026-02-12' }),
    '按时间段',
  );
  assert.equal(
    formatHistoryDateRangeLabel({ preset: 'custom', from: '2026-03-08' }),
    '按时间段',
  );
  assert.equal(
    formatHistoryDateRangeLabel({ preset: 'custom', to: '2026-04-09' }),
    '按时间段',
  );
  assert.equal(formatHistoryDateRangeLabel({ preset: 'custom' }), '');

  const tsStorage = createMemoryStorage();
  const entries = pushSearchHistoryEntry([], '工作', 1767225600000);
  saveSearchHistoryEntriesToStorage(tsStorage, entries);
  assert.deepEqual(loadSearchHistoryEntriesFromStorage(tsStorage), [
    { term: '工作', searchedAt: 1767225600000 },
  ]);
});

test('filterAndSortHistoryRecords filters inclusively by dateRange combined with status and query', () => {
  const now = new Date(2026, 4, 15, 18, 0, 0, 0).getTime();
  const rToday = makeRecord(
    { createdAt: new Date(2026, 4, 15, 9, 0, 0, 0).getTime(), isFavorite: true, question: '今天的问题' },
    0,
  );
  const rFiveDays = makeRecord(
    { createdAt: new Date(2026, 4, 10, 0, 0, 0, 0).getTime(), question: '五天前' },
    1,
  );
  const rFortyDays = makeRecord(
    { createdAt: new Date(2026, 3, 5, 12, 0, 0, 0).getTime(), isFavorite: true, question: '四十天前' },
    2,
  );
  const records = [rToday, rFiveDays, rFortyDays];

  assert.deepEqual(
    filterAndSortHistoryRecords(records, { dateRange: { preset: 'today' }, nowMs: now }).map(
      (r) => r.question,
    ),
    ['今天的问题'],
  );
  assert.deepEqual(
    filterAndSortHistoryRecords(records, { dateRange: { preset: '7d' }, nowMs: now }).map(
      (r) => r.question,
    ),
    ['今天的问题', '五天前'],
  );
  assert.deepEqual(
    filterAndSortHistoryRecords(records, {
      dateRange: { preset: '30d' },
      favorite: 'only',
      nowMs: now,
    }).map((r) => r.question),
    ['今天的问题'],
  );
  assert.deepEqual(
    filterAndSortHistoryRecords(records, {
      dateRange: { preset: 'custom', from: '2026-04-05', to: '2026-05-10' },
      nowMs: now,
    }).map((r) => r.question),
    ['五天前', '四十天前'],
  );
});
