import type { ChapterId, OracleAnswer, ReadingRecord } from '../types/oracle';

export const HISTORY_STORAGE_KEY = 'book_of_answers_history_v1';
export const USAGE_COUNT_STORAGE_KEY = 'book_of_answers_usage_v1';
export const ACTIVE_RECORD_ID_SESSION_KEY = 'book_of_answers_active_record_id_v1';
export const MAX_QUESTION_LENGTH = 120;
export const MAX_HISTORY_RECORDS = Number.MAX_SAFE_INTEGER;

export function computePatinaLevel(usageCount: number): number {
  const safe = Math.max(0, Math.floor(usageCount));
  if (safe === 0) return 0;
  return Math.min(1, Number((1 - Math.exp(-safe / 42)).toFixed(4)));
}

export function loadUsageCountFromStorage(
  storage: Pick<Storage, 'getItem'>,
  fallbackCount: number = 0,
): number {
  try {
    const raw = storage.getItem(USAGE_COUNT_STORAGE_KEY);
    if (raw === null) return Math.max(0, Math.floor(fallbackCount));
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return Math.max(0, Math.floor(fallbackCount));
    }
    return Math.max(parsed, Math.floor(fallbackCount));
  } catch {
    return Math.max(0, Math.floor(fallbackCount));
  }
}

export function saveUsageCountToStorage(
  storage: Pick<Storage, 'setItem'>,
  count: number,
): void {
  try {
    storage.setItem(USAGE_COUNT_STORAGE_KEY, String(Math.max(0, Math.floor(count))));
  } catch {
    // Ignore storage failures
  }
}

export const PRESET_QUESTIONS: readonly string[] = [
  '我此刻应该继续坚持吗？',
  '现在是做出改变的好时机吗？',
  '我应该主动迈出第一步吗？',
  '如果遵从直觉，我会后悔吗？',
  '这份机会值得我全力以赴吗？',
  '那件放不下的事，还要等下去吗？',
  '眼前困扰我的难题会有转机吗？',
  '我应该接受这个新的选择吗？',
  '这段关系还有重新开始的可能吗？',
  '对方此刻的想法和我一样吗？',
  '我该如何放下眼前的焦虑？',
  '接下来我最该专注于什么？',
];

export function pickRandomQuestion(
  current: string = '',
  randomFn: () => number = defaultRandom,
): string {
  const normalized = current.trim();
  const candidates = PRESET_QUESTIONS.filter((item) => item !== normalized);
  const pool = candidates.length > 0 ? candidates : PRESET_QUESTIONS;
  const clamped = Math.min(Math.max(randomFn(), 0), 0.9999999);
  return pool[Math.floor(clamped * pool.length)];
}

const UPPERCASE_DIGITS = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];

function formatUppercaseUnder10000(n: number): string {
  if (n < 10) return UPPERCASE_DIGITS[n];
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const ones = n % 10;
    const tensPart = tens === 1 ? '拾' : `${UPPERCASE_DIGITS[tens]}拾`;
    const onesPart = ones === 0 ? '' : UPPERCASE_DIGITS[ones];
    return `${tensPart}${onesPart}`;
  }
  if (n < 1000) {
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
  const thousands = Math.floor(n / 1000);
  const rem = n % 1000;
  if (rem === 0) {
    return `${UPPERCASE_DIGITS[thousands]}仟`;
  }
  if (rem < 100) {
    return `${UPPERCASE_DIGITS[thousands]}仟零${formatUppercaseUnder10000(rem)}`;
  }
  return `${UPPERCASE_DIGITS[thousands]}仟${formatUppercaseUnder10000(rem)}`;
}

/**
 * Converts a non-negative integer into traditional Chinese financial uppercase numerals
 * (壹, 贰, 叁...), e.g. 7 -> 柒, 17 -> 拾柒, 107 -> 壹佰零柒, 1234 -> 壹仟贰佰叁拾肆.
 */
export function toChineseUppercaseNumber(num: number): string {
  const n = Math.max(0, Math.floor(num));
  if (n < 10000) {
    return formatUppercaseUnder10000(n);
  }
  const wan = Math.floor(n / 10000);
  const rem = n % 10000;
  const wanStr =
    wan < 10000 ? formatUppercaseUnder10000(wan) : toChineseUppercaseNumber(wan);
  if (rem === 0) {
    return `${wanStr}万`;
  }
  if (rem < 1000) {
    return `${wanStr}万零${formatUppercaseUnder10000(rem)}`;
  }
  return `${wanStr}万${formatUppercaseUnder10000(rem)}`;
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

const TOPIC_KEYWORDS: ReadonlyArray<{ chapterId: ChapterId; pattern: RegExp }> = [
  {
    chapterId: 'bond',
    pattern: /他|她|爱|喜欢|关系|感情|分手|复合|朋友|家人|伴侣|婚姻|恋爱|相处|想念|原谅|信任|联系|回复|在乎/,
  },
  {
    chapterId: 'letting',
    pattern: /放下|放弃|离开|结束|舍得|执念|后悔|过去|遗憾|忘记|割舍|止损|失去|得失|解脱|放不下/,
  },
  {
    chapterId: 'timing',
    pattern: /何时|什么时候|多久|等待|再等|现在|时机|机会|转机|今年|明年|明天|迟|早|赶得上|来得及|耐心/,
  },
  {
    chapterId: 'journey',
    pattern: /工作|辞职|跳槽|转行|创业|钱|财富|收入|投资|搬家|出国|旅行|远行|考试|升学|机遇|城市|新方向|搬/,
  },
  {
    chapterId: 'choice',
    pattern: /应该|该不该|要不要|选择|决定|答应|接受|拒绝|主动|表白|坚持|去做|买|签|还是|选哪个/,
  },
  {
    chapterId: 'reflection',
    pattern: /焦虑|迷茫|意义|为什么|自己|内心|开心|害怕|担心|压力|孤独|状态|专注|成长|直觉|真假|冷静/,
  },
];

export function detectTopicChapter(questionText: string): ChapterId | null {
  const normalized = questionText.trim();
  if (!normalized) return null;
  let bestChapter: ChapterId | null = null;
  let bestHits = 0;
  for (const entry of TOPIC_KEYWORDS) {
    const matches = normalized.match(new RegExp(entry.pattern.source, 'g'));
    const count = matches ? matches.length : 0;
    if (count > bestHits) {
      bestHits = count;
      bestChapter = entry.chapterId;
    }
  }
  return bestChapter;
}

export interface PickOptions {
  chapterId?: ChapterId | null;
  excludeIds?: string[];
  questionText?: string;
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
  const {
    chapterId = null,
    excludeIds = [],
    questionText = '',
    randomFn = defaultRandom,
  } = options;

  const scoped = chapterId
    ? answers.filter((item) => item.chapterId === chapterId)
    : answers;
  const sourcePool = scoped.length > 0 ? scoped : answers;

  const excludeSet = new Set(excludeIds);
  const filtered = sourcePool.filter((item) => !excludeSet.has(item.id));
  const finalPool = filtered.length > 0 ? filtered : sourcePool;

  const rawRand = randomFn();
  const clamped = Math.min(Math.max(rawRand, 0), 0.9999999);

  // Light soft-weighting when no explicit chapter is selected so the book gently "hears" the question
  const boostedChapter = !chapterId && questionText ? detectTopicChapter(questionText) : null;
  if (boostedChapter && finalPool.some((item) => item.chapterId === boostedChapter)) {
    let totalWeight = 0;
    for (const item of finalPool) {
      totalWeight += item.chapterId === boostedChapter ? 2 : 1;
    }
    let threshold = clamped * totalWeight;
    for (const item of finalPool) {
      threshold -= item.chapterId === boostedChapter ? 2 : 1;
      if (threshold < 0) return item;
    }
    return finalPool[finalPool.length - 1];
  }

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
    question: isSilentQuestion ? '静默之问' : question.trim(),
    isSilentQuestion,
    answerId: answer.id,
    page: answer.page,
    chapterId: answer.chapterId,
    answer: answer.answer,
    original: answer.original,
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
  resolvedOnly: boolean = false,
): ReadingRecord[] {
  const normalized = query.trim().toLowerCase();
  return records.filter((record) => {
    if (favoritesOnly && !record.isFavorite) {
      return false;
    }
    if (resolvedOnly && !record.resolved) {
      return false;
    }
    if (!normalized) {
      return true;
    }
    const pageUpper = toChineseUppercaseNumber(record.page).toLowerCase();
    return (
      (record.question ?? '').toLowerCase().includes(normalized) ||
      (record.answer ?? '').toLowerCase().includes(normalized) ||
      (record.note ?? '').toLowerCase().includes(normalized) ||
      (record.keyword ?? '').toLowerCase().includes(normalized) ||
      String(record.page).includes(normalized) ||
      pageUpper.includes(normalized)
    );
  });
}

const HEAVENLY_STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const EARTHLY_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function getSolarDialAngles(date: Date): {
  solarLongitudeDeg: number;
  branchDialAngleDeg: number;
  secondSweepDeg: number;
} {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const n = jd - 2451545.0;
  const meanLongitude = normalizeDeg(280.46 + 0.9856474 * n);
  const meanAnomalyRad = (normalizeDeg(357.528 + 0.9856003 * n) * Math.PI) / 180;
  const solarLongitudeDeg = normalizeDeg(
    meanLongitude +
      1.915 * Math.sin(meanAnomalyRad) +
      0.02 * Math.sin(2 * meanAnomalyRad),
  );

  // Equation of time correction so pointer aligns smoothly with apparent solar time on the 12-branch dial
  const obliquityRad = ((23.439 - 0.0000004 * n) * Math.PI) / 180;
  const lonRad = (solarLongitudeDeg * Math.PI) / 180;
  const raDeg = normalizeDeg(
    (Math.atan2(Math.cos(obliquityRad) * Math.sin(lonRad), Math.cos(lonRad)) * 180) /
      Math.PI,
  );
  let eotDeg = normalizeDeg(meanLongitude - raDeg);
  if (eotDeg >= 180) eotDeg -= 360;
  const eotMin = eotDeg * 4;

  const localMinutes =
    date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  const trueSolarMinutes = ((localMinutes + eotMin) % 1440 + 1440) % 1440;
  const branchDialAngleDeg = normalizeDeg(((trueSolarMinutes + 60) / 1440) * 360);
  const secondSweepDeg = normalizeDeg(
    ((date.getSeconds() + date.getMilliseconds() / 1000) / 60) * 360,
  );

  return { solarLongitudeDeg, branchDialAngleDeg, secondSweepDeg };
}

function getLunarPhaseIdx(date: Date): number {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const synodicMonth = 29.530588853;
  const moonAge = (((jd - 2451550.1) % synodicMonth) + synodicMonth) % synodicMonth;
  return Math.round((moonAge / synodicMonth) * 12) % 12;
}

export interface GanzhiDateInfo {
  yearStr: string;
  monthStr: string;
  dayStr: string;
  hourStr: string;
  hourBranchIdx: number;
  lunarPhaseIdx: number;
  solarLongitudeDeg: number;
  branchDialAngleDeg: number;
  secondSweepDeg: number;
  fullText: string;
}

export function getGanzhiDateInfo(timestamp: number): GanzhiDateInfo {
  const date = new Date(timestamp);
  const angles = getSolarDialAngles(date);
  const lon = angles.solarLongitudeDeg;
  const gregYear = date.getFullYear();
  const gregMonth = date.getMonth() + 1;

  // Metaphysical Sexagenary Year transitions at LiChun (315 deg solar longitude)
  const ganzhiYear = gregMonth <= 2 && lon >= 270 && lon < 315 ? gregYear - 1 : gregYear;
  const yearStemIdx = (((ganzhiYear - 4) % 10) + 10) % 10;
  const yearBranchIdx = (((ganzhiYear - 4) % 12) + 12) % 12;

  // Solar Month Pillar via 12 Jie solar terms + WuHuDun (五虎遁)
  const shiftedLon = ((lon - 315) + 360) % 360;
  const solarMonthIdx = Math.floor(shiftedLon / 30);
  const monthBranchIdx = (2 + solarMonthIdx) % 12;
  const monthStemIdx = ((yearStemIdx % 5) * 2 + 2 + solarMonthIdx) % 10;

  // Day Pillar anchored to 2000-01-01 = 戊午 (stem 4, branch 6)
  const utcDays = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000,
  );
  const refDays = Math.floor(Date.UTC(2000, 0, 1) / 86400000);
  const dayDiff = utcDays - refDays;
  const dayStemIdx = (((4 + dayDiff) % 10) + 10) % 10;
  const dayBranchIdx = (((6 + dayDiff) % 12) + 12) % 12;

  // Hour Pillar via 12 Earthly Branch double-hours + WuShuDun (五鼠遁)
  const hour = date.getHours();
  const hourBranchIdx = Math.floor((hour + 1) / 2) % 12;
  const wuShuDayStem = hour === 23 ? (dayStemIdx + 1) % 10 : dayStemIdx;
  const hourStemIdx = ((wuShuDayStem % 5) * 2 + hourBranchIdx) % 10;

  const yearStr = `${HEAVENLY_STEMS[yearStemIdx]}${EARTHLY_BRANCHES[yearBranchIdx]}年`;
  const monthStr = `${HEAVENLY_STEMS[monthStemIdx]}${EARTHLY_BRANCHES[monthBranchIdx]}月`;
  const dayStr = `${HEAVENLY_STEMS[dayStemIdx]}${EARTHLY_BRANCHES[dayBranchIdx]}日`;
  const hourStr = `${HEAVENLY_STEMS[hourStemIdx]}${EARTHLY_BRANCHES[hourBranchIdx]}时`;

  return {
    yearStr,
    monthStr,
    dayStr,
    hourStr,
    hourBranchIdx,
    lunarPhaseIdx: getLunarPhaseIdx(date),
    solarLongitudeDeg: angles.solarLongitudeDeg,
    branchDialAngleDeg: angles.branchDialAngleDeg,
    secondSweepDeg: angles.secondSweepDeg,
    fullText: `${yearStr} ${monthStr} ${dayStr} ${hourStr}`,
  };
}

export function formatChineseDate(timestamp: number): string {
  return getGanzhiDateInfo(timestamp).fullText;
}

/**
 * Formats the full Ganzhi timestamp (year, month, day, hour) for marginalia notes.
 */
export function formatNoteTimestamp(
  noteUpdatedAt: number,
  _readingCreatedAt?: number,
): string {
  return getGanzhiDateInfo(noteUpdatedAt).fullText;
}

export type CalendarDateFormat = 'ganzhi' | 'gregorian';

export const CALENDAR_FORMAT_STORAGE_KEY = 'book_of_answers_calendar_format_v1';

export function isValidCalendarDateFormat(value: unknown): value is CalendarDateFormat {
  return value === 'ganzhi' || value === 'gregorian';
}

export function getOppositeCalendarFormat(format: CalendarDateFormat): CalendarDateFormat {
  return format === 'ganzhi' ? 'gregorian' : 'ganzhi';
}

function padTwoDigits(num: number): string {
  return String(Math.max(0, Math.floor(num))).padStart(2, '0');
}

/**
 * Formats a timestamp as pure Ganzhi date without hour (e.g. `丙午年 辛丑月 庚辰日`).
 */
export function formatGanzhiDateOnly(timestamp: number): string {
  const { yearStr, monthStr, dayStr } = getGanzhiDateInfo(timestamp);
  return `${yearStr} ${monthStr} ${dayStr}`;
}

/**
 * Formats a timestamp as uppercase Chinese Gregorian date (e.g. `贰零贰陆年伍月拾伍日`).
 */
export function formatUppercaseGregorianDate(timestamp: number): string {
  const date = new Date(timestamp);
  const year = toChineseUppercaseDigits(date.getFullYear());
  const month = toChineseUppercaseNumber(date.getMonth() + 1);
  const day = toChineseUppercaseNumber(date.getDate());
  return `${year}年${month}月${day}日`;
}

/**
 * Formats a timestamp as uppercase Chinese Gregorian date with Arabic HH:MM time
 * (e.g. `贰零贰陆年伍月拾伍日 14:30`).
 */
export function formatUppercaseGregorianDateTime(timestamp: number): string {
  const date = new Date(timestamp);
  const hh = padTwoDigits(date.getHours());
  const mm = padTwoDigits(date.getMinutes());
  return `${formatUppercaseGregorianDate(timestamp)} ${hh}:${mm}`;
}

export function formatDateByCalendar(
  timestamp: number,
  format: CalendarDateFormat = 'ganzhi',
): string {
  return format === 'gregorian'
    ? formatUppercaseGregorianDateTime(timestamp)
    : formatChineseDate(timestamp);
}

/**
 * Formats a date-only string (no time component) in the requested calendar system.
 */
export function formatDateOnlyByCalendar(
  timestamp: number,
  format: CalendarDateFormat = 'ganzhi',
): string {
  return format === 'gregorian'
    ? formatUppercaseGregorianDate(timestamp)
    : formatGanzhiDateOnly(timestamp);
}

/**
 * Returns the hover tooltip timestamp in the OPPOSITE calendar format from the displayed one.
 */
export function formatDateTooltipByCalendar(
  timestamp: number,
  displayFormat: CalendarDateFormat = 'ganzhi',
): string {
  return formatDateByCalendar(timestamp, getOppositeCalendarFormat(displayFormat));
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function formatGanzhiYearLabel(
  year: number,
  month: number = 6,
  day: number = 15,
): string {
  const safeDay = Math.max(1, Math.min(day, getDaysInMonth(year, month)));
  const sampleMs = new Date(year, month - 1, safeDay, 12, 0, 0).getTime();
  const { yearStr } = getGanzhiDateInfo(sampleMs);
  return `${yearStr}（${toChineseUppercaseDigits(year)}年）`;
}

export function formatGanzhiMonthLabel(
  year: number,
  month: number,
  day: number = 15,
): string {
  const safeDay = Math.max(1, Math.min(day, getDaysInMonth(year, month)));
  const sampleMs = new Date(year, month - 1, safeDay, 12, 0, 0).getTime();
  const { monthStr } = getGanzhiDateInfo(sampleMs);
  return `${monthStr}（${toChineseUppercaseNumber(month)}月）`;
}

export function formatGanzhiDayLabel(year: number, month: number, day: number): string {
  const safeDay = Math.max(1, Math.min(day, getDaysInMonth(year, month)));
  const middayMs = new Date(year, month - 1, safeDay, 12, 0, 0).getTime();
  const { dayStr } = getGanzhiDateInfo(middayMs);
  return `${dayStr}（${toChineseUppercaseNumber(safeDay)}日）`;
}

export function formatIsoDateTooltip(
  isoDate: string,
  displayFormat: CalendarDateFormat = 'ganzhi',
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ts = new Date(year, month - 1, day, 12, 0, 0).getTime();
  return formatDateOnlyByCalendar(ts, getOppositeCalendarFormat(displayFormat));
}

export function formatPageNumber(page: number): string {
  return `籤 · ${toChineseUppercaseNumber(page > 0 ? page : 1)}`;
}

export function formatRecordPageLabel(record: Pick<ReadingRecord, 'page'>): string {
  return formatPageNumber(record.page);
}

export const SHARED_PLACEHOLDER_QUESTION = '同阅此页';
export const MAX_SHARED_QUESTION_LENGTH = 80;

/**
 * Returns true for any record that can be marked as resolved, including
 * 静默之问. Only the un-parameterized shared-page placeholder (`同阅此页`)
 * cannot be marked as resolved.
 */
export function canResolveRecord(
  record: Pick<ReadingRecord, 'question' | 'isSilentQuestion'> | null | undefined,
): boolean {
  if (!record) return false;
  if (record.isSilentQuestion) return true;
  const trimmed = record.question.trim();
  return trimmed.length > 0 && trimmed !== SHARED_PLACEHOLDER_QUESTION;
}

/**
 * Returns true only for concrete explicit questions suitable for thread
 * grouping and embedding inside a shared QR `?q=` query parameter.
 */
export function canShareQuestionInLink(
  record: Pick<ReadingRecord, 'question' | 'isSilentQuestion'> | null | undefined,
): boolean {
  if (!record || record.isSilentQuestion) return false;
  const trimmed = record.question.trim();
  return (
    trimmed.length > 0 &&
    trimmed !== '静默之问' &&
    trimmed !== SHARED_PLACEHOLDER_QUESTION
  );
}

function sanitizeSharedQuestion(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  // Reject replacement chars (from broken UTF-8 decoding) or control characters
  if (raw.includes('\uFFFD') || /[\u0000-\u001F\u007F]/.test(raw)) {
    return null;
  }
  const trimmed = raw.trim().slice(0, MAX_SHARED_QUESTION_LENGTH);
  if (!trimmed || trimmed === '静默之问' || trimmed === SHARED_PLACEHOLDER_QUESTION) {
    return null;
  }
  return trimmed;
}

/**
 * Safely parses `page` and optional UTF-8 `q` (shared question) from a URL
 * query string. Malformed percent-encoding or invalid UTF-8 in `q` yields
 * `question: null` instead of throwing or emitting replacement characters.
 */
export function parseSharedLinkParams(search: string): {
  page: number | null;
  question: string | null;
} {
  const query = search.startsWith('?') ? search.slice(1) : search;
  if (!query) {
    return { page: null, question: null };
  }
  const pairs = query.split('&');
  let rawPage: string | null = null;
  let rawQuestion: string | null = null;
  for (const pair of pairs) {
    if (!pair) continue;
    const eqIdx = pair.indexOf('=');
    const keyPart = eqIdx >= 0 ? pair.slice(0, eqIdx) : pair;
    const valPart = eqIdx >= 0 ? pair.slice(eqIdx + 1) : '';
    let key: string;
    try {
      key = decodeURIComponent(keyPart.replace(/\+/g, ' '));
    } catch {
      continue;
    }
    if (key === 'page' && rawPage === null) {
      rawPage = valPart;
    } else if (key === 'q' && rawQuestion === null) {
      rawQuestion = valPart;
    }
  }

  let page: number | null = null;
  if (rawPage !== null) {
    try {
      const decodedPage = decodeURIComponent(rawPage.replace(/\+/g, ' ')).trim();
      if (/^\d+$/.test(decodedPage)) {
        const parsed = Number.parseInt(decodedPage, 10);
        if (Number.isFinite(parsed) && parsed > 0) {
          page = parsed;
        }
      }
    } catch {
      page = null;
    }
  }

  let question: string | null = null;
  if (rawQuestion !== null && rawQuestion.length > 0) {
    try {
      const decoded = decodeURIComponent(rawQuestion.replace(/\+/g, ' '));
      question = sanitizeSharedQuestion(decoded);
    } catch {
      question = null;
    }
  }

  return { page, question };
}

export function buildPageShareUrl(
  baseHref: string,
  page: number,
  question?: string | null,
): string {
  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
  const cleanQuestion = sanitizeSharedQuestion(question);
  try {
    const url = new URL(baseHref);
    url.hash = '';
    url.search = '';
    url.searchParams.set('page', String(safePage));
    if (cleanQuestion) {
      url.searchParams.set('q', cleanQuestion);
    }
    return url.toString();
  } catch {
    return cleanQuestion
      ? `?page=${safePage}&q=${encodeURIComponent(cleanQuestion)}`
      : `?page=${safePage}`;
  }
}

export interface ResolveSharedDeepLinkInput {
  page: number;
  question: string | null;
  history: ReadingRecord[];
  sessionActiveRecordId?: string | null;
  matchedAnswer: OracleAnswer;
  nowMs?: number;
  plateIndex?: number;
}

export interface ResolveSharedDeepLinkResult {
  record: ReadingRecord;
  isNew: boolean;
}

/**
 * Resolves a deep-linked `?page=` / `?q=` visit against existing reading
 * history so newly scanned QR links are persisted cleanly without duplicating
 * records across page refreshes or same-tab reloads.
 */
export function resolveSharedDeepLinkRecord(
  input: ResolveSharedDeepLinkInput,
): ResolveSharedDeepLinkResult {
  const {
    page,
    question,
    history,
    sessionActiveRecordId = null,
    matchedAnswer,
    nowMs = Date.now(),
    plateIndex,
  } = input;

  const normalizedQuestion = question ? question.trim() : null;

  if (normalizedQuestion) {
    if (sessionActiveRecordId) {
      const sessionMatch = history.find(
        (item) =>
          item.id === sessionActiveRecordId &&
          item.page === page &&
          !item.isSilentQuestion &&
          item.question.trim() === normalizedQuestion,
      );
      if (sessionMatch) {
        return { record: sessionMatch, isNew: false };
      }
    }

    const existing =
      history.find(
        (item) =>
          item.page === page &&
          !item.isSilentQuestion &&
          item.question.trim() === normalizedQuestion &&
          !item.resolved,
      ) ??
      history.find(
        (item) =>
          item.page === page &&
          !item.isSilentQuestion &&
          item.question.trim() === normalizedQuestion,
      );
    if (existing) {
      return { record: existing, isNew: false };
    }

    return {
      record: createReadingRecord(
        matchedAnswer,
        normalizedQuestion,
        false,
        nowMs,
        plateIndex,
      ),
      isNew: true,
    };
  }

  if (sessionActiveRecordId) {
    const sessionMatch = history.find(
      (item) => item.id === sessionActiveRecordId && item.page === page,
    );
    if (sessionMatch) {
      return { record: sessionMatch, isNew: false };
    }
  }

  const existingPlaceholder = history.find(
    (item) =>
      item.page === page &&
      !item.isSilentQuestion &&
      item.question.trim() === SHARED_PLACEHOLDER_QUESTION,
  );
  if (existingPlaceholder) {
    return { record: existingPlaceholder, isNew: false };
  }

  return {
    record: createReadingRecord(
      matchedAnswer,
      SHARED_PLACEHOLDER_QUESTION,
      false,
      nowMs,
      plateIndex,
    ),
    isNew: true,
  };
}

export function buildShareText(
  record: ReadingRecord,
  options: { hideQuestion?: boolean; hideTime?: boolean; showNote?: boolean; showStatus?: boolean } = {},
): string {
  const { hideQuestion = false, hideTime = false, showNote = true, showStatus = false } = options;
  const lines = ['《答案之書》'];
  if (!hideQuestion) {
    if (record.isSilentQuestion) {
      lines.push('所问：静默之问');
    } else if (record.question.trim() === SHARED_PLACEHOLDER_QUESTION) {
      lines.push(SHARED_PLACEHOLDER_QUESTION);
    } else {
      lines.push(`所问：${record.question}`);
    }
  }
  lines.push('', `「${record.answer}」`);
  if (showNote && record.note) {
    const timeSuffix =
      !hideTime && record.noteUpdatedAt
        ? `（${formatNoteTimestamp(record.noteUpdatedAt, record.createdAt)} 记）`
        : '';
    lines.push(`注：${record.note}${timeSuffix}`);
  }
  const statusParts: string[] = [];
  if (showStatus) {
    if (record.isFavorite) statusParts.push('已加书签');
    if (record.resolved) {
      statusParts.push(
        !hideTime && record.resolvedAt
          ? `已解决（${formatChineseDate(record.resolvedAt)}）`
          : '已解决',
      );
    }
  }
  lines.push(
    '',
    `— ${formatRecordPageLabel(record)} · ${record.keyword} · ${record.omen}${
      statusParts.length > 0 ? ` · ${statusParts.join(' · ')}` : ''
    }`,
  );
  return lines.join('\n');
}

/**
 * Returns a stable thread key for grouping echoes of the same explicit question.
 * Resolved threads are isolated by their `resolvedGroupId` (falling back to a
 * legacy key for older saved records) so new asks or later resolved threads for
 * the exact same question never merge together.
 */
export function getQuestionThreadKey(record: ReadingRecord): string {
  if (!canShareQuestionInLink(record)) {
    return '';
  }
  const questionKey = record.question.trim();
  if (record.resolved) {
    return record.resolvedGroupId
      ? `resolved:${record.resolvedGroupId}`
      : `resolved-legacy:${questionKey}`;
  }
  return `open:${questionKey}`;
}

/**
 * Returns all records sharing the exact same question thread as `anchor`,
 * ordered chronologically from earliest to latest.
 */
export function getSameQuestionSeries(
  records: ReadingRecord[],
  anchor: ReadingRecord,
): ReadingRecord[] {
  const threadKey = getQuestionThreadKey(anchor);
  if (!threadKey) {
    return [anchor];
  }
  const matched = records.filter(
    (item) => getQuestionThreadKey(item) === threadKey,
  );
  if (!matched.some((item) => item.id === anchor.id)) {
    matched.push(anchor);
  }
  return [...matched].sort((a, b) => a.createdAt - b.createdAt);
}

export function buildTimelineShareText(
  series: ReadingRecord[],
  options: { hideQuestion?: boolean; hideTime?: boolean; showNote?: boolean; showStatus?: boolean } = {},
): string {
  if (series.length === 0) return '';
  const { hideQuestion = false, hideTime = false, showNote = true, showStatus = false } = options;
  const first = series[0];
  const lines = ['《答案之書 · 同问时间线》'];
  if (!hideQuestion && !first.isSilentQuestion && first.question.trim()) {
    lines.push(`所问：${first.question.trim()}`);
  }
  lines.push(`共 ${toChineseUppercaseNumber(series.length)} 次回响：`, '');

  series.forEach((rec, idx) => {
    const metaParts = [formatRecordPageLabel(rec), rec.keyword];
    if (!hideTime) {
      metaParts.push(formatChineseDate(rec.createdAt));
    }
    if (showStatus) {
      if (rec.isFavorite) metaParts.push('书签');
      if (rec.resolved) metaParts.push('已解决');
    }
    lines.push(`${idx + 1}. 「${rec.answer}」（${metaParts.join(' · ')}）`);
    if (showNote && rec.note) {
      lines.push(`   注：${rec.note}`);
    }
  });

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
