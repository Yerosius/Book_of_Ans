import { useId, useMemo, useRef, useState } from 'react';
import { Bookmark, BookOpen, Search, Trash2 } from 'lucide-react';
import { CHAPTER_MAP } from '../data/answers';
import type { ReadingRecord } from '../types/oracle';
import {
  captureElementToCanvas,
  type CapturedPageSnapshot,
} from '../utils/capturePageCanvas';
import {
  filterHistoryRecords,
  formatChineseDate,
  formatNoteTimestamp,
  formatRecordPageLabel,
  getGanzhiDateInfo,
  toChineseUppercaseNumber,
} from '../utils/oracle';
import { BurningPageOverlay } from './BurningPageOverlay';
import { CelestialAstrolabe } from './CelestialAstrolabe';

const EMPTY_PLATE_SRC = './src/assets/images/oracle_plate_sun_1798557575233.avif';

interface ActiveBurnState {
  key: number;
  seed: number;
  snapshot: CapturedPageSnapshot;
  originX: number;
  originY: number;
  delayMs?: number;
  durationMs: number;
}

interface BookHistorySpreadProps {
  records: ReadingRecord[];
  onReopen: (record: ReadingRecord) => void;
  onToggleFavorite: (id: string) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

export function BookHistorySpread({
  records,
  onReopen,
  onToggleFavorite,
  onDelete,
  onClearAll,
}: BookHistorySpreadProps) {
  const searchInputId = useId();
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(records[0]?.id ?? null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [burnSeq, setBurnSeq] = useState(1);
  const [burningRight, setBurningRight] = useState<ActiveBurnState | null>(null);
  const [burningSpread, setBurningSpread] = useState<ActiveBurnState | null>(null);
  const spreadRef = useRef<HTMLDivElement>(null);
  const leftPageRef = useRef<HTMLElement>(null);
  const rightPageRef = useRef<HTMLElement>(null);

  const visibleRecords = useMemo(
    () => filterHistoryRecords(records, query, favoritesOnly),
    [records, query, favoritesOnly],
  );

  const activeRecord =
    visibleRecords.find((r) => r.id === selectedId) ?? visibleRecords[0] ?? null;

  const sameQuestionMatches = useMemo(() => {
    if (!activeRecord || activeRecord.isSilentQuestion) return [];
    const targetQ = activeRecord.question.trim();
    if (!targetQ || targetQ === '同阅此页') return [];
    return records.filter(
      (r) => !r.isSilentQuestion && r.id !== activeRecord.id && r.question.trim() === targetQ,
    );
  }, [activeRecord, records]);

  const rightAstrolabeGanzhi = useMemo(
    () => getGanzhiDateInfo(activeRecord ? activeRecord.createdAt : Date.now()),
    [activeRecord],
  );

  const favoriteCount = records.filter((r) => r.isFavorite).length;

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  const handleBurnDelete = (record: ReadingRecord) => {
    if (!prefersReducedMotion() && rightPageRef.current) {
      const snapshot = captureElementToCanvas(rightPageRef.current, 'right');
      const nextKey = burnSeq + 1;
      setBurnSeq(nextKey);
      setBurningRight({
        key: nextKey,
        seed: Math.random() * 1000 + (Date.now() % 97),
        snapshot,
        originX: 0.96,
        originY: 0.96,
        durationMs: 2150,
      });
    }
    onDelete(record.id);
  };

  const handleBurnClearAll = () => {
    if (!prefersReducedMotion() && spreadRef.current) {
      const nextKey = burnSeq + 1;
      const baseSeed = Math.random() * 1000 + (Date.now() % 97);
      setBurnSeq(nextKey);
      setBurningRight(null);
      // Ignite the entire open book as one sheet from the bottom-center spine outward
      setBurningSpread({
        key: nextKey,
        seed: baseSeed,
        snapshot: captureElementToCanvas(spreadRef.current, 'spread'),
        originX: 0.5,
        originY: 0.96,
        durationMs: 2350,
      });
    }
    onClearAll();
    setConfirmClear(false);
  };

  const renderRecordDetailBody = (record: ReadingRecord) => (
    <div className="flex w-full max-w-sm flex-col items-center">
      <p className="text-xs text-[#7c7060] dark:text-[#98a2b4]">
        {CHAPTER_MAP[record.chapterId]?.title}
      </p>
      <div
        className="my-3.5 h-px w-12 bg-[#c29b5f] dark:bg-[#d7b982] [@media(max-height:540px)]:my-2"
        aria-hidden="true"
      />
      <h2 className="font-oracle text-balance text-2xl font-semibold leading-snug tracking-wide text-[#231d17] dark:text-[#f2ede2] sm:text-[26px] [@media(max-height:540px)]:text-xl">
        {record.answer}
      </h2>
      <div
        className="my-3.5 h-px w-12 bg-[#c29b5f] dark:bg-[#d7b982] [@media(max-height:540px)]:my-2"
        aria-hidden="true"
      />
      <p className="text-balance text-sm text-[#4a4138] dark:text-[#c7cfdc] [@media(max-height:540px)]:text-xs">
        {record.isSilentQuestion ? '心中默念之问' : record.question}
      </p>
      <p className="mt-1.5 text-xs tabular-nums text-[#7b7063] dark:text-[#8993a6] [@media(max-height:540px)]:text-[11px]">
        {formatChineseDate(record.createdAt)} · {record.keyword} · {record.omen}
      </p>
      {record.note ? (
        <div className="mt-2.5 flex max-w-[16rem] flex-col items-center gap-0.5 text-[#725b3e]/90 dark:text-[#d7b982]/80">
          <p className="font-oracle text-balance text-xs italic leading-relaxed">
            注：{record.note}
          </p>
          {record.noteUpdatedAt ? (
            <p className="text-[10px] tracking-[0.06em] opacity-70">
              {formatNoteTimestamp(record.noteUpdatedAt, record.createdAt)} 记
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  return (
    <div
      ref={spreadRef}
      className="relative col-span-2 grid h-full w-full grid-cols-2 grid-rows-[minmax(0,1fr)]"
    >
      {/* LEFT PAGE: Scrollable list & filters */}
      <section
        ref={leftPageRef}
        aria-label="记录左页"
        className="paper-page-left book-page-pad relative flex h-full min-h-0 flex-1 flex-col justify-between overflow-hidden rounded-l-[12px] text-[#231d17] dark:text-[#ece6d9]"
      >
        <div className="book-bar-top flex shrink-0 items-center justify-between border-b border-[#231d17]/10 text-xs text-[#5c5043] dark:border-[#d7b982]/14 dark:text-[#98a2b4]">
          <span className="tracking-widest">问卜记录</span>
          <span className="text-[#735222] dark:text-[#d7b982]">
            {toChineseUppercaseNumber(records.length)} 则 · 书签 {toChineseUppercaseNumber(favoriteCount)}
          </span>
        </div>

        <div className="my-3 flex min-h-0 flex-1 flex-col [@media(max-height:540px)]:my-2">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-xl border border-[#8d6833]/22 bg-[#fbf7ee]/65 p-0.5 text-xs dark:border-[#d7b982]/20 dark:bg-transparent">
              <button
                type="button"
                aria-pressed={!favoritesOnly}
                onClick={() => setFavoritesOnly(false)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 transition-colors ${
                  !favoritesOnly
                    ? 'bg-gradient-to-b from-[#efe0be] to-[#e4cd9a] font-medium text-[#442d10] shadow-[inset_0_1px_0_rgba(255,252,245,0.7)] dark:bg-none dark:bg-[#d7b982] dark:text-[#121722] dark:shadow-none'
                    : 'text-[#5c5043] hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:text-[#f2ede2]'
                }`}
              >
                全部
              </button>
              <button
                type="button"
                aria-pressed={favoritesOnly}
                onClick={() => setFavoritesOnly(true)}
                className={`cursor-pointer rounded-lg px-2.5 py-1 transition-colors ${
                  favoritesOnly
                    ? 'bg-gradient-to-b from-[#efe0be] to-[#e4cd9a] font-medium text-[#442d10] shadow-[inset_0_1px_0_rgba(255,252,245,0.7)] dark:bg-none dark:bg-[#d7b982] dark:text-[#121722] dark:shadow-none'
                    : 'text-[#5c5043] hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:text-[#f2ede2]'
                }`}
              >
                书签
              </button>
            </div>

            <div className="relative max-w-[180px] flex-1">
              <label htmlFor={searchInputId} className="sr-only">
                搜索记录
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-[#807363] dark:text-[#7e889b]"
                aria-hidden="true"
              />
              <input
                id={searchInputId}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜问题 / 答案…"
                className="h-8 w-full rounded-xl border border-[#231d17]/22 bg-[#fbf8f1] pr-2 pl-7 text-xs text-[#231d17] placeholder:text-[#66594b] focus:border-[#735222] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:border-[#d7b982]/22 dark:bg-[#10151f] dark:text-[#f2ede2] dark:placeholder:text-[#8a95a8] dark:focus:border-[#d7b982] dark:focus-visible:ring-[#d7b982]"
              />
            </div>
          </div>

          <p className="sr-only" aria-live="polite">
            当前显示 {visibleRecords.length} 条记录
          </p>

          {visibleRecords.length === 0 ? (
            <div className="my-auto py-6 text-center text-xs text-[#5c5043] dark:text-[#98a2b4]">
              {records.length === 0 ? '还没有翻过书页。' : '没有找到匹配的记录。'}
            </div>
          ) : (
            <ul aria-label="历史记录列表" className="paper-scroll min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
              {visibleRecords.map((rec) => {
                const isSelected = activeRecord?.id === rec.id;
                return (
                  <li key={rec.id}>
                    <button
                      type="button"
                      aria-current={isSelected ? 'true' : undefined}
                      onClick={() => setSelectedId(rec.id)}
                      className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border-b border-[#231d17]/8 px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:border-[#d7b982]/10 dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:py-1.5 ${
                        isSelected
                          ? 'bg-[#c29b5f]/18 text-[#231d17] dark:bg-[#d7b982]/16 dark:text-[#f2ede2]'
                          : 'text-[#3a3128] hover:bg-[#8d6833]/7 dark:text-[#c7cfdc] dark:hover:bg-[#d7b982]/8'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-oracle truncate text-sm font-semibold">
                          {rec.answer}
                        </p>
                        <p className="truncate text-[11px] text-[#5c5043] dark:text-[#98a2b4]">
                          {rec.isSilentQuestion ? '心中默念' : rec.question}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 text-[11px] tabular-nums text-[#735222] dark:text-[#d7b982]">
                        {rec.isFavorite ? (
                          <Bookmark
                            className="h-3 w-3 fill-[#9d3a36] text-[#9d3a36] dark:fill-[#d2655d] dark:text-[#d2655d]"
                            aria-label="已加书签"
                          />
                        ) : null}
                        <span>{toChineseUppercaseNumber(rec.page)}</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="book-bar-bottom flex shrink-0 items-center justify-between border-t border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#8993a6]">
          <div className="flex items-center">
            {records.length > 0 ? (
              !confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="cursor-pointer text-[#8a5d4f] transition-colors hover:text-[#6e3628] dark:text-[#d9a093] dark:hover:text-[#f2bab0]"
                >
                  清空记录
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleBurnClearAll}
                    className="cursor-pointer font-medium text-[#8b3827] hover:underline dark:text-[#f2aa9a]"
                  >
                    确认清空
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="cursor-pointer text-[#6a5e50] hover:text-[#231d17] dark:text-[#98a2b4] dark:hover:text-[#f2ede2]"
                  >
                    取消
                  </button>
                </div>
              )
            ) : null}
          </div>

          <span className="tracking-wider opacity-80">誌 · 壹</span>
        </div>

      </section>

      {/* RIGHT PAGE: Selected record detail */}
      <section
        ref={rightPageRef}
        aria-label="记录右页"
        className="paper-page-right book-page-pad relative flex h-full min-h-0 flex-1 flex-col justify-between overflow-hidden rounded-r-[12px] text-[#231d17] dark:text-[#ece6d9]"
      >
        {/* Restrained concentric astrolabe watermark when viewing an active record */}
        {activeRecord ? (
          <CelestialAstrolabe
            activeBranchIdx={rightAstrolabeGanzhi.hourBranchIdx}
            lunarPhaseIdx={rightAstrolabeGanzhi.lunarPhaseIdx}
            solarDialDeg={rightAstrolabeGanzhi.branchDialAngleDeg}
            eclipticLonDeg={rightAstrolabeGanzhi.solarLongitudeDeg}
            variant="medallion"
            className="pointer-events-none absolute top-1/2 left-1/2 z-0 h-[17.5rem] w-[17.5rem] -translate-x-1/2 -translate-y-1/2 text-[#8d744a]/16 dark:text-[#b4c6e6]/14 [@media(max-height:540px)]:h-[10.5rem] [@media(max-height:540px)]:w-[10.5rem]"
          />
        ) : null}

        <div className="book-bar-top relative z-10 flex shrink-0 items-center justify-between border-b border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#98a2b4]">
          <span className="tracking-widest">页签回看</span>
          {activeRecord ? (
            <span className="tabular-nums text-[#8d6833] dark:text-[#d7b982]">
              {formatRecordPageLabel(activeRecord)}
            </span>
          ) : null}
        </div>

        <div className="paper-scroll relative z-10 my-3 flex min-h-0 flex-1 flex-col overflow-y-auto text-center">
          <div className="my-auto flex w-full flex-col items-center">
          {activeRecord ? (
            <div className="reveal-ink flex w-full max-w-sm flex-col items-center">
              {renderRecordDetailBody(activeRecord)}

              {sameQuestionMatches.length > 0 ? (() => {
                const prev = sameQuestionMatches[0];
                const prevGanzhi = getGanzhiDateInfo(prev.createdAt);
                return (
                  <button
                    type="button"
                    data-testid="same-question-compare"
                    onClick={() => setSelectedId(prev.id)}
                    className="mt-3 max-w-[19rem] cursor-pointer rounded-xl border border-[#8d6833]/22 bg-[#fbf7ee]/65 px-3 py-1.5 text-[11px] leading-snug text-[#6e5635] transition-colors hover:border-[#8d6833]/50 hover:bg-[#c29b5f]/12 dark:border-[#d7b982]/22 dark:bg-[#1a2232]/70 dark:text-[#d7b982]/88 dark:hover:border-[#d7b982]/48 dark:hover:bg-[#d7b982]/12 [@media(max-height:540px)]:mt-2"
                  >
                    同问 {toChineseUppercaseNumber(sameQuestionMatches.length + 1)} 次 · 上次：
                    <span className="font-oracle font-medium">「{prev.answer}」</span>
                    <span className="ml-1 opacity-75">
                      ({prevGanzhi.monthStr}{prevGanzhi.dayStr})
                    </span>
                  </button>
                );
              })() : null}

              <div className="mt-5 flex items-center gap-2 [@media(max-height:540px)]:mt-3">
                <button
                  type="button"
                  onClick={() => onReopen(activeRecord)}
                  className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-[#9b7439] bg-gradient-to-b from-[#d8b67b] to-[#b98f4d] px-4 py-1.5 text-xs font-medium tracking-wider text-[#211509] shadow-[0_2px_8px_rgba(110,78,32,0.18),inset_0_1px_0_rgba(255,248,228,0.5)] transition-colors hover:from-[#e0bf86] hover:to-[#c29958] dark:border-[#d7b982] dark:bg-none dark:bg-[#d7b982] dark:text-[#121722] dark:shadow-none dark:hover:bg-[#e5ca95] [@media(max-height:540px)]:min-h-[32px]"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  翻到这页
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(activeRecord.id)}
                  aria-label={activeRecord.isFavorite ? '移出书签' : '加上书签'}
                  className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition-colors [@media(max-height:540px)]:h-8 [@media(max-height:540px)]:w-8 ${
                    activeRecord.isFavorite
                      ? 'border-[#9d3a36]/60 bg-[#9d3a36]/14 text-[#8c2f2c] dark:border-[#d2655d]/60 dark:bg-[#d2655d]/18 dark:text-[#f0a59c]'
                      : 'border-[#231d17]/18 text-[#5c5043] hover:bg-[#231d17]/6 dark:border-[#d7b982]/20 dark:text-[#9ea7b8] dark:hover:bg-[#d7b982]/10'
                  }`}
                >
                  <Bookmark
                    className="h-3.5 w-3.5"
                    fill={activeRecord.isFavorite ? 'currentColor' : 'none'}
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => handleBurnDelete(activeRecord)}
                  aria-label="删除此条记录"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[#231d17]/18 text-[#7d5245] transition-colors hover:bg-[#8b3827]/10 dark:border-[#d7b982]/20 dark:text-[#d9a093] dark:hover:bg-[#8b3827]/25 [@media(max-height:540px)]:h-8 [@media(max-height:540px)]:w-8"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div className="relative my-3 mb-7 flex shrink-0 items-center justify-center [@media(max-height:540px)]:my-1 [@media(max-height:540px)]:mb-3">
                <CelestialAstrolabe
                  activeBranchIdx={rightAstrolabeGanzhi.hourBranchIdx}
                  lunarPhaseIdx={rightAstrolabeGanzhi.lunarPhaseIdx}
                  solarDialDeg={rightAstrolabeGanzhi.branchDialAngleDeg}
                  eclipticLonDeg={rightAstrolabeGanzhi.solarLongitudeDeg}
                  variant="medallion"
                  className="pointer-events-none absolute top-1/2 left-1/2 h-[15.25rem] w-[15.25rem] -translate-x-1/2 -translate-y-1/2 text-[#8d744a]/26 dark:text-[#b4c6e6]/22 [@media(max-height:540px)]:h-[7.75rem] [@media(max-height:540px)]:w-[7.75rem]"
                />
                <div className="bookplate-frame book-plate-medallion !mb-0 relative z-10 flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#8d6833]/20 shadow-[inset_0_1px_10px_rgba(64,44,20,0.04)] dark:border-[#d7b982]/22 dark:shadow-[inset_0_1px_14px_rgba(0,0,0,0.28)]">
                  <img
                    src={EMPTY_PLATE_SRC}
                    alt="铜版蚀刻星盘占位纹样"
                    referrerPolicy="no-referrer"
                    className="bookplate-etching h-full w-full scale-[1.48] object-cover opacity-52 dark:opacity-55"
                  />
                </div>
              </div>
              <p className="font-oracle text-base tracking-widest text-[#4a4138] dark:text-[#d6d0c4] [@media(max-height:540px)]:text-sm">
                当前无记录
              </p>
              <p className="max-w-[220px] text-xs leading-relaxed text-[#7c7060] dark:text-[#8993a6]">
                合卷写下心中之问，或轻点右侧书签翻开一页。
              </p>
            </div>
          )}
          </div>
        </div>

        <div className="book-bar-bottom relative z-10 flex shrink-0 items-center justify-end border-t border-[#231d17]/10 text-xs text-[#7b7164] dark:border-[#d7b982]/14 dark:text-[#8993a6]">
          <span className="tabular-nums">誌 · 贰</span>
        </div>

        {/* Physically modeled burning-paper simulation consuming the deleted record page */}
        {burningRight ? (
          <BurningPageOverlay
            key={`burn-right-${burningRight.key}`}
            snapshot={burningRight.snapshot}
            roundedClassName="rounded-r-[12px]"
            seed={burningRight.seed}
            originX={burningRight.originX}
            originY={burningRight.originY}
            delayMs={burningRight.delayMs}
            durationMs={burningRight.durationMs}
            onComplete={() => setBurningRight((curr) => (curr?.key === burningRight.key ? null : curr))}
          />
        ) : null}
      </section>

      {/* Full-spread unified burning-paper simulation igniting from the bottom-center spine when clearing all */}
      {burningSpread ? (
        <BurningPageOverlay
          key={`burn-spread-${burningSpread.key}`}
          snapshot={burningSpread.snapshot}
          roundedClassName="rounded-[12px]"
          seed={burningSpread.seed}
          originX={burningSpread.originX}
          originY={burningSpread.originY}
          durationMs={burningSpread.durationMs}
          onComplete={() => setBurningSpread((curr) => (curr?.key === burningSpread.key ? null : curr))}
        />
      ) : null}
    </div>
  );
}
