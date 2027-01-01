import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, ORACLE_ANSWER_BY_ID, ORACLE_ANSWERS } from '../data/answers';
import type { ReadingRecord } from '../types/oracle';
import {
  MAX_QUESTION_LENGTH,
  buildShareText,
  createReadingRecord,
  filterHistoryRecords,
  formatChineseDate,
  formatPageNumber,
  pickOracleAnswer,
  toChineseUppercaseNumber,
  validateQuestion,
} from './oracle';

test('toChineseUppercaseNumber formats single, teen, tens, zero-middle, and multi-digit numbers accurately', () => {
  assert.equal(toChineseUppercaseNumber(1), '壹');
  assert.equal(toChineseUppercaseNumber(7), '柒');
  assert.equal(toChineseUppercaseNumber(10), '拾');
  assert.equal(toChineseUppercaseNumber(17), '拾柒');
  assert.equal(toChineseUppercaseNumber(20), '贰拾');
  assert.equal(toChineseUppercaseNumber(42), '肆拾贰');
  assert.equal(toChineseUppercaseNumber(100), '壹佰');
  assert.equal(toChineseUppercaseNumber(107), '壹佰零柒');
  assert.equal(toChineseUppercaseNumber(110), '壹佰壹拾');
  assert.equal(toChineseUppercaseNumber(117), '壹佰壹拾柒');
  assert.equal(toChineseUppercaseNumber(341), '叁佰肆拾壹');
  assert.equal(toChineseUppercaseNumber(1000), '壹仟');
  assert.equal(toChineseUppercaseNumber(1007), '壹仟零柒');
  assert.equal(toChineseUppercaseNumber(1070), '壹仟零柒拾');
  assert.equal(toChineseUppercaseNumber(1200), '壹仟贰佰');
  assert.equal(toChineseUppercaseNumber(1205), '壹仟贰佰零伍');
  assert.equal(toChineseUppercaseNumber(1234), '壹仟贰佰叁拾肆');
  assert.equal(toChineseUppercaseNumber(10000), '壹万');
  assert.equal(toChineseUppercaseNumber(12345), '壹万贰仟叁佰肆拾伍');
});

test('validateQuestion rejects empty and whitespace-only input', () => {
  const empty = validateQuestion('   ');
  assert.equal(empty.valid, false);
  assert.ok(empty.error && empty.error.length > 0);
});

test('validateQuestion enforces max length and trims valid questions', () => {
  const tooLong = validateQuestion('问'.repeat(MAX_QUESTION_LENGTH + 1));
  assert.equal(tooLong.valid, false);

  const ok = validateQuestion('  明天会下雨吗？  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.trimmed, '明天会下雨吗？');
  assert.equal(ok.error, null);
});

test('pickOracleAnswer scopes to chapter and avoids excluded recent ids', () => {
  const timingOnly = ORACLE_ANSWERS.filter((a) => a.chapterId === 'timing');
  assert.ok(timingOnly.length > 1);

  const first = timingOnly[0];
  const picked = pickOracleAnswer(ORACLE_ANSWERS, {
    chapterId: 'timing',
    excludeIds: [first.id],
    randomFn: () => 0,
  });

  assert.equal(picked.chapterId, 'timing');
  assert.notEqual(picked.id, first.id);
  assert.equal(picked.id, timingOnly[1].id);
});

test('pickOracleAnswer falls back cleanly if all answers are excluded', () => {
  const subset = ORACLE_ANSWERS.slice(0, 2);
  const picked = pickOracleAnswer(subset, {
    excludeIds: subset.map((s) => s.id),
    randomFn: () => 0.9,
  });
  assert.equal(picked.id, subset[1].id);
});

test('ORACLE_ANSWERS has all 348 consecutive PDF pages (7..354) across all 6 chapters with unique ids', () => {
  const ids = new Set(ORACLE_ANSWERS.map((a) => a.id));
  const pages = new Set(ORACLE_ANSWERS.map((a) => a.page));

  assert.equal(ORACLE_ANSWERS.length, 348);
  assert.equal(ids.size, ORACLE_ANSWERS.length);
  assert.equal(pages.size, ORACLE_ANSWERS.length);
  assert.equal(ORACLE_ANSWERS[0].page, 7);
  assert.equal(ORACLE_ANSWERS[ORACLE_ANSWERS.length - 1].page, 354);

  for (let i = 0; i < ORACLE_ANSWERS.length; i += 1) {
    assert.equal(ORACLE_ANSWERS[i].page, 7 + i);
  }

  for (const ch of CHAPTERS) {
    const entries = ORACLE_ANSWERS.filter((a) => a.chapterId === ch.id);
    assert.ok(entries.length > 0, `Chapter ${ch.id} should not be empty`);
    const minPage = entries[0].page;
    const maxPage = entries[entries.length - 1].page;
    assert.equal(
      ch.pageRange,
      `${toChineseUppercaseNumber(minPage)} – ${toChineseUppercaseNumber(maxPage)}`,
    );
  }
});

test('filterHistoryRecords filters by keyword, digits, uppercase numeral, and favorites flag', () => {
  const rec1 = {
    ...createReadingRecord(ORACLE_ANSWERS[0], '今年适合换工作吗？', false, 1700000000000),
    isFavorite: true,
  };
  const rec2 = createReadingRecord(ORACLE_ANSWERS[1], '他会回来找我吗？', false, 1700000005000);

  assert.equal(filterHistoryRecords([rec1, rec2], '', false).length, 2);
  assert.equal(filterHistoryRecords([rec1, rec2], '', true).length, 1);
  assert.equal(filterHistoryRecords([rec1, rec2], '工作', false)[0].id, rec1.id);
  assert.equal(filterHistoryRecords([rec1, rec2], String(ORACLE_ANSWERS[1].page), false)[0].id, rec2.id);
  assert.equal(filterHistoryRecords([rec1, rec2], toChineseUppercaseNumber(ORACLE_ANSWERS[0].page), false)[0].id, rec1.id);
});

test('format helpers and share text produce 籤 · uppercase numeral copy and TianGan-DiZhi time', () => {
  const rec = createReadingRecord(ORACLE_ANSWERS[0], '此刻该等待吗？', false, new Date(2026, 11, 29, 9, 5).getTime());
  const beforeLiChun = new Date(2026, 1, 3, 12, 0).getTime();
  const lateZiHour = new Date(2026, 11, 29, 23, 30).getTime();

  assert.equal(formatPageNumber(ORACLE_ANSWERS[0].page), '籤 · 柒');
  assert.equal(formatPageNumber(17), '籤 · 拾柒');
  assert.equal(formatChineseDate(rec.createdAt), '丙午年 庚子月 丁丑日 乙巳时');
  assert.equal(formatChineseDate(beforeLiChun), '乙巳年 己丑月 戊申日 戊午时');
  assert.equal(formatChineseDate(lateZiHour), '丙午年 庚子月 丁丑日 壬子时');
  assert.doesNotMatch(formatChineseDate(rec.createdAt), /[0-9]/);

  const text = buildShareText(rec);
  assert.match(text, /《答案之書》/);
  assert.match(text, /此刻该等待吗？/);
  assert.match(text, /籤 · 柒/);
  assert.doesNotMatch(text, /注：/);

  const silentRec = createReadingRecord(ORACLE_ANSWERS[1], '', true, 1700000010000);
  assert.equal(silentRec.question, '静默之问');
  assert.match(buildShareText(silentRec), /所问：静默之问/);
});

test('getGanzhiDateInfo computes valid lunarPhaseIdx and astrolabe pointer angles', async () => {
  const { getGanzhiDateInfo } = await import('./oracle');
  const info = getGanzhiDateInfo(new Date(2026, 5, 21, 12, 0, 0).getTime());
  assert.ok(info.lunarPhaseIdx >= 0 && info.lunarPhaseIdx <= 11);
  assert.ok(info.hourBranchIdx >= 0 && info.hourBranchIdx <= 11);
  assert.ok(info.solarLongitudeDeg >= 85 && info.solarLongitudeDeg <= 95);
  assert.ok(info.branchDialAngleDeg >= 0 && info.branchDialAngleDeg < 360);
  assert.ok(info.secondSweepDeg >= 0 && info.secondSweepDeg < 360);
});

test('uppercase Gregorian tooltips and Ganzhi dropdown labels format accurately', async () => {
  const {
    formatUppercaseGregorianDate,
    formatUppercaseGregorianDateTime,
    formatDateByCalendar,
    formatGanzhiYearLabel,
    formatGanzhiMonthLabel,
    formatGanzhiDayLabel,
    getDaysInMonth,
  } = await import('./oracle');

  const ts = new Date(2026, 4, 15, 9, 5).getTime();
  assert.equal(formatUppercaseGregorianDate(ts), '贰零贰陆年伍月拾伍日');
  assert.equal(formatUppercaseGregorianDateTime(ts), '贰零贰陆年伍月拾伍日 09:05');
  assert.equal(formatDateByCalendar(ts, 'gregorian'), '贰零贰陆年伍月拾伍日 09:05');
  assert.doesNotMatch(formatDateByCalendar(ts, 'ganzhi'), /[0-9]/);
  assert.match(formatGanzhiYearLabel(2026), /丙午年（贰零贰陆年）/);
  assert.match(formatGanzhiMonthLabel(2026, 5), /月（伍月）/);
  assert.match(formatGanzhiDayLabel(2026, 5, 15), /日（拾伍日）/);
  assert.equal(getDaysInMonth(2024, 2), 29);
  assert.equal(getDaysInMonth(2026, 2), 28);
});

test('pickRandomQuestion selects from PRESET_QUESTIONS and avoids current question', async () => {
  const { PRESET_QUESTIONS, pickRandomQuestion } = await import('./oracle');
  assert.ok(PRESET_QUESTIONS.length >= 6);
  const first = PRESET_QUESTIONS[0];
  const picked = pickRandomQuestion(first, () => 0);
  assert.notEqual(picked, first);
  assert.equal(picked, PRESET_QUESTIONS[1]);
});

test('computePatinaLevel scales monotonically within [0, 1]', async () => {
  const { computePatinaLevel } = await import('./oracle');
  assert.equal(computePatinaLevel(0), 0);
  const p10 = computePatinaLevel(10);
  const p50 = computePatinaLevel(50);
  const p200 = computePatinaLevel(200);
  assert.ok(p10 > 0 && p10 < p50 && p50 < p200 && p200 <= 1);
});

test('detectTopicChapter and soft-weighted pickOracleAnswer favor matching chapter gently', async () => {
  const { detectTopicChapter } = await import('./oracle');
  assert.equal(detectTopicChapter('这段感情还要不要复合？'), 'bond');
  assert.equal(detectTopicChapter('今年适合跳槽换工作吗？'), 'journey');
  assert.equal(detectTopicChapter('还要等待多久才有转机？'), 'timing');
  assert.equal(detectTopicChapter(''), null);

  let boostedHits = 0;
  const total = 600;
  for (let i = 0; i < total; i += 1) {
    const picked = pickOracleAnswer(ORACLE_ANSWERS, {
      questionText: '这段感情他还在乎我吗？',
      randomFn: () => (i + 0.5) / total,
    });
    if (picked.chapterId === 'bond') boostedHits += 1;
  }
  const baseShare =
    ORACLE_ANSWERS.filter((a) => a.chapterId === 'bond').length / ORACLE_ANSWERS.length;
  assert.ok(boostedHits / total > baseShare * 1.45);
  assert.ok(boostedHits / total < 1);
});

test('OMEN_CATALOG_GROUPS lists all 176 unique omens with zero duplicates or omissions', async () => {
  const { OMEN_CATALOG_GROUPS } = await import('../data/omenCatalog');
  const { BOOK_PLATES } = await import('./plates');
  const listed = OMEN_CATALOG_GROUPS.flatMap((g) => g.items);
  const listedSet = new Set(listed);
  const actualSet = new Set(ORACLE_ANSWERS.map((a) => a.omen));

  assert.equal(listed.length, listedSet.size, 'Catalog should not contain duplicate omens');
  assert.equal(listedSet.size, actualSet.size, 'Catalog count should match unique corpus omens');
  for (const omen of actualSet) {
    assert.ok(listedSet.has(omen), `Missing omen from catalog: ${omen}`);
  }
  for (const plate of BOOK_PLATES) {
    assert.ok(plate.title.length >= 3 && plate.title.length <= 10);
  }
});

test('formatNoteTimestamp and buildShareText include full Ganzhi year-month-day-hour note time', async () => {
  const { formatNoteTimestamp } = await import('./oracle');
  const readingTime = new Date(2026, 11, 29, 9, 5).getTime();
  const sameYearNote = new Date(2026, 11, 30, 14, 20).getTime();
  const nextYearNote = new Date(2027, 2, 10, 10, 0).getTime();

  const sameYearText = formatNoteTimestamp(sameYearNote, readingTime);
  const nextYearText = formatNoteTimestamp(nextYearNote, readingTime);
  assert.match(sameYearText, /^丙午年 /);
  assert.match(nextYearText, /^丁未年 /);

  const rec = {
    ...createReadingRecord(ORACLE_ANSWERS[0], '要等吗？', false, readingTime),
    note: '后来果然如此',
    noteUpdatedAt: sameYearNote,
  };
  const shared = buildShareText(rec);
  assert.match(shared, /注：后来果然如此（丙午年 .+ 记）/);
});

test('buildPageShareUrl generates clean ?page links across root and subpaths', async () => {
  const { buildPageShareUrl } = await import('./oracle');
  assert.equal(
    buildPageShareUrl('https://example.com/', 174),
    'https://example.com/?page=174',
  );
  assert.equal(
    buildPageShareUrl('https://user.github.io/Book_of_Ans/?page=12&utm=abc#section', 42),
    'https://user.github.io/Book_of_Ans/?page=42',
  );
  assert.equal(buildPageShareUrl('https://example.com/', 0), 'https://example.com/?page=1');
});

test('getSameQuestionSeries returns chronologically sorted matches and buildTimelineShareText formats echo timeline', async () => {
  const { getSameQuestionSeries, buildTimelineShareText } = await import('./oracle');
  const q = '这次转身是对的吗？';
  const rLate = createReadingRecord(ORACLE_ANSWERS[5], q, false, new Date(2026, 6, 5, 20, 0).getTime());
  const rEarly = {
    ...createReadingRecord(ORACLE_ANSWERS[2], `  ${q} `, false, new Date(2026, 6, 1, 9, 0).getTime()),
    note: '当时还有些犹豫',
  };
  const rOther = createReadingRecord(ORACLE_ANSWERS[8], '另一个问题？', false, new Date(2026, 6, 3, 14, 0).getTime());
  const rSilent = createReadingRecord(ORACLE_ANSWERS[9], '', true, new Date(2026, 6, 4, 14, 0).getTime());

  const series = getSameQuestionSeries([rLate, rOther, rEarly, rSilent], rLate);
  assert.equal(series.length, 2);
  assert.equal(series[0].id, rEarly.id);
  assert.equal(series[1].id, rLate.id);

  assert.equal(getSameQuestionSeries([rSilent, rLate], rSilent).length, 1);

  const fullText = buildTimelineShareText(series);
  assert.match(fullText, /《答案之書 · 同问时间线》/);
  assert.match(fullText, /所问：这次转身是对的吗？/);
  assert.match(fullText, /共 贰 次回响/);
  assert.match(fullText, /注：当时还有些犹豫/);

  const maskedText = buildTimelineShareText(series, { hideQuestion: true, hideTime: true });
  assert.doesNotMatch(maskedText, /这次转身是对的吗？/);
  assert.doesNotMatch(maskedText, /丙午年/);

  const noNoteTimeline = buildTimelineShareText(series, { showNote: false });
  assert.doesNotMatch(noNoteTimeline, /注：当时还有些犹豫/);

  const noNoteSingle = buildShareText(rEarly, { showNote: false });
  assert.doesNotMatch(noNoteSingle, /注：当时还有些犹豫/);
  const withNoteSingle = buildShareText(rEarly, { showNote: true });
  assert.match(withNoteSingle, /注：当时还有些犹豫/);
});

test('getSameQuestionSeries keeps resolved threads independent from new asks and later resolved threads', async () => {
  const { getQuestionThreadKey, getSameQuestionSeries } = await import('./oracle');
  const q = '我应该主动迈出第一步吗？';
  const r1: ReadingRecord = {
    ...createReadingRecord(ORACLE_ANSWERS[1], q, false, new Date(2026, 6, 1, 9, 0).getTime()),
    resolved: true,
    resolvedAt: new Date(2026, 6, 2, 10, 0).getTime(),
    resolvedGroupId: 'res-group-1',
  };
  const r2: ReadingRecord = {
    ...createReadingRecord(ORACLE_ANSWERS[2], q, false, new Date(2026, 6, 2, 9, 0).getTime()),
    resolved: true,
    resolvedAt: new Date(2026, 6, 2, 10, 0).getTime(),
    resolvedGroupId: 'res-group-1',
  };
  const r3Open = createReadingRecord(ORACLE_ANSWERS[3], q, false, new Date(2026, 6, 5, 9, 0).getTime());
  const r4Resolved2: ReadingRecord = {
    ...createReadingRecord(ORACLE_ANSWERS[4], q, false, new Date(2026, 6, 8, 9, 0).getTime()),
    resolved: true,
    resolvedAt: new Date(2026, 6, 9, 10, 0).getTime(),
    resolvedGroupId: 'res-group-2',
  };
  const all = [r4Resolved2, r3Open, r2, r1];

  assert.notEqual(getQuestionThreadKey(r1), getQuestionThreadKey(r3Open));
  assert.notEqual(getQuestionThreadKey(r1), getQuestionThreadKey(r4Resolved2));
  assert.deepEqual(
    getSameQuestionSeries(all, r1).map((r) => r.id),
    [r1.id, r2.id],
  );
  assert.deepEqual(
    getSameQuestionSeries(all, r3Open).map((r) => r.id),
    [r3Open.id],
  );
  assert.deepEqual(
    getSameQuestionSeries(all, r4Resolved2).map((r) => r.id),
    [r4Resolved2.id],
  );
});

test('buildShareText and buildTimelineShareText honor showStatus option for bookmark and resolved state', async () => {
  const { buildTimelineShareText } = await import('./oracle');
  const resolvedAt = new Date(2026, 7, 2, 10, 0).getTime();
  const rec: ReadingRecord = {
    ...createReadingRecord(ORACLE_ANSWERS[4], '该去海边吗？', false, new Date(2026, 7, 1, 9, 0).getTime()),
    isFavorite: true,
    resolved: true,
    resolvedAt,
  };

  const withoutStatus = buildShareText(rec, { showStatus: false });
  assert.doesNotMatch(withoutStatus, /书签/);
  assert.doesNotMatch(withoutStatus, /已解决/);

  const withStatus = buildShareText(rec, { showStatus: true });
  assert.match(withStatus, /已加书签/);
  assert.match(withStatus, /已解决/);

  const withStatusNoTime = buildShareText(rec, { showStatus: true, hideTime: true });
  assert.match(withStatusNoTime, /已解决/);
  assert.doesNotMatch(withStatusNoTime, /丙午年/);

  const timelineWithoutStatus = buildTimelineShareText([rec], { showStatus: false });
  assert.doesNotMatch(timelineWithoutStatus, /书签/);
  assert.doesNotMatch(timelineWithoutStatus, /已解决/);

  const timelineWithStatus = buildTimelineShareText([rec], { showStatus: true });
  assert.match(timelineWithStatus, /书签/);
  assert.match(timelineWithStatus, /已解决/);
});

test('shared link Chinese question encoding/decoding and resolve eligibility rules', async () => {
  const {
    buildPageShareUrl,
    canResolveRecord,
    canShareQuestionInLink,
    parseSharedLinkParams,
    SHARED_PLACEHOLDER_QUESTION,
  } = await import('./oracle');

  const q = '我应该主动迈出第一步吗？（50%机会）';
  const encodedUrl = buildPageShareUrl('https://user.github.io/Book_of_Ans/?old=1#top', 42, q);
  assert.ok(encodedUrl.includes('page=42'));
  assert.ok(encodedUrl.includes('q='));
  const parsed = parseSharedLinkParams(new URL(encodedUrl).search);
  assert.equal(parsed.page, 42);
  assert.equal(parsed.question, q);

  // Silent questions & placeholders are never embedded into shared ?q= params
  const silentUrl = buildPageShareUrl('https://example.com/', 12, '静默之问');
  assert.equal(silentUrl, 'https://example.com/?page=12');
  const placeholderUrl = buildPageShareUrl('https://example.com/', 12, SHARED_PLACEHOLDER_QUESTION);
  assert.equal(placeholderUrl, 'https://example.com/?page=12');

  // Malformed percent-encoding / broken UTF-8 must safely fail to null question while keeping page
  assert.deepEqual(parseSharedLinkParams('?page=88&q=%E0%A4%A'), { page: 88, question: null });
  assert.deepEqual(parseSharedLinkParams('?page=88&q=%ZZ%FF'), { page: 88, question: null });
  assert.deepEqual(parseSharedLinkParams('?page=88&q='), { page: 88, question: null });
  assert.deepEqual(parseSharedLinkParams('?page=88'), { page: 88, question: null });

  // Silent questions CAN be resolved; un-parameterized 同阅此页 placeholder CANNOT
  const explicitRec = createReadingRecord(ORACLE_ANSWERS[0], q, false);
  const silentRec = createReadingRecord(ORACLE_ANSWERS[1], '', true);
  const placeholderRec = createReadingRecord(ORACLE_ANSWERS[2], SHARED_PLACEHOLDER_QUESTION, false);

  assert.equal(canResolveRecord(explicitRec), true);
  assert.equal(canResolveRecord(silentRec), true);
  assert.equal(canResolveRecord(placeholderRec), false);

  assert.equal(canShareQuestionInLink(explicitRec), true);
  assert.equal(canShareQuestionInLink(silentRec), false);
  assert.equal(canShareQuestionInLink(placeholderRec), false);
});

test('resolveSharedDeepLinkRecord persists new QR reads, deduplicates refreshes, and preserves same-tab reads', async () => {
  const {
    canResolveRecord,
    resolveSharedDeepLinkRecord,
    SHARED_PLACEHOLDER_QUESTION,
  } = await import('./oracle');

  const answer42 = ORACLE_ANSWERS.find((a) => a.page === 42)!;
  const answer88 = ORACLE_ANSWERS.find((a) => a.page === 88)!;

  // 1. Fresh scan of ?page=42&q=中文问题 -> creates new resolvable record to persist
  const firstScan = resolveSharedDeepLinkRecord({
    page: 42,
    question: '我该出发吗？',
    history: [],
    matchedAnswer: answer42,
    nowMs: 1700000000000,
    plateIndex: 2,
  });
  assert.equal(firstScan.isNew, true);
  assert.equal(firstScan.record.page, 42);
  assert.equal(firstScan.record.question, '我该出发吗？');
  assert.equal(canResolveRecord(firstScan.record), true);

  // 2. Refresh / revisit with same ?page=42&q=中文问题 -> reuses existing record, zero duplicates
  const refreshSame = resolveSharedDeepLinkRecord({
    page: 42,
    question: '我该出发吗？',
    history: [firstScan.record],
    matchedAnswer: answer42,
  });
  assert.equal(refreshSame.isNew, false);
  assert.equal(refreshSame.record.id, firstScan.record.id);

  // 3. Fresh scan of un-parameterized ?page=88 -> saves 同阅此页 record (not resolvable), dedupes on refresh
  const firstPlaceholder = resolveSharedDeepLinkRecord({
    page: 88,
    question: null,
    history: [firstScan.record],
    matchedAnswer: answer88,
    nowMs: 1700000001000,
  });
  assert.equal(firstPlaceholder.isNew, true);
  assert.equal(firstPlaceholder.record.question, SHARED_PLACEHOLDER_QUESTION);
  assert.equal(canResolveRecord(firstPlaceholder.record), false);

  const refreshPlaceholder = resolveSharedDeepLinkRecord({
    page: 88,
    question: null,
    history: [firstPlaceholder.record, firstScan.record],
    matchedAnswer: answer88,
  });
  assert.equal(refreshPlaceholder.isNew, false);
  assert.equal(refreshPlaceholder.record.id, firstPlaceholder.record.id);

  // 4. Same-tab F5 reload of an active 静默之问 on ?page=42 (no &q=) restores exact active record
  const silentActive = createReadingRecord(answer42, '', true, 1700000002000);
  const reloadedSilent = resolveSharedDeepLinkRecord({
    page: 42,
    question: null,
    history: [silentActive, firstScan.record],
    sessionActiveRecordId: silentActive.id,
    matchedAnswer: answer42,
  });
  assert.equal(reloadedSilent.isNew, false);
  assert.equal(reloadedSilent.record.id, silentActive.id);
  assert.equal(reloadedSilent.record.isSilentQuestion, true);
});


test('ORACLE_ANSWERS maps every Chinese answer to its English original edition text', () => {
  assert.equal(Object.keys(ORACLE_ANSWER_BY_ID).length, ORACLE_ANSWERS.length);

  for (const item of ORACLE_ANSWERS) {
    assert.equal(ORACLE_ANSWER_BY_ID[item.id], item);
    assert.equal(typeof item.original, 'string');
    assert.ok(item.original.trim().length > 0, `${item.id} should carry English original text`);
    assert.equal(item.original, item.original.trim());
    assert.equal(/[\u3400-\u9fff]/.test(item.original), false, `${item.id} original should not contain CJK`);
    assert.equal(/[^\x20-\x7E]/.test(item.original), false, `${item.id} original has unexpected characters`);
    assert.equal(item.original.includes('  '), false, `${item.id} original has doubled spaces`);
    assert.equal(item.original, item.original.toUpperCase(), `${item.id} original should match uppercase print`);
  }

  const byId = (id: string) => ORACLE_ANSWER_BY_ID[id];
  assert.equal(byId('p007').original, 'YOUR ACTIONS WILL IMPROVE THINGS');
  assert.equal(byId('p131').original, 'TAKE MORE TIME TO DECIDE');
  assert.equal(byId('p145').original, 'YES');
  assert.equal(byId('p165').original, "YOU'LL REGRET IT");
  assert.equal(byId('p354').original, "NOT IF YOU'RE ALONE");
});

test('createReadingRecord carries the English original alongside the Chinese answer', () => {
  const answer = ORACLE_ANSWERS.find((item) => item.page === 7);
  assert.ok(answer);
  const record = createReadingRecord(answer, '明天会更好吗？', false, 1700000000000);
  assert.equal(record.original, answer.original);
  assert.equal(record.original, 'YOUR ACTIONS WILL IMPROVE THINGS');
});
