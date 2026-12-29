import type { ChapterId, OracleAnswer, ReadingRecord } from '../types/oracle';

export const HISTORY_STORAGE_KEY = 'book_of_answers_history_v1';
export const MAX_QUESTION_LENGTH = 120;
export const MAX_HISTORY_RECORDS = 100;

const UPPERCASE_DIGITS = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];

/**
 * Converts a non-negative integer into traditional Chinese financial uppercase numerals
 * (壹, 贰, 叁...), e.g. 7 -> 柒, 17 -> 拾柒, 107 -> 壹佰零柒, 341 -> 叁佰肆拾壹.
 */
export function toChineseUppercaseNumber(num: number): string {
  const n = Math.max(0, Math.floor(num));
  if (n < 10) return UPPERCASE_DIGITS[n];
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const ones = n % 10;
    const tensPart = tens === 1 ? '拾' : `${UPPERCASE_DIGITS[tens]}拾`;
    const onesPart = ones === 0 ? '' : UPPERCASE_DIGITS[ones];
    return `${tensPart}${onesPart}`;
  }
  const hundreds = Math.floor(n / 100);
  const rem = n % 100;
  if (rem === 0) {
    return `${UPPERCASE_DIGITS[hundreds]}佰`;
  }
  const tens = Math.floor(rem / 10);
  const ones = rem % 10;
  if (tens === 0) {
    return `${UPPERCASE_DIGITS[hundreds]}佰零${UPPERCASE_DIGITS[ones]}`;
  }
  return `${UPPERCASE_DIGITS[hundreds]}佰${UPPERCASE_DIGITS[tens]}拾${ones === 0 ? '' : UPPERCASE_DIGITS[ones]}`;
}

export function toChineseUppercaseDigits(num: number): string {
  return Array.from(String(Math.max(0, Math.floor(num))))
    .map((ch) => UPPERCASE_DIGITS[Number(ch)] ?? ch)
    .join('');
}

export interface QuestionValidationResult {
  valid: boolean;
  trimmed: string;
  error: string | null;
}

export function validateQuestion(raw: string): QuestionValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      valid: false,
      trimmed: '',
      error: '请先写下心中所问，或点击“随机翻页”。',
    };
  }
  if (trimmed.length > MAX_QUESTION_LENGTH) {
    return {
      valid: false,
      trimmed,
      error: `问题请精简至 ${toChineseUppercaseNumber(MAX_QUESTION_LENGTH)} 字以内。`,
    };
  }
  return { valid: true, trimmed, error: null };
}

export interface PickOptions {
  chapterId?: ChapterId | null;
  excludeIds?: string[];
  randomFn?: () => number;
}

function defaultRandom(): number {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return arr[0] / 0x100000000;
  }
  return Math.random();
}

export function pickOracleAnswer(
  answers: OracleAnswer[],
  options: PickOptions = {},
): OracleAnswer {
  if (answers.length === 0) {
    throw new Error('Oracle corpus is empty');
  }
  const { chapterId = null, excludeIds = [], randomFn = defaultRandom } = options;

  const scoped = chapterId
    ? answers.filter((item) => item.chapterId === chapterId)
    : answers;
  const sourcePool = scoped.length > 0 ? scoped : answers;

  const excludeSet = new Set(excludeIds);
  const filtered = sourcePool.filter((item) => !excludeSet.has(item.id));
  const finalPool = filtered.length > 0 ? filtered : sourcePool;

  const rawRand = randomFn();
  const clamped = Math.min(Math.max(rawRand, 0), 0.9999999);
  const index = Math.floor(clamped * finalPool.length);
  return finalPool[index];
}

export function createReadingRecord(
  answer: OracleAnswer,
  question: string,
  isSilentQuestion: boolean,
  timestamp: number = Date.now(),
  plateIndex?: number,
): ReadingRecord {
  return {
    id: `${timestamp}-${answer.id}-${Math.floor(Math.random() * 10000)}`,
    question: isSilentQuestion ? '心中默念之问' : question.trim(),
    isSilentQuestion,
    answerId: answer.id,
    page: answer.page,
    chapterId: answer.chapterId,
    answer: answer.answer,
    note: answer.note,
    keyword: answer.keyword,
    omen: answer.omen,
    createdAt: timestamp,
    isFavorite: false,
    plateIndex,
  };
}

export function filterHistoryRecords(
  records: ReadingRecord[],
  query: string,
  favoritesOnly: boolean,
): ReadingRecord[] {
  const normalized = query.trim().toLowerCase();
  return records.filter((record) => {
    if (favoritesOnly && !record.isFavorite) {
      return false;
    }
    if (!normalized) {
      return true;
    }
    const pageUpper = toChineseUppercaseNumber(record.page).toLowerCase();
    return (
      record.question.toLowerCase().includes(normalized) ||
      record.answer.toLowerCase().includes(normalized) ||
      record.note.toLowerCase().includes(normalized) ||
      record.keyword.toLowerCase().includes(normalized) ||
      String(record.page).includes(normalized) ||
      pageUpper.includes(normalized)
    );
  });
}

export function formatChineseDate(timestamp: number): string {
  const date = new Date(timestamp);
  const year = toChineseUppercaseDigits(date.getFullYear());
  const month = toChineseUppercaseNumber(date.getMonth() + 1);
  const day = toChineseUppercaseNumber(date.getDate());
  const hourNum = date.getHours();
  const minuteNum = date.getMinutes();
  const hourStr = `${toChineseUppercaseNumber(hourNum)}时`;
  const minuteStr =
    minuteNum === 0
      ? '整'
      : minuteNum < 10
        ? `零${toChineseUppercaseNumber(minuteNum)}分`
        : `${toChineseUppercaseNumber(minuteNum)}分`;
  return `${year}年${month}月${day}日 ${hourStr}${minuteStr}`;
}

export function formatPageNumber(page: number): string {
  return `书 · ${toChineseUppercaseNumber(page > 0 ? page : 1)}`;
}

export function formatRecordPageLabel(record: Pick<ReadingRecord, 'page'>): string {
  return formatPageNumber(record.page);
}

export function buildShareText(record: ReadingRecord): string {
  const qLine = record.isSilentQuestion
    ? '所问：心中默念之问'
    : `所问：${record.question}`;
  const lines = [
    '《答案之书》',
    qLine,
    '',
    `「${record.answer}」`,
  ];
  if (record.note) {
    lines.push(`注：${record.note}`);
  }
  lines.push(
    '',
    `— ${formatRecordPageLabel(record)} · ${record.keyword} · ${record.omen}`,
  );
  return lines.join('\n');
}

export function loadHistoryFromStorage(storage: Pick<Storage, 'getItem'>): ReadingRecord[] {
  try {
    const raw = storage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ReadingRecord =>
          item &&
          typeof item.id === 'string' &&
          typeof item.answer === 'string' &&
          typeof item.page === 'number',
      )
      .map((item) => ({
        ...item,
        page: item.page > 0 ? item.page : 174,
      }));
  } catch {
    return [];
  }
}

export function saveHistoryToStorage(
  storage: Pick<Storage, 'setItem'>,
  records: ReadingRecord[],
): void {
  try {
    const trimmed = records.slice(0, MAX_HISTORY_RECORDS);
    storage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or private-browsing failures silently
  }
}
