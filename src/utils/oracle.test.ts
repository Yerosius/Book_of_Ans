import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, ORACLE_ANSWERS } from '../data/answers';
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

test('toChineseUppercaseNumber formats single, teen, tens, zero-middle, and 3-digit numbers accurately', () => {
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

test('ORACLE_ANSWERS has 176 deduplicated entries across all 6 chapters with unique ids and pages', () => {
  const ids = new Set(ORACLE_ANSWERS.map((a) => a.id));
  const pages = new Set(ORACLE_ANSWERS.map((a) => a.page));
  const answers = new Set(ORACLE_ANSWERS.map((a) => a.answer.trim()));

  assert.equal(ORACLE_ANSWERS.length, 176);
  assert.equal(ids.size, ORACLE_ANSWERS.length);
  assert.equal(pages.size, ORACLE_ANSWERS.length);
  assert.equal(answers.size, ORACLE_ANSWERS.length);

  for (let i = 1; i < ORACLE_ANSWERS.length; i += 1) {
    assert.ok(ORACLE_ANSWERS[i].page > ORACLE_ANSWERS[i - 1].page);
  }

  for (const ch of CHAPTERS) {
    const count = ORACLE_ANSWERS.filter((a) => a.chapterId === ch.id).length;
    assert.ok(count > 0, `Chapter ${ch.id} should not be empty`);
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

test('format helpers and share text produce 书 · uppercase numeral copy and TianGan-DiZhi time', () => {
  const rec = createReadingRecord(ORACLE_ANSWERS[0], '此刻该等待吗？', false, new Date(2026, 11, 29, 9, 5).getTime());
  const beforeLiChun = new Date(2026, 1, 3, 12, 0).getTime();
  const lateZiHour = new Date(2026, 11, 29, 23, 30).getTime();

  assert.equal(formatPageNumber(ORACLE_ANSWERS[0].page), '书 · 柒');
  assert.equal(formatPageNumber(17), '书 · 拾柒');
  assert.equal(formatChineseDate(rec.createdAt), '丙午年 庚子月 丁丑日 乙巳时');
  assert.equal(formatChineseDate(beforeLiChun), '乙巳年 己丑月 戊申日 戊午时');
  assert.equal(formatChineseDate(lateZiHour), '丙午年 庚子月 丁丑日 壬子时');
  assert.doesNotMatch(formatChineseDate(rec.createdAt), /[0-9]/);

  const text = buildShareText(rec);
  assert.match(text, /《答案之书》/);
  assert.match(text, /此刻该等待吗？/);
  assert.match(text, /书 · 柒/);
  assert.doesNotMatch(text, /注：/);
});
