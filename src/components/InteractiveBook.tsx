import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import {
  Bookmark,
  Check,
  PenLine,
  Share2,
  Shuffle,
  X,
} from 'lucide-react';
import { CHAPTER_MAP, ORACLE_ANSWER_BY_ID } from '../data/answers';
import type {
  BookPhase,
  BookThemeId,
  ChapterId,
  DarkThemeId,
  KeepsakeShareMode,
  LightThemeId,
  ReadingRecord,
  ReducedMotionPreference,
  ScriptPreference,
  SpreadKind,
  ThemePreference,
} from '../types/oracle';
import {
  buildPageStackShadow,
  computeBookGeometry,
  computeIntermediatePages,
  computeReadingProgressPercent,
  COVER_ANIM_MS,
  LEAF_ANIM_MS,
  type FlipPlan,
} from '../utils/bookPhysics';
import {
  canResolveRecord,
  formatDateByCalendar,
  formatDateTooltipByCalendar,
  formatPageNumber,
  formatRecordPageLabel,
  getGanzhiDateInfo,
  SHARED_PLACEHOLDER_QUESTION,
  toChineseUppercaseNumber,
  type CalendarDateFormat,
} from '../utils/oracle';
import type { BackupScope } from '../utils/backup';
import {
  preloadPlateSrc,
  preloadRelatedPlates,
  resolvePlateAsset,
} from '../utils/plates';
import type { AppUpdateStatus, AppVersionInfo } from '../utils/appVersion';
import { useIsPortraitPhone } from '../hooks/useIsPortraitPhone';
import { BookAboutSpread } from './BookAboutSpread';
import { BookHistorySpread } from './BookHistorySpread';
import { BookIndexSpread } from './BookIndexSpread';
import { BrandedQuestionInput } from './BrandedQuestionInput';
import { CelestialAstrolabe } from './CelestialAstrolabe';
import { resolveAppAssetUrl } from '../utils/appBase';
import {
  captureTargetsToCanvas,
  type CaptureTarget,
  type CapturedPageSnapshot,
} from '../utils/capturePageCanvas';

const BOOK_COVER_SRC = resolveAppAssetUrl('./src/assets/images/tome_leather_cover_1798561316919.avif');
const COVER_IMG_W = 896;
const COVER_IMG_H = 1200;
const COVER_MEDALLION_X = 0.5178; // 463.9 / 896 measured from embossed leather circle
const COVER_MEDALLION_Y = 0.4984; // 598.0 / 1200 measured from embossed leather circle
const COVER_IMG_ZOOM = 1.24;
const COVER_EMBOSSED_OUTER_PX = 100;
const COVER_EMBOSSED_INNER_PX = 78;

interface CoverLayoutMetrics {
  imgW: number;
  imgH: number;
  imgLeft: number;
  imgTop: number;
  astrolabeSize: number;
  svgEmbossedOuterR: number;
  svgEmbossedInnerR: number;
}

interface InteractiveBookProps {
  isDarkMode: boolean;
  phase: BookPhase;
  spreadKind: SpreadKind;
  flipPlan: FlipPlan;
  fromPage: number;
  toPage: number;
  virtualPage: number;
  flipTick: number;
  question: string;
  questionError: string | null;
  selectedChapter: ChapterId | null;
  currentRecord: ReadingRecord | null;
  history: ReadingRecord[];
  totalHistoryCount?: number;
  hasMoreHistory?: boolean;
  isLoadingMoreHistory?: boolean;
  hasAnyFavoriteArchive?: boolean;
  hasAnyResolvedArchive?: boolean;
  onLoadMoreHistory?: () => Promise<unknown>;
  onEnsureAllHistoryLoaded?: () => Promise<unknown>;
  soundEnabled: boolean;
  musicEnabled: boolean;
  themePreference: ThemePreference;
  lightThemeId: LightThemeId;
  darkThemeId: DarkThemeId;
  activeThemeId: BookThemeId;
  reducedMotion: boolean;
  reducedMotionPreference: ReducedMotionPreference;
  calendarFormat?: CalendarDateFormat;
  scriptPreference?: ScriptPreference;
  patinaLevel?: number;
  afterglow?: boolean;
  onChangeQuestion: (value: string) => void;
  onSubmitFlip: (e?: FormEvent) => void;
  onRandomFlip: () => void;
  onOpenFromCover: () => void;
  onAskNext: () => void;
  onFlipAgain: () => void;
  onPrevRecord?: () => void;
  onNextRecord?: () => void;
  onCopyAnswerText?: (text: string, lang?: 'zh' | 'en') => void;
  onUpdateNote?: (id: string, note: string) => void;
  onClearChapter: () => void;
  onOpenSpread: (kind: SpreadKind) => void;
  onCloseBook: () => void;
  onDrawFromChapter: (chapterId: ChapterId | null) => void;
  onReopenRecord: (record: ReadingRecord) => void;
  onToggleFavorite: (id: string) => void;
  onOpenKeepsake: (
    record: ReadingRecord,
    mode?: KeepsakeShareMode,
    customSeries?: ReadingRecord[],
  ) => void;
  onDeleteRecord: (id: string) => void;
  onDeleteRecords?: (ids: string[]) => void;
  onClearAllHistory: () => void;
  onClearBookmarks?: () => void;
  onToggleQuestionResolved?: (anchorRecord: ReadingRecord) => void;
  onToggleBatchResolved?: (ids: string[]) => void;
  onBatchExportKeepsakes?: (
    records: ReadingRecord[],
    label: string,
    onProgress?: (done: number, total: number) => void,
  ) => Promise<{ ok: boolean; message: string }>;
  onToggleSound: () => void;
  onToggleMusic: () => void;
  onChangeTheme: (pref: ThemePreference) => void;
  onSelectThemePalette: (themeId: BookThemeId) => void;
  onToggleReducedMotion: () => void;
  onChangeReducedMotionPreference?: (pref: ReducedMotionPreference) => void;
  onChangeCalendarFormat?: (format: CalendarDateFormat) => void;
  onChangeScriptPreference?: (pref: ScriptPreference) => void;
  onExportBackup?: (
    scope: BackupScope,
  ) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  onImportBackup?: (file: File, scope: BackupScope) => Promise<{ ok: boolean; message: string }>;
  onForceClearCache?: () => Promise<{ ok: boolean; message: string }>;
  resetAnimState?: 'idle' | 'burning' | 'interlude' | 'rebirth';
  resetDialogOpen?: boolean;
  onRequestResetAll?: () => void;
  captureBookSnapshotRef?: React.MutableRefObject<
    | (() => (CapturedPageSnapshot & {
        bounds: { left: number; top: number; width: number; height: number };
      }) | null)
    | null
  >;
  localVersion?: AppVersionInfo;
  remoteVersion?: AppVersionInfo | null;
  updateStatus?: AppUpdateStatus;
  onCheckOrApplyUpdate?: () => void;
}

function PlateFallbackOrnament() {
  return (
    <svg
      viewBox="0 0 120 120"
      className="h-24 w-24 text-[#8d6833]/75 dark:text-[#d7b982]/75"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      aria-hidden="true"
    >
      <circle cx="60" cy="60" r="44" strokeDasharray="2 3" />
      <circle cx="60" cy="60" r="32" />
      <path d="M56 30a30 30 0 1 0 0 60 23 23 0 1 1 0-60Z" />
      <line x1="60" y1="10" x2="60" y2="110" strokeOpacity="0.45" />
      <line x1="10" y1="60" x2="110" y2="60" strokeOpacity="0.45" />
    </svg>
  );
}

interface CoverFaceContentProps {
  question: string;
  questionError: string | null;
  coverImgError: boolean;
  afterglow: boolean;
  showPortraitRotateIntro: boolean;
  onDismissRotateIntro: () => void;
  onCoverImgError: () => void;
  onChangeQuestion: (val: string) => void;
  onSubmitFlip: (e?: FormEvent) => void;
  onRandomFlip: () => void;
  disabled: boolean;
  calendarFormat?: CalendarDateFormat;
  reducedMotion?: boolean;
}

function CoverFaceContent({
  question,
  questionError,
  coverImgError,
  afterglow,
  showPortraitRotateIntro,
  onDismissRotateIntro,
  onCoverImgError,
  onChangeQuestion,
  onSubmitFlip,
  onRandomFlip,
  disabled,
  calendarFormat = 'ganzhi',
  reducedMotion = false,
}: CoverFaceContentProps) {
  const hasQuestion = question.trim().length > 0;
  const coverRef = useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState<CoverLayoutMetrics | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Live clock refreshing Ganzhi date, lunar phase, pointers, and 60s outer cursor.
  // Pauses when the cover is hidden behind open pages, the tab is hidden, or reduced-motion is preferred.
  useEffect(() => {
    const reducedMq =
      typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
    let timerId: number | null = null;

    const stopTimer = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const syncNow = () => setNowMs(Date.now());

    const startIfActive = () => {
      stopTimer();
      if (disabled || document.hidden) return;
      syncNow();
      const intervalMs = reducedMotion || reducedMq?.matches ? 60_000 : 1000;
      timerId = window.setInterval(syncNow, intervalMs);
    };

    startIfActive();
    document.addEventListener('visibilitychange', startIfActive);
    reducedMq?.addEventListener?.('change', startIfActive);

    return () => {
      stopTimer();
      document.removeEventListener('visibilitychange', startIfActive);
      reducedMq?.removeEventListener?.('change', startIfActive);
    };
  }, [disabled]);

  // Lock cover image medallion center (51.78%, 49.84%) directly to (50%, 50%) at all aspect ratios
  useLayoutEffect(() => {
    const el = coverRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const scale =
        Math.max(rect.width / COVER_IMG_W, rect.height / COVER_IMG_H) * COVER_IMG_ZOOM;
      const imgW = COVER_IMG_W * scale;
      const imgH = COVER_IMG_H * scale;
      const imgLeft = rect.width / 2 - imgW * COVER_MEDALLION_X;
      const imgTop = rect.height / 2 - imgH * COVER_MEDALLION_Y;
      const astrolabeSize = Math.round(
        Math.min(rect.width * 0.88, rect.height * 0.72, 336),
      );
      const svgEmbossedOuterR = (COVER_EMBOSSED_OUTER_PX * scale * 300) / astrolabeSize;
      const svgEmbossedInnerR = (COVER_EMBOSSED_INNER_PX * scale * 300) / astrolabeSize;

      setMetrics({
        imgW,
        imgH,
        imgLeft,
        imgTop,
        astrolabeSize,
        svgEmbossedOuterR,
        svgEmbossedInnerR,
      });
    };

    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const coverGanzhi = getGanzhiDateInfo(nowMs);

  return (
    <div
      ref={coverRef}
      className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-l-[10px] rounded-r-[20px] border border-[#cfa86a]/28 bg-[#162336] text-[#f6eedb]"
    >
      {!coverImgError ? (
        <img
          src={BOOK_COVER_SRC}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={onCoverImgError}
          style={
            metrics
              ? {
                  width: `${metrics.imgW}px`,
                  height: `${metrics.imgH}px`,
                  left: `${metrics.imgLeft}px`,
                  top: `${metrics.imgTop}px`,
                  maxWidth: 'none',
                }
              : undefined
          }
          className={
            metrics
              ? 'pointer-events-none absolute opacity-95'
              : 'pointer-events-none absolute inset-0 h-full w-full scale-[1.24] object-cover object-center opacity-95'
          }
        />
      ) : null}

      {/* Soft dark vignette across center band so embossed leather & gold foil glow cleanly */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_50%,rgba(9,14,22,0.7)_0%,rgba(10,16,26,0.46)_62%,rgba(7,10,16,0.68)_100%)]"
      />
      {/* Faint lingering warmth after closing a reading */}
      {afterglow ? (
        <div
          aria-hidden="true"
          className="cover-afterglow pointer-events-none absolute inset-0 z-[1]"
        />
      ) : null}
      {/* Sculpted curved leather spine groove along left edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-9 bg-gradient-to-r from-[#060a10]/85 via-[#243247]/28 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-[22px] w-px bg-[#05080d]/55"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-[23px] w-px bg-[#e7cc98]/14"
      />

      {/* Celestial 12-branch lunar astrolabe locked concentrically onto the leather embossed circle */}
      <div
        aria-hidden="true"
        style={
          metrics
            ? {
                width: `${metrics.astrolabeSize}px`,
                height: `${metrics.astrolabeSize}px`,
              }
            : undefined
        }
        className={
          metrics
            ? 'pointer-events-none absolute top-1/2 left-1/2 z-[1] -translate-x-1/2 -translate-y-1/2'
            : 'pointer-events-none absolute top-1/2 left-1/2 z-[1] w-[82%] max-w-[320px] -translate-x-1/2 -translate-y-1/2'
        }
      >
        <CelestialAstrolabe
          activeBranchIdx={coverGanzhi.hourBranchIdx}
          lunarPhaseIdx={coverGanzhi.lunarPhaseIdx}
          solarDialDeg={coverGanzhi.branchDialAngleDeg}
          eclipticLonDeg={coverGanzhi.solarLongitudeDeg}
          secondSweepDeg={coverGanzhi.secondSweepDeg}
          embossedOuterR={metrics?.svgEmbossedOuterR}
          embossedInnerR={metrics?.svgEmbossedInnerR}
          variant="cover"
          className="h-full w-full text-[#b8c8ea]/30"
        />
      </div>

      {/* Interactive content gently inlaid on the embossed leather cover */}
      <div className="book-cover-pad relative z-10 flex h-full flex-col justify-between">
        {/* Top embossed Chinese title + calligraphic English subtitle */}
        <header className="pt-1 text-center [@media(max-height:540px)]:pt-0">
          <div
            className="mx-auto mb-2.5 h-px w-12 bg-gradient-to-r from-transparent via-[#d4b073]/80 to-transparent [@media(max-height:540px)]:mb-1"
            aria-hidden="true"
          />
          <h1 className="font-oracle pl-[0.28em] text-[clamp(2.45rem,4.4vw,3.35rem)] font-semibold tracking-[0.28em] text-[#f8f0dc] drop-shadow-[0_3px_14px_rgba(0,0,0,0.85)] [@media(max-height:540px)]:text-[1.8rem]">
            答案之書
          </h1>
          <p className="font-engraved-italic mt-1.5 text-[15px] tracking-[0.14em] text-[#e8d9bc]/92 drop-shadow-[0_1px_6px_rgba(0,0,0,0.75)] sm:text-[17px] [@media(max-height:540px)]:mt-0.5 [@media(max-height:540px)]:text-[13px]">
            The Book of Answers
          </p>
        </header>

        {/* Middle engraved cover slot: crossfades from one-time portrait rotate cue into question input */}
        <div className="my-auto grid pb-4 [@media(max-height:540px)]:pb-1">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (hasQuestion) {
                onSubmitFlip(e);
              } else {
                onRandomFlip();
              }
            }}
            noValidate
            inert={showPortraitRotateIntro}
            aria-hidden={showPortraitRotateIntro || undefined}
            className={`cover-question-form col-start-1 row-start-1 flex flex-col justify-center gap-3 transition-opacity duration-500 [@media(max-height:540px)]:gap-1.5 ${
              showPortraitRotateIntro ? 'pointer-events-none opacity-0' : 'opacity-100'
            }`}
          >
            <BrandedQuestionInput
              value={question}
              disabled={disabled || showPortraitRotateIntro}
              errorId="cover-question-error"
              invalid={Boolean(questionError)}
              reducedMotion={reducedMotion}
              onChange={onChangeQuestion}
              onSubmit={() => {
                if (hasQuestion) {
                  onSubmitFlip();
                } else {
                  onRandomFlip();
                }
              }}
            />

            {questionError ? (
              <p
                id="cover-question-error"
                role="alert"
                className="text-center text-xs leading-relaxed text-[#f7c5b6] drop-shadow-[0_1px_4px_rgba(0,0,0,0.75)]"
              >
                {questionError}
              </p>
            ) : null}
          </form>

          {/* Reused engraved rotate-to-landscape cue shown briefly on portrait page open, fades out to reveal input */}
          <button
            type="button"
            data-testid="portrait-landscape-hint"
            onClick={onDismissRotateIntro}
            aria-label="横屏体验更佳，轻点跳过提示"
            inert={!showPortraitRotateIntro}
            aria-hidden={!showPortraitRotateIntro || undefined}
            className={`col-start-1 row-start-1 flex cursor-pointer flex-col items-center justify-center text-center transition-opacity duration-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982] ${
              showPortraitRotateIntro ? 'opacity-100' : 'pointer-events-none opacity-0'
            }`}
          >
            <div
              aria-hidden="true"
              className="rotate-device-cue mb-3 flex h-11 w-11 items-center justify-center text-[#edd199] drop-shadow-[0_3px_12px_rgba(0,0,0,0.85)]"
            >
              <svg
                viewBox="0 0 64 64"
                className="h-10 w-10"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="20" y="10" width="24" height="42" rx="4" />
                <line x1="29" y1="47" x2="35" y2="47" />
                <path d="M12 24a20 20 0 0 1 8-12" strokeOpacity="0.88" />
                <polyline points="11 19 12 25 17 22" strokeOpacity="0.88" />
                <path d="M52 40a20 20 0 0 1-8 12" strokeOpacity="0.88" />
                <polyline points="53 45 52 39 47 42" strokeOpacity="0.88" />
              </svg>
            </div>

            <h2 className="font-oracle pl-[0.18em] text-base font-semibold tracking-[0.18em] text-[#f8f0dc] drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              横屏体验更佳
            </h2>

            <div aria-hidden="true" className="mt-3 flex w-32 items-center justify-center">
              <span className="h-1 w-1 rotate-45 bg-[#cfa86a]/70" />
              <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#cfa86a]/75 to-transparent" />
              <span className="h-1 w-1 rotate-45 bg-[#cfa86a]/70" />
            </div>
          </button>
        </div>

        {/* Bottom ornamental rule + live Ganzhi date without middle dots */}
        <footer className="pb-0.5 text-center [@media(max-height:540px)]:pb-0">
          <div
            aria-hidden="true"
            className="mx-auto mb-2 h-px w-16 bg-gradient-to-r from-transparent via-[#d4b073]/48 to-transparent [@media(max-height:540px)]:mb-1"
          />
          <p
            data-testid="cover-ganzhi"
            data-tooltip={formatDateTooltipByCalendar(nowMs, calendarFormat)}
            className="cursor-default whitespace-nowrap text-[10.5px] tracking-[0.12em] text-[#d5deef]/84 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)] sm:text-[11px] sm:tracking-[0.18em] [@media(max-height:540px)]:text-[9.5px]"
          >
            {formatDateByCalendar(nowMs, calendarFormat)}
          </p>
        </footer>
      </div>
    </div>
  );
}

export function InteractiveBook({
  isDarkMode,
  phase,
  spreadKind,
  flipPlan,
  fromPage,
  toPage,
  virtualPage,
  flipTick,
  question,
  questionError,
  selectedChapter,
  currentRecord,
  history,
  totalHistoryCount,
  hasMoreHistory = false,
  isLoadingMoreHistory = false,
  hasAnyFavoriteArchive = false,
  hasAnyResolvedArchive = false,
  onLoadMoreHistory,
  onEnsureAllHistoryLoaded,
  soundEnabled,
  musicEnabled,
  themePreference,
  patinaLevel = 0,
  afterglow = false,
  onChangeQuestion,
  onSubmitFlip,
  onRandomFlip,
  onOpenFromCover,
  onAskNext,
  onFlipAgain,
  onPrevRecord,
  onNextRecord,
  onCopyAnswerText,
  onUpdateNote,
  onClearChapter,
  onOpenSpread,
  onCloseBook,
  onDrawFromChapter,
  onReopenRecord,
  onToggleFavorite,
  onOpenKeepsake,
  onDeleteRecord,
  onDeleteRecords,
  onClearAllHistory,
  onClearBookmarks,
  onToggleQuestionResolved,
  onToggleBatchResolved,
  onBatchExportKeepsakes,
  onToggleSound,
  onToggleMusic,
  onChangeTheme,
  lightThemeId,
  darkThemeId,
  activeThemeId,
  reducedMotion,
  reducedMotionPreference,
  calendarFormat = 'ganzhi',
  scriptPreference = 'auto',
  onSelectThemePalette,
  onToggleReducedMotion,
  onChangeReducedMotionPreference,
  onChangeCalendarFormat,
  onChangeScriptPreference,
  onExportBackup,
  onImportBackup,
  onForceClearCache,
  resetAnimState = 'idle',
  resetDialogOpen = false,
  onRequestResetAll,
  captureBookSnapshotRef,
  localVersion,
  remoteVersion = null,
  updateStatus = 'idle',
  onCheckOrApplyUpdate,
}: InteractiveBookProps) {
  const [coverImgError, setCoverImgError] = useState(false);
  const [plateImgErrors, setPlateImgErrors] = useState<Record<string, boolean>>({});
  const [bookmarkPopTick, setBookmarkPopTick] = useState(0);
  const [resolvePopTick, setResolvePopTick] = useState(0);
  const [justResolvedId, setJustResolvedId] = useState<string | null>(null);
  const resolveAnimTimerRef = useRef<number | null>(null);
  const [ribbonAnim, setRibbonAnim] = useState<'idle' | 'in' | 'out'>(() =>
    currentRecord?.isFavorite ? 'in' : 'idle',
  );
  const [answerCopiedFlash, setAnswerCopiedFlash] = useState<'zh' | 'en' | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [cameraSide, setCameraSide] = useState<'left' | 'right'>('right');
  const [isCameraMoving, setIsCameraMoving] = useState(false);
  const [isPendingAnswerReveal, setIsPendingAnswerReveal] = useState(false);
  const [displaySpreadKind, setDisplaySpreadKind] = useState<SpreadKind>(spreadKind);
  const [showRotateHint, setShowRotateHint] = useState(false);
  const burnCaptureCacheRef = useRef<{
    snapshot: CapturedPageSnapshot;
    bounds: { left: number; top: number; width: number; height: number };
    viewportW: number;
    viewportH: number;
  } | null>(null);
  const hasShownRotateHintRef = useRef(false);
  const bookStageRef = useRef<HTMLDivElement>(null);
  const bookAssemblyRef = useRef<HTMLDivElement>(null);
  const spreadInsetRef = useRef<HTMLDivElement>(null);
  const prevPhaseRef = useRef<BookPhase>(phase);
  const prevRecordIdRef = useRef<string | undefined>(currentRecord?.id);

  // Collect the whole book in exact z-order:
  // 1. Each individual right-edge bookmark tab (z-8) so rounded-r-xl corners are never clipped by <nav>
  // 2. Outer left/right rounded leather boards (z-10) covering the tucked left 20px of each tab
  // 3. Inner rounded cotton spread (z-20)
  // 4. Portrait bottom dock & mobile silk tabs if visible
  const collectBurnTargets = (): CaptureTarget[] | null => {
    const stageEl = bookStageRef.current;
    const assemblyEl = bookAssemblyRef.current;
    const spreadEl = spreadInsetRef.current;
    if (!stageEl || !assemblyEl || !spreadEl) return null;

    const targets: CaptureTarget[] = [];

    assemblyEl.querySelectorAll<HTMLElement>('.book-tabs-nav .ribbon-tab').forEach((tabEl) => {
      targets.push({ element: tabEl });
    });

    const leftBoardEl = assemblyEl.querySelector<HTMLElement>('.book-board-left-pad');
    if (leftBoardEl) {
      targets.push({ element: leftBoardEl, surfaceOnly: true });
    }
    const rightBoardEl = assemblyEl.querySelector<HTMLElement>('.book-board-right-pad');
    if (rightBoardEl) {
      targets.push({ element: rightBoardEl, surfaceOnly: true });
    }

    targets.push({ element: spreadEl, paper: 'spread' });

    const dockEl = stageEl.querySelector<HTMLElement>('[data-testid="portrait-camera-dock"]');
    if (dockEl) targets.push({ element: dockEl });

    stageEl.querySelectorAll<HTMLElement>('.ribbon-tab-mobile-themed').forEach((tabEl) => {
      targets.push({ element: tabEl });
    });

    return targets;
  };

  // Expose live/cached book snapshot capture to App for full-viewport burn transition
  useEffect(() => {
    if (!captureBookSnapshotRef) return;
    captureBookSnapshotRef.current = () => {
      const cache = burnCaptureCacheRef.current;
      burnCaptureCacheRef.current = null;
      if (
        cache &&
        cache.viewportW === window.innerWidth &&
        cache.viewportH === window.innerHeight
      ) {
        return {
          canvas: cache.snapshot.canvas,
          width: cache.snapshot.width,
          height: cache.snapshot.height,
          isDark: cache.snapshot.isDark,
          bounds: cache.bounds,
        };
      }
      const targets = collectBurnTargets();
      return targets ? captureTargetsToCanvas(targets, 900) : null;
    };
    return () => {
      captureBookSnapshotRef.current = null;
    };
  });

  // Warm the snapshot while the 5s reset countdown is open so confirming never hitches
  useEffect(() => {
    if (!resetDialogOpen || resetAnimState !== 'idle' || reducedMotion) {
      burnCaptureCacheRef.current = null;
      return;
    }
    let cancelled = false;
    let idleId: number | null = null;
    const run = () => {
      if (cancelled) return;
      const targets = collectBurnTargets();
      if (!targets) return;
      const captured = captureTargetsToCanvas(targets, 900);
      if (!captured) return;
      burnCaptureCacheRef.current = {
        snapshot: captured,
        bounds: captured.bounds,
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
      };
    };
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const ric = (window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      }).requestIdleCallback;
      if (ric) {
        idleId = ric(run, { timeout: 400 });
      } else {
        run();
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (idleId !== null) {
        const cic = (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
        cic?.(idleId);
      }
    };
  }, [resetDialogOpen, resetAnimState, reducedMotion, activeThemeId, phase, displaySpreadKind]);

  useEffect(() => {
    if (!resetDialogOpen && resetAnimState === 'idle') {
      burnCaptureCacheRef.current = null;
    }
  }, [resetDialogOpen, resetAnimState]);
  const prevRibbonStateRef = useRef<{ id: string | undefined; fav: boolean }>({
    id: currentRecord?.id,
    fav: Boolean(currentRecord?.isFavorite),
  });
  const ribbonOutTimerRef = useRef<number | null>(null);
  const copyFlashTimerRef = useRef<number | null>(null);
  const answerPageRef = useRef<HTMLElement>(null);
  const answerScrollRef = useRef<HTMLDivElement>(null);
  const answerWheelLockRef = useRef<number>(0);
  const prevCameraSideRef = useRef<'left' | 'right'>('right');
  const cameraMoveTimerRef = useRef<number | null>(null);
  const spreadSwapTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const isPortraitPhone = useIsPortraitPhone();

  const isEditingNote = currentRecord !== null && editingNoteId === currentRecord.id;

  const prefersReducedMotion = () => reducedMotion;

  useEffect(() => {
    return () => {
      if (cameraMoveTimerRef.current !== null) {
        window.clearTimeout(cameraMoveTimerRef.current);
      }
      if (spreadSwapTimerRef.current !== null) {
        window.clearTimeout(spreadSwapTimerRef.current);
      }
      if (ribbonOutTimerRef.current !== null) {
        window.clearTimeout(ribbonOutTimerRef.current);
      }
      if (copyFlashTimerRef.current !== null) {
        window.clearTimeout(copyFlashTimerRef.current);
      }
    };
  }, []);

  // Show "横屏体验更佳" once per webpage open when on portrait homepage (closed cover)
  useEffect(() => {
    if (!isPortraitPhone || phase !== 'closed') {
      setShowRotateHint(false);
      return;
    }
    if (hasShownRotateHintRef.current) return;
    hasShownRotateHintRef.current = true;
    setShowRotateHint(true);
  }, [isPortraitPhone, phase]);

  useEffect(() => {
    if (!showRotateHint) return;
    const timer = window.setTimeout(() => setShowRotateHint(false), 2400);
    return () => window.clearTimeout(timer);
  }, [showRotateHint]);

  // Camera rules in portrait mode (useLayoutEffect ensures cover -> left-page pan starts on the very first frame):
  // - Closed / closing -> cover ('right')
  // - Opening straight from cover -> 'right' for answers, 'left' for index/history/about
  // - Already open + drawing a brand-new answer -> 'right'
  // - Switching across tabs while open -> NEVER move the camera (stay on current half-page)
  useLayoutEffect(() => {
    const prevPhase = prevPhaseRef.current;
    const prevRecordId = prevRecordIdRef.current;
    prevPhaseRef.current = phase;
    prevRecordIdRef.current = currentRecord?.id;

    if (!isPortraitPhone) return;

    const wasClosed = prevPhase === 'closed' || prevPhase === 'closing';
    const isNowClosed = phase === 'closed' || phase === 'closing';

    if (isNowClosed) {
      setCameraSide('right');
      setIsPendingAnswerReveal(false);
      return;
    }

    if (wasClosed) {
      const targetSide = spreadKind === 'answer' ? 'right' : 'left';
      setCameraSide(targetSide);
      if (spreadKind === 'answer' && targetSide !== prevCameraSideRef.current && !prefersReducedMotion()) {
        setIsPendingAnswerReveal(true);
      }
      return;
    }

    // While already open, only auto-pan to 'right' when a brand-new answer record is drawn/opened
    if (spreadKind === 'answer' && currentRecord?.id && currentRecord.id !== prevRecordId) {
      if (prevCameraSideRef.current !== 'right' && !prefersReducedMotion()) {
        setIsPendingAnswerReveal(true);
      }
      setCameraSide('right');
    }
  }, [isPortraitPhone, phase, spreadKind, currentRecord?.id]);

  // Track active portrait camera dolly motion so new ink waits until the pan settles
  useLayoutEffect(() => {
    if (!isPortraitPhone) {
      prevCameraSideRef.current = cameraSide;
      setIsCameraMoving(false);
      setIsPendingAnswerReveal(false);
      return;
    }
    if (cameraSide === prevCameraSideRef.current) return;
    prevCameraSideRef.current = cameraSide;

    if (cameraMoveTimerRef.current !== null) {
      window.clearTimeout(cameraMoveTimerRef.current);
      cameraMoveTimerRef.current = null;
    }

    if (prefersReducedMotion()) {
      setIsCameraMoving(false);
      return;
    }

    const durationMs = phase === 'opening' || phase === 'closing' ? COVER_ANIM_MS : 560;
    setIsCameraMoving(true);
    cameraMoveTimerRef.current = window.setTimeout(() => {
      cameraMoveTimerRef.current = null;
      setIsCameraMoving(false);
    }, durationMs);
  }, [isPortraitPhone, cameraSide, phase]);

  // Swap visible spread at the midpoint of a page turn so text never flashes in before the leaves cross
  useEffect(() => {
    if (spreadSwapTimerRef.current !== null) {
      window.clearTimeout(spreadSwapTimerRef.current);
      spreadSwapTimerRef.current = null;
    }

    if (spreadKind === displaySpreadKind) return;

    if (phase === 'open' || phase === 'opening' || phase === 'closed' || prefersReducedMotion()) {
      setDisplaySpreadKind(spreadKind);
      return;
    }

    if (phase === 'turning') {
      const delayMs = Math.max(120, Math.round(flipPlan.durationMs * 0.42));
      spreadSwapTimerRef.current = window.setTimeout(() => {
        spreadSwapTimerRef.current = null;
        setDisplaySpreadKind(spreadKind);
      }, delayMs);
    }
  }, [spreadKind, displaySpreadKind, phase, flipPlan.durationMs]);

  // Clear pending answer reveal once both flip leaves and camera dolly settle
  useEffect(() => {
    if (!isPendingAnswerReveal) return;
    if (phase === 'open' && !isCameraMoving) {
      setIsPendingAnswerReveal(false);
    }
  }, [isPendingAnswerReveal, phase, isCameraMoving]);

  const openNoteEditor = (record: ReadingRecord) => {
    setNoteDraft(record.note ?? '');
    setEditingNoteId(record.id);
  };

  const commitNoteDraft = () => {
    if (currentRecord && onUpdateNote) {
      onUpdateNote(currentRecord.id, noteDraft);
    }
    setEditingNoteId(null);
  };

  const cancelNoteDraft = () => {
    setEditingNoteId(null);
  };

  const isClosedVisual = phase === 'closed' || phase === 'closing';
  const isTurning = phase === 'turning' || phase === 'opening';
  const isTurningAnswer =
    (isTurning && spreadKind === 'answer') ||
    (isPendingAnswerReveal && spreadKind === 'answer');
  const isMaskingUtilityInk =
    phase === 'turning' && spreadKind !== displaySpreadKind;
  const chapter = currentRecord ? CHAPTER_MAP[currentRecord.chapterId] : null;
  const originalAnswer = currentRecord
    ? currentRecord.original ||
      ORACLE_ANSWER_BY_ID[currentRecord.answerId]?.original ||
      ''
    : '';
  const activeChapterScope = selectedChapter ? CHAPTER_MAP[selectedChapter] : null;
  const plateAsset = resolvePlateAsset(
    currentRecord?.plateIndex,
    currentRecord?.id,
    currentRecord ?? undefined,
  );
  const plateFailed = Boolean(plateImgErrors[plateAsset.src]);

  // Eagerly decode the current plate at high priority and warm its same-chapter family during idle time
  useEffect(() => {
    void preloadPlateSrc(plateAsset.src, true);
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(() => preloadRelatedPlates(plateAsset), { timeout: 1200 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => preloadRelatedPlates(plateAsset), 450);
    return () => window.clearTimeout(timer);
  }, [plateAsset]);
  const isBookmarked = Boolean(currentRecord?.isFavorite);

  // Track active bookmark -> unbookmark transitions so the silk ribbon lifts and tucks naturally
  useEffect(() => {
    const prev = prevRibbonStateRef.current;
    const nextId = currentRecord?.id;
    const nextFav = isBookmarked;
    prevRibbonStateRef.current = { id: nextId, fav: nextFav };

    if (ribbonOutTimerRef.current !== null) {
      window.clearTimeout(ribbonOutTimerRef.current);
      ribbonOutTimerRef.current = null;
    }

    if (isClosedVisual || isTurningAnswer || displaySpreadKind !== 'answer') {
      setRibbonAnim(nextFav && !isTurningAnswer ? 'in' : 'idle');
      return;
    }

    if (prev.id === nextId && prev.fav && !nextFav) {
      if (prefersReducedMotion()) {
        setRibbonAnim('idle');
      } else {
        setRibbonAnim('out');
        ribbonOutTimerRef.current = window.setTimeout(() => {
          ribbonOutTimerRef.current = null;
          setRibbonAnim('idle');
        }, 580);
      }
      return;
    }

    setRibbonAnim(nextFav ? 'in' : 'idle');
  }, [currentRecord?.id, isBookmarked, isClosedVisual, isTurningAnswer, displaySpreadKind]);

  // Allow mouse wheel scrolling on the answer right page to step through saved records
  useEffect(() => {
    const pageEl = answerPageRef.current;
    if (!pageEl || displaySpreadKind !== 'answer' || isClosedVisual) return;
    if (!onPrevRecord && !onNextRecord) return;

    const handleWheel = (e: WheelEvent) => {
      if (isEditingNote || phase !== 'open') return;
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
      if (Math.abs(e.deltaY) < 12 || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;

      const scroller = answerScrollRef.current;
      if (scroller && scroller.scrollHeight > scroller.clientHeight + 4) {
        const atTop = scroller.scrollTop <= 1;
        const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
        if (e.deltaY < 0 && !atTop) return;
        if (e.deltaY > 0 && !atBottom) return;
      }

      const now = Date.now();
      if (now - answerWheelLockRef.current < 260) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      answerWheelLockRef.current = now;
      if (e.deltaY < 0) {
        onPrevRecord?.();
      } else {
        onNextRecord?.();
      }
    };

    pageEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => pageEl.removeEventListener('wheel', handleWheel);
  }, [displaySpreadKind, isClosedVisual, isEditingNote, phase, onPrevRecord, onNextRecord]);

  const handleCopyAnswer = (text: string, lang: 'zh' | 'en' = 'zh') => {
    if (!onCopyAnswerText) return;
    onCopyAnswerText(text, lang);
    setAnswerCopiedFlash(lang);
    if (copyFlashTimerRef.current !== null) {
      window.clearTimeout(copyFlashTimerRef.current);
    }
    copyFlashTimerRef.current = window.setTimeout(() => {
      copyFlashTimerRef.current = null;
      setAnswerCopiedFlash(null);
    }, 1800);
  };

  const geometry = computeBookGeometry(virtualPage);
  const leftStackShadow = buildPageStackShadow('left', geometry.leftStackPx, isDarkMode);
  const rightStackShadow = buildPageStackShadow('right', geometry.rightStackPx, isDarkMode);
  const intermediatePages = computeIntermediatePages(
    fromPage,
    toPage,
    flipPlan.leafCount,
  );
  const progressPage =
    spreadKind === 'answer'
      ? isTurningAnswer
        ? toPage
        : currentRecord?.page ?? null
      : null;
  const positionPercent = computeReadingProgressPercent(progressPage);
  const activeGanzhi = getGanzhiDateInfo(currentRecord?.createdAt ?? Date.now());

  const ribbonTabs: Array<{ id: SpreadKind | 'toggle'; label: string }> = [
    { id: 'answer', label: '答案' },
    { id: 'index', label: '目录' },
    { id: 'history', label: '记录' },
    { id: 'about', label: '关于' },
    { id: 'toggle', label: isClosedVisual ? '翻开' : '合上' },
  ];

  const coverStateClass =
    phase === 'closed'
      ? 'book-cover-state-closed'
      : phase === 'opening'
        ? 'book-cover-state-opening'
        : phase === 'closing'
          ? 'book-cover-state-closing'
          : 'book-cover-state-open';

  const coverOuterClass =
    phase === 'closed'
      ? 'cover-outer-closed'
      : phase === 'opening'
        ? 'cover-outer-opening'
        : phase === 'closing'
          ? 'cover-outer-closing'
          : 'cover-outer-open';

  const coverInnerClass =
    phase === 'closed'
      ? 'cover-inner-closed'
      : phase === 'opening'
        ? 'cover-inner-opening'
        : phase === 'closing'
          ? 'cover-inner-closing'
          : 'cover-inner-open';

  const leftBoardStateClass =
    phase === 'closed'
      ? 'book-board-left-closed'
      : phase === 'opening'
        ? 'book-board-left-opening'
        : phase === 'closing'
          ? 'book-board-left-closing'
          : 'book-board-left-open';

  const spreadClipClass =
    phase === 'closed'
      ? 'spread-clip-closed'
      : phase === 'opening'
        ? 'spread-clip-opening'
        : phase === 'closing'
          ? 'spread-clip-closing'
          : 'spread-clip-open';

  const handleBookmarkClick = (recordId: string) => {
    setBookmarkPopTick((prev) => prev + 1);
    onToggleFavorite(recordId);
  };

  useEffect(() => {
    return () => {
      if (resolveAnimTimerRef.current !== null) {
        window.clearTimeout(resolveAnimTimerRef.current);
      }
    };
  }, []);

  const handleResolveClick = (record: ReadingRecord) => {
    if (!onToggleQuestionResolved || !canResolveRecord(record)) return;
    if (!record.resolved) {
      setResolvePopTick((prev) => prev + 1);
      setJustResolvedId(record.id);
      if (resolveAnimTimerRef.current !== null) {
        window.clearTimeout(resolveAnimTimerRef.current);
      }
      resolveAnimTimerRef.current = window.setTimeout(() => {
        resolveAnimTimerRef.current = null;
        setJustResolvedId(null);
      }, 820);
    }
    onToggleQuestionResolved(record);
  };

  const renderSpreadContent = () => {
    if (displaySpreadKind === 'index') {
      return (
        <BookIndexSpread
          selectedChapter={selectedChapter}
          onDrawFromChapter={onDrawFromChapter}
          onClearChapter={onClearChapter}
        />
      );
    }
    if (displaySpreadKind === 'history') {
      return (
        <BookHistorySpread
          records={history}
          totalRecordCount={totalHistoryCount ?? history.length}
          hasMoreRecords={hasMoreHistory}
          isLoadingMoreRecords={isLoadingMoreHistory}
          hasAnyFavoriteArchive={hasAnyFavoriteArchive}
          hasAnyResolvedArchive={hasAnyResolvedArchive}
          onLoadMoreRecords={onLoadMoreHistory}
          onEnsureAllRecordsLoaded={onEnsureAllHistoryLoaded}
          isPortrait={isPortraitPhone}
          calendarFormat={calendarFormat}
          reducedMotion={reducedMotion}
          onReopen={onReopenRecord}
          onToggleFavorite={onToggleFavorite}
          onUpdateNote={onUpdateNote}
          onOpenKeepsake={onOpenKeepsake}
          onDelete={onDeleteRecord}
          onDeleteRecords={onDeleteRecords}
          onClearAll={onClearAllHistory}
          onClearBookmarks={onClearBookmarks}
          onToggleQuestionResolved={onToggleQuestionResolved}
          onToggleBatchResolved={onToggleBatchResolved}
          onCopyAnswerText={onCopyAnswerText}
          onBatchExportKeepsakes={onBatchExportKeepsakes}
          onFocusDetail={isPortraitPhone ? () => setCameraSide('right') : undefined}
        />
      );
    }
    if (displaySpreadKind === 'about') {
      return (
        <BookAboutSpread
          isPortrait={isPortraitPhone}
          soundEnabled={soundEnabled}
          musicEnabled={musicEnabled}
          themePreference={themePreference}
          lightThemeId={lightThemeId}
          darkThemeId={darkThemeId}
          activeThemeId={activeThemeId}
          reducedMotion={reducedMotion}
          reducedMotionPreference={reducedMotionPreference}
          calendarFormat={calendarFormat}
          scriptPreference={scriptPreference}
          onToggleSound={onToggleSound}
          onToggleMusic={onToggleMusic}
          onChangeTheme={onChangeTheme}
          onSelectThemePalette={onSelectThemePalette}
          onToggleReducedMotion={onToggleReducedMotion}
          onChangeReducedMotionPreference={onChangeReducedMotionPreference}
          onChangeCalendarFormat={onChangeCalendarFormat}
          onChangeScriptPreference={onChangeScriptPreference}
          recordCount={totalHistoryCount ?? history.length}
          bookmarkCount={history.filter((r) => r.isFavorite).length}
          hasMoreRecords={hasMoreHistory}
          onEnsureAllRecordsLoaded={onEnsureAllHistoryLoaded}
          onExportBackup={onExportBackup}
          onImportBackup={onImportBackup}
          onForceClearCache={onForceClearCache}
          onRequestResetAll={onRequestResetAll}
          localVersion={localVersion}
          remoteVersion={remoteVersion}
          updateStatus={updateStatus}
          onCheckOrApplyUpdate={onCheckOrApplyUpdate}
        />
      );
    }

    return (
      <div className="contents">
        {/* LEFT PAGE: Question folio & copperplate cameo with "再问壹题" directly beneath question */}
        <section
          aria-label="提问之页"
          className="paper-page-left book-page-pad flex h-full min-h-0 flex-1 flex-col justify-between overflow-clip rounded-l-[12px] text-[#231d17] dark:text-[#ece6d9]"
        >
          <div className="book-bar-top flex shrink-0 items-center justify-between gap-2 border-b border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#98a2b4]">
            <span className="truncate tracking-wider">
              {isTurningAnswer
                ? '正在翻阅书卷'
                : chapter
                  ? chapter.title
                  : '答案之書'}
            </span>
            {currentRecord && !isTurningAnswer ? (
              <span data-testid="left-page-omen" className="shrink-0 tracking-wider">
                意象 · {currentRecord.omen}
              </span>
            ) : null}
          </div>

          <div className="paper-scroll my-2 flex min-h-0 flex-1 flex-col overflow-y-auto py-2 text-center">
            <div className="my-auto flex w-full flex-col items-center">
            {/* Circular blended copperplate bookplate framed concentrically by celestial astrolabe */}
            <div className="portrait-medallion-wrap relative my-3 mb-7 flex shrink-0 items-center justify-center [@media(max-height:540px)]:my-1 [@media(max-height:540px)]:mb-3">
              <CelestialAstrolabe
                activeBranchIdx={activeGanzhi.hourBranchIdx}
                lunarPhaseIdx={activeGanzhi.lunarPhaseIdx}
                solarDialDeg={activeGanzhi.branchDialAngleDeg}
                eclipticLonDeg={activeGanzhi.solarLongitudeDeg}
                variant="medallion"
                className="portrait-medallion-ring pointer-events-none absolute top-1/2 left-1/2 h-[15.25rem] w-[15.25rem] -translate-x-1/2 -translate-y-1/2 text-[#8d744a]/44 dark:text-[#b4c6e6]/38 [@media(max-height:540px)]:h-[7.75rem] [@media(max-height:540px)]:w-[7.75rem]"
              />
              <div className="bookplate-frame book-plate-medallion !mb-0 relative z-10 flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#8d6833]/24 shadow-[inset_0_1px_10px_rgba(64,44,20,0.05)] dark:border-[#d7b982]/28 dark:shadow-[inset_0_1px_14px_rgba(0,0,0,0.3)]">
                {!plateFailed ? (
                  <img
                    key={plateAsset.src}
                    src={plateAsset.src}
                    alt={plateAsset.alt}
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setPlateImgErrors((prev) => ({ ...prev, [plateAsset.src]: true }))
                    }
                    className={`bookplate-etching h-full w-full object-cover opacity-90 transition-opacity duration-200 dark:opacity-95 ${plateAsset.scaleClass}`}
                  />
                ) : (
                  <PlateFallbackOrnament />
                )}
              </div>
            </div>

            {isTurningAnswer ? (
              <div className="space-y-2 [@media(max-height:540px)]:space-y-1">
                <p className="text-xs tracking-widest text-[#7c6f60] dark:text-[#98a2b4]">
                  书页翻动中…
                </p>
                <p className="font-oracle text-lg text-[#3a3128] dark:text-[#e6e0d2] [@media(max-height:540px)]:text-sm">
                  {currentRecord?.isSilentQuestion
                    ? '静默之问'
                    : currentRecord?.question || '心中所问'}
                </p>
              </div>
            ) : currentRecord ? (
              <div className="reveal-ink flex max-w-xs flex-col items-center space-y-2.5 [@media(max-height:540px)]:space-y-1.5">
                {!currentRecord.isSilentQuestion &&
                currentRecord.question.trim() === SHARED_PLACEHOLDER_QUESTION ? null : (
                  <p className="text-xs tracking-widest text-[#7c6f60] dark:text-[#8f99ab]">
                    所问
                  </p>
                )}
                <p className="font-oracle text-balance text-lg leading-relaxed text-[#2a231c] dark:text-[#f2ede2] [@media(max-height:540px)]:text-sm [@media(max-height:540px)]:leading-snug">
                  {currentRecord.isSilentQuestion ? '静默之问' : currentRecord.question}
                </p>
                <p
                  data-testid="plate-title"
                  className="pt-0.5 text-[10.5px] tracking-[0.12em] text-[#5f5345] dark:text-[#9ea9bc] [@media(max-height:540px)]:pt-0 [@media(max-height:540px)]:text-[10px]"
                >
                  图 · {plateAsset.title}
                </p>
                <div className="pt-2 [@media(max-height:540px)]:pt-1">
                  <button
                    type="button"
                    disabled={isTurning}
                    onClick={onAskNext}
                    className="archival-btn-surface inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs tracking-wider transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:opacity-45 dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:px-3 [@media(max-height:540px)]:text-[11px]"
                  >
                    <PenLine className="h-3.5 w-3.5 [@media(max-height:540px)]:h-3 [@media(max-height:540px)]:w-3" aria-hidden="true" />
                    <span>再问壹题</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 [@media(max-height:540px)]:gap-2">
                <p className="text-xs text-[#776a5b] dark:text-[#8993a6]">
                  点击下方「再问壹题」，或点{isPortraitPhone ? '下方' : '右侧'}书签。
                </p>
                <button
                  type="button"
                  disabled={isTurning}
                  onClick={onAskNext}
                  className="archival-btn-surface inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs tracking-wider transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:opacity-45 dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:px-3 [@media(max-height:540px)]:text-[11px]"
                >
                  <PenLine className="h-3.5 w-3.5 [@media(max-height:540px)]:h-3 [@media(max-height:540px)]:w-3" aria-hidden="true" />
                  <span>再问壹题</span>
                </button>
              </div>
            )}
            </div>
          </div>

          <div
            data-testid="answer-footer-left"
            className="book-bar-bottom flex shrink-0 items-center justify-between gap-2 border-t border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#8993a6]"
          >
            <span className="shrink-0 tracking-wider opacity-80">答案之書</span>
            {currentRecord && !isTurningAnswer ? (
              <span
                data-tooltip={formatDateTooltipByCalendar(currentRecord.createdAt, calendarFormat)}
                className="truncate text-[11px] tabular-nums tracking-[0.04em] opacity-85 [@media(max-height:540px)]:text-[10px]"
              >
                {formatDateByCalendar(currentRecord.createdAt, calendarFormat)}
              </span>
            ) : null}
          </div>
        </section>

        {/* RIGHT PAGE: Answer revelation with "再翻壹页" directly beneath the answer and "籤 · XXX" in bottom-right */}
        <section
          ref={answerPageRef}
          aria-label="答案之页"
          aria-live="polite"
          tabIndex={-1}
          onKeyDown={(e) => {
            if (isEditingNote || phase !== 'open') return;
            const target = e.target as HTMLElement | null;
            if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
            if (e.key === 'ArrowUp' && onPrevRecord) {
              e.preventDefault();
              e.stopPropagation();
              onPrevRecord();
            } else if (e.key === 'ArrowDown' && onNextRecord) {
              e.preventDefault();
              e.stopPropagation();
              onNextRecord();
            }
          }}
          className="paper-page-right book-page-pad flex h-full min-h-0 flex-1 flex-col justify-between overflow-clip rounded-r-[12px] text-[#231d17] focus:outline-none dark:text-[#ece6d9]"
        >
          <div className="book-bar-top flex shrink-0 items-center justify-between border-b border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#98a2b4]">
            <span className="tracking-wider">
              {isTurningAnswer
                ? '寻页中'
                : currentRecord
                  ? `题眼 · ${currentRecord.keyword}`
                  : '答案'}
            </span>
            <span className="text-[#735222] dark:text-[#d7b982]">
              {positionPercent !== null && (isTurningAnswer || currentRecord)
                ? `書页进度 佰分之${toChineseUppercaseNumber(positionPercent)}`
                : ''}
            </span>
          </div>

          <div
            ref={answerScrollRef}
            className="paper-scroll my-2 flex min-h-0 flex-1 flex-col overflow-y-auto py-2 text-center"
          >
            <div className="my-auto flex w-full flex-col items-center">
            {isTurningAnswer ? (
              <div className="space-y-3 [@media(max-height:540px)]:space-y-2">
                <div
                  className="mx-auto h-px w-10 bg-[#c29b5f]/65 dark:bg-[#d7b982]/60"
                  aria-hidden="true"
                />
                <div className="font-oracle text-3xl tracking-widest text-[#b6a68d] dark:text-[#6f798c] [@media(max-height:540px)]:text-2xl">
                  {toChineseUppercaseNumber(toPage)}
                </div>
                <div
                  className="mx-auto h-px w-10 bg-[#c29b5f]/65 dark:bg-[#d7b982]/60"
                  aria-hidden="true"
                />
              </div>
            ) : currentRecord ? (
              <div
                key={currentRecord.id}
                className="reveal-ink flex max-w-[16rem] flex-col items-center space-y-5 sm:max-w-[20rem] [@media(max-height:540px)]:space-y-2.5"
              >
                <div
                  className="mx-auto h-px w-12 bg-gradient-to-r from-transparent via-[#c29b5f] to-transparent dark:via-[#d7b982]"
                  aria-hidden="true"
                />
                <div className="flex flex-col items-center gap-2.5 [@media(max-height:540px)]:gap-1">
                  <h2 className="font-oracle text-balance text-[clamp(1.75rem,3vw,2.4rem)] font-semibold leading-[1.45] tracking-[0.04em] text-[#1e1812] dark:text-[#f2ede2] [@media(max-height:540px)]:text-xl [@media(max-height:540px)]:leading-[1.38]">
                    <button
                      type="button"
                      data-testid="answer-copy-text"
                      onClick={() => handleCopyAnswer(currentRecord.answer, 'zh')}
                      data-tooltip={answerCopiedFlash === 'zh' ? '已复制' : '轻点复制'}
                      data-tooltip-tone={answerCopiedFlash === 'zh' ? 'success' : undefined}
                      className={`cursor-pointer rounded-xl px-2.5 py-0.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982] ${
                        answerCopiedFlash === 'zh'
                          ? 'bg-[#2f7a44]/10 text-[#235d34] dark:bg-[#78be8a]/16 dark:text-[#a8e0b6]'
                          : 'hover:bg-[#231d17]/[0.06] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      {currentRecord.answer}
                    </button>
                  </h2>
                  {originalAnswer ? (
                    <button
                      type="button"
                      lang="en"
                      data-testid="answer-original-text"
                      onClick={() => handleCopyAnswer(originalAnswer, 'en')}
                      data-tooltip={answerCopiedFlash === 'en' ? '已复制' : '轻点复制英文'}
                      data-tooltip-tone={answerCopiedFlash === 'en' ? 'success' : undefined}
                      className={`font-engraved-italic max-w-[17.5rem] cursor-pointer rounded-lg px-2 py-0.5 text-balance text-[12px] leading-snug tracking-[0.14em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] sm:max-w-[21rem] sm:text-[13px] dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:text-[11px] ${
                        answerCopiedFlash === 'en'
                          ? 'bg-[#2f7a44]/10 text-[#235d34] dark:bg-[#78be8a]/16 dark:text-[#a8e0b6]'
                          : 'text-[#8a7860] hover:bg-[#231d17]/[0.05] dark:text-[#a8a394] dark:hover:bg-white/[0.07]'
                      }`}
                    >
                      {originalAnswer}
                    </button>
                  ) : null}
                </div>
                <div
                  className="mx-auto h-px w-12 bg-gradient-to-r from-transparent via-[#c29b5f] to-transparent dark:via-[#d7b982]"
                  aria-hidden="true"
                />
                <div className="flex flex-col items-center gap-2 pt-1 [@media(max-height:540px)]:gap-1 [@media(max-height:540px)]:pt-0.5">
                  <button
                    type="button"
                    disabled={isTurning}
                    onClick={onFlipAgain}
                    className="archival-btn-surface inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs tracking-wider transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:cursor-not-allowed disabled:opacity-45 dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:px-3 [@media(max-height:540px)]:text-[11px]"
                  >
                    <Shuffle className="h-3.5 w-3.5 [@media(max-height:540px)]:h-3 [@media(max-height:540px)]:w-3" aria-hidden="true" />
                    <span>再翻壹页</span>
                  </button>

                  {currentRecord.resolved ? (
                    <p
                      key={`ans-res-${currentRecord.id}-${resolvePopTick}`}
                      data-testid="answer-resolved-timestamp"
                      className={`inline-flex items-center gap-1 text-[10.5px] tabular-nums tracking-[0.03em] text-[#2f6d40] dark:text-[#89cc98] ${
                        justResolvedId === currentRecord.id ? 'resolve-ink-settle' : ''
                      }`}
                    >
                      <Check className="h-3 w-3 shrink-0 stroke-[2.5]" aria-hidden="true" />
                      <span
                        data-tooltip={
                          currentRecord.resolvedAt
                            ? formatDateTooltipByCalendar(currentRecord.resolvedAt, calendarFormat)
                            : undefined
                        }
                      >
                        {currentRecord.resolvedAt
                          ? `已解决 · ${formatDateByCalendar(currentRecord.resolvedAt, calendarFormat)}`
                          : '已解决'}
                      </span>
                    </p>
                  ) : null}

                  {isEditingNote ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        commitNoteDraft();
                      }}
                      className="mt-1 flex w-full max-w-[16rem] items-center gap-1.5 border-b border-[#8d6833]/45 pb-1 dark:border-[#d7b982]/45"
                    >
                      <input
                        type="text"
                        maxLength={60}
                        autoFocus
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelNoteDraft();
                          }
                        }}
                        placeholder="写下一句此刻批注…"
                        aria-label="手写批注"
                        className="font-oracle min-w-0 flex-1 bg-transparent text-center text-xs text-[#3b2f23] placeholder:text-[#9c8c76] focus:outline-none dark:text-[#eadbc0] dark:placeholder:text-[#7c879b]"
                      />
                      <button
                        type="submit"
                        aria-label="保存批注"
                        data-tooltip="保存"
                        className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#785624] hover:bg-[#8d6833]/12 dark:text-[#d7b982] dark:hover:bg-[#d7b982]/14"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={cancelNoteDraft}
                        aria-label="取消批注"
                        data-tooltip="取消"
                        className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#7d6f5f] hover:bg-[#231d17]/8 dark:text-[#94a0b5] dark:hover:bg-[#d7b982]/12"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </form>
                  ) : currentRecord.note ? (
                    <button
                      type="button"
                      onClick={() => openNoteEditor(currentRecord)}
                      data-tooltip="修改批注"
                      className="mt-1 flex max-w-[16rem] cursor-pointer flex-col items-center gap-0.5 text-[#725b3e]/90 transition-colors hover:text-[#4e3b24] dark:text-[#d7b982]/78 dark:hover:text-[#ebd4a6]"
                    >
                      <span className="font-oracle text-balance text-[12px] italic leading-relaxed">
                        注：{currentRecord.note}
                      </span>
                      {currentRecord.noteUpdatedAt ? (
                        <span
                          data-testid="note-timestamp"
                          data-tooltip={formatDateTooltipByCalendar(currentRecord.noteUpdatedAt, calendarFormat)}
                          className="text-[10px] tracking-[0.06em] opacity-70"
                        >
                          {formatDateByCalendar(currentRecord.noteUpdatedAt, calendarFormat)} 记
                        </span>
                      ) : null}
                    </button>
                  ) : null}

                  {activeChapterScope ? (
                    <div className="flex items-center gap-2 pt-0.5 text-[11px] text-[#7a6d5e] dark:text-[#8993a6] [@media(max-height:540px)]:text-[10px]">
                      <span>限定：{activeChapterScope.title}</span>
                      <button
                        type="button"
                        onClick={onClearChapter}
                        className="cursor-pointer text-[#8d6833] underline-offset-4 hover:underline dark:text-[#d7b982]"
                      >
                        恢复全书随机
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
            </div>
          </div>

          {currentRecord && !isTurningAnswer ? (
            <p
              data-testid="answer-disclaimer"
              className="mb-1.5 shrink-0 text-balance text-center text-[10px] leading-snug tracking-[0.02em] text-[#7c7060]/78 dark:text-[#8993a6]/78 [@media(max-height:540px)]:mb-0.5 [@media(max-height:540px)]:text-[9px]"
            >
              仅供参考，不构成建议；如需帮助请咨询相关领域专业人士
            </p>
          ) : null}

          <div
            data-testid="answer-footer-right"
            className="book-bar-bottom flex shrink-0 items-center justify-between gap-2 border-t border-[#231d17]/10 dark:border-[#d7b982]/14"
          >
            {/* 3 clean icon-only actions on bottom-left of right page */}
            {currentRecord && !isTurningAnswer ? (
              <div className="flex items-center gap-1 [@media(max-height:540px)]:gap-0.5">
                <button
                  type="button"
                  onClick={() => handleBookmarkClick(currentRecord.id)}
                  aria-pressed={currentRecord.isFavorite}
                  aria-label={currentRecord.isFavorite ? '移出书签' : '加上书签'}
                  data-tooltip={currentRecord.isFavorite ? '移出书签' : '加上书签'}
                  className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7 ${
                    currentRecord.isFavorite
                      ? 'bg-[#9d3a36]/14 text-[#8c2f2c] dark:bg-[#d2655d]/20 dark:text-[#f2a89f]'
                      : 'text-[#615547] hover:bg-[#231d17]/8 hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2]'
                  }`}
                >
                  <Bookmark
                    key={`bm-${bookmarkPopTick}-${currentRecord.isFavorite ? '1' : '0'}`}
                    className={`h-[17px] w-[17px] [@media(max-height:540px)]:h-[15px] [@media(max-height:540px)]:w-[15px] ${
                      currentRecord.isFavorite ? 'fill-current bookmark-icon-pop' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {onToggleQuestionResolved ? (
                  (() => {
                    const resolvable = canResolveRecord(currentRecord);
                    return (
                      <button
                        type="button"
                        data-testid="answer-resolved-toggle"
                        disabled={!resolvable}
                        onClick={() => handleResolveClick(currentRecord)}
                        aria-pressed={Boolean(currentRecord.resolved)}
                        aria-label={
                          !resolvable
                            ? '未附带具体问题，不可标记为已解决'
                            : currentRecord.resolved
                              ? '取消已解决'
                              : '标记已解决'
                        }
                        data-tooltip={
                          !resolvable
                            ? '未附带具体问题，不可标记'
                            : currentRecord.resolved
                              ? '取消已解决'
                              : '标记已解决'
                        }
                        className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3d7a4c] disabled:cursor-not-allowed disabled:opacity-35 dark:focus-visible:ring-[#78be8a] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7 ${
                          !resolvable
                            ? 'text-[#615547] dark:text-[#9ea7b8]'
                            : currentRecord.resolved
                              ? 'cursor-pointer bg-[#3d7a4c]/14 text-[#285a35] dark:bg-[#78be8a]/20 dark:text-[#9de0ad]'
                              : 'cursor-pointer text-[#615547] hover:bg-[#3d7a4c]/10 hover:text-[#285a35] dark:text-[#9ea7b8] dark:hover:bg-[#78be8a]/14 dark:hover:text-[#9de0ad]'
                        }`}
                      >
                        {currentRecord.resolved && justResolvedId === currentRecord.id ? (
                          <span
                            key={`ans-ring-${resolvePopTick}`}
                            aria-hidden="true"
                            className="resolve-seal-ring"
                          />
                        ) : null}
                        <Check
                          key={`ans-chk-${resolvePopTick}-${currentRecord.resolved ? '1' : '0'}`}
                          className={`h-[17px] w-[17px] [@media(max-height:540px)]:h-[15px] [@media(max-height:540px)]:w-[15px] ${
                            currentRecord.resolved
                              ? `stroke-[2.5] ${justResolvedId === currentRecord.id ? 'resolve-check-pop' : ''}`
                              : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })()
                ) : null}
                {onUpdateNote ? (
                  <button
                    type="button"
                    onClick={() =>
                      isEditingNote ? cancelNoteDraft() : openNoteEditor(currentRecord)
                    }
                    aria-pressed={isEditingNote}
                    aria-label={currentRecord.note ? '修改批注' : '题写批注'}
                    data-tooltip={currentRecord.note ? '修改批注' : '题写批注'}
                    className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7 ${
                      isEditingNote || currentRecord.note
                        ? 'text-[#8d6833] hover:bg-[#8d6833]/10 dark:text-[#d7b982] dark:hover:bg-[#d7b982]/14'
                        : 'text-[#615547] hover:bg-[#231d17]/8 hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2]'
                    }`}
                  >
                    <PenLine
                      className="h-[16px] w-[16px] [@media(max-height:540px)]:h-[14px] [@media(max-height:540px)]:w-[14px]"
                      aria-hidden="true"
                    />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => onOpenKeepsake(currentRecord, 'single')}
                  aria-label="分享此页"
                  data-tooltip="分享此页"
                  className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#615547] transition-colors hover:bg-[#231d17]/8 hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:text-[#9ea7b8] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
                >
                  <Share2 className="h-[16.5px] w-[16.5px] [@media(max-height:540px)]:h-[14.5px] [@media(max-height:540px)]:w-[14.5px]" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <span aria-hidden="true" />
            )}

            <span className="text-xs font-medium tracking-wider text-[#6a5e50] dark:text-[#d7b982] [@media(max-height:540px)]:text-[11px]">
              {isTurningAnswer
                ? formatPageNumber(toPage)
                : currentRecord
                  ? formatRecordPageLabel(currentRecord)
                  : '—'}
            </span>
          </div>
        </section>
      </div>
    );
  };

  const burnHiddenStyle =
    resetAnimState === 'burning' || resetAnimState === 'interlude'
      ? { visibility: 'hidden' as const, opacity: 0 }
      : undefined;

  return (
    <div
      ref={bookStageRef}
      className="book-stage relative flex w-full items-center justify-center"
      data-testid="book-stage"
      data-phase={phase}
      data-spread={spreadKind}
      data-left-stack={geometry.leftStackPx}
      data-right-stack={geometry.rightStackPx}
      data-page={virtualPage}
      data-plate={plateAsset.src}
      data-theme={activeThemeId}
      data-reduced-motion={reducedMotion ? 'reduce' : 'no-preference'}
      data-bookmarked={isBookmarked ? 'true' : 'false'}
      data-reset-anim={resetAnimState}
    >
      {/* ─── ANTIQUE LEATHER TOME (Portrait pans a camera across one half-page; Landscape & Desktop show full 2-page spread) ─── */}
      <div
        ref={bookAssemblyRef}
        data-camera-side={isClosedVisual ? 'right' : cameraSide}
        style={{ ['--book-patina' as string]: String(patinaLevel) }}
        className={`book-assembly book-frame-size ${
          isClosedVisual
            ? 'book-assembly-closed'
            : `book-assembly-open ${cameraSide === 'left' ? 'book-camera-left' : 'book-camera-right'}`
        } ${
          resetAnimState === 'burning'
            ? 'book-burning-vanish pointer-events-none'
            : resetAnimState === 'rebirth'
              ? 'book-rebirth-enter'
              : ''
        }`}
      >
        {/* LEFT desk contact AO + soft diagonal walnut-table penumbra (reveals smoothly with left board) */}
        <div
          aria-hidden="true"
          className={`book-open-only book-shadow-host pointer-events-none absolute -top-10 right-[48%] -bottom-24 -left-16 z-0 transition-opacity duration-300 ${leftBoardStateClass}`}
        >
          <div className="book-table-penumbra absolute inset-0" />
          <div className="book-table-contact absolute top-8 right-0 bottom-16 left-12" />
        </div>

        {/* RIGHT / CLOSED-BOOK desk contact AO + soft diagonal walnut-table penumbra */}
        <div
          aria-hidden="true"
          className="book-cover-desk-shadow book-shadow-host pointer-events-none absolute -top-10 -right-28 -bottom-24 left-[42%] z-0"
        >
          <div className="book-table-penumbra absolute inset-0" />
          <div className="book-table-contact absolute top-8 right-20 bottom-16 left-4" />
        </div>

        {/* LEFT backing leather board & rounded stack */}
        <div
          aria-hidden="true"
          className={`book-open-only book-board-left-pad pointer-events-none absolute inset-y-0 left-0 z-10 w-1/2 rounded-l-[22px] bg-[#1a2436] p-3 pr-0 book-desk-shadow-open ${leftBoardStateClass}`}
        >
          <div
            style={{ boxShadow: leftStackShadow }}
            className="book-stack-layer h-full w-full rounded-l-[12px] bg-[#ece3d0] transition-[box-shadow,background-color] duration-500 dark:bg-[#1e2636]"
          />
        </div>

        {/* Dedicated outer shadow layers positioned BEHIND side bookmark tabs (z-[8]) */}
        <div
          aria-hidden="true"
          className={`book-open-only pointer-events-none absolute inset-y-0 left-1/2 z-[4] w-1/2 rounded-r-[22px] book-desk-shadow-open transition-opacity duration-200 ${
            phase === 'closed' ? 'opacity-0' : 'opacity-100'
          }`}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-1/2 z-[4] w-1/2 rounded-l-[10px] rounded-r-[20px] book-desk-outer-shadow-closed transition-opacity duration-200 ${
            phase === 'closed' ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* RIGHT backing leather board & rounded stack (outer shadow rendered at z-[4] behind side tabs) */}
        <div
          aria-hidden="true"
          className={`book-open-only book-board-right-pad pointer-events-none absolute inset-y-0 left-1/2 z-10 w-1/2 rounded-r-[22px] bg-[#1a2436] p-3 pl-0 transition-opacity duration-200 book-board-bevel-open ${
            phase === 'closed' ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div
            style={{ boxShadow: rightStackShadow }}
            className="book-stack-layer h-full w-full rounded-r-[12px] bg-[#ece3d0] transition-[box-shadow,background-color] duration-500 dark:bg-[#1e2636]"
          />
        </div>

        {/* Resting under-book crimson silk tail tucked beneath the spine boards — exact same bottom Y as foreground cover */}
        {phase !== 'closed' ? (
          <div
            data-testid="spine-ribbon-tail"
            aria-hidden="true"
            className={`book-open-only spine-silk-ribbon-under pointer-events-none absolute -bottom-[22px] left-1/2 z-[5] h-12 w-[16px] ${
              isClosedVisual ? 'opacity-0' : 'opacity-100'
            }`}
          />
        ) : null}

        {/* Foreground single-piece silk bookmark ribbon draping down the crease and wrapping OVER the bottom book edge */}
        {phase !== 'closed' && displaySpreadKind === 'answer' ? (
          <div
            key={`fg-bm-${currentRecord?.id ?? 'none'}-${ribbonAnim}`}
            data-testid="spine-ribbon-foreground"
            data-ribbon-anim={ribbonAnim}
            aria-hidden="true"
            className={`book-open-only book-spine-ribbon-fg spine-silk-ribbon-foreground pointer-events-none absolute top-[12px] -bottom-[22px] left-1/2 z-30 w-[16px] ${
              ribbonAnim === 'in'
                ? 'spine-silk-ribbon-foreground-in'
                : ribbonAnim === 'out'
                  ? 'spine-silk-ribbon-foreground-out'
                  : 'spine-silk-ribbon-foreground-idle'
            }`}
          />
        ) : null}

        {/* Inner two-page curved cotton spread */}
        <div
          ref={spreadInsetRef}
          inert={isClosedVisual}
          aria-hidden={isClosedVisual || undefined}
          style={burnHiddenStyle}
          className={`book-open-only book-spread-inset absolute inset-3 z-20 overflow-clip rounded-[12px] ${spreadClipClass}`}
        >
          <div
            aria-hidden="true"
            style={{
              left: `calc(50% + ${geometry.gutterShiftPct}%)`,
              background: isDarkMode
                ? `linear-gradient(to right, transparent 0%, rgba(2,4,10,${Math.min(0.42, geometry.leftShadowAlpha + 0.14)}) 46%, rgba(0,0,0,0.58) 50%, rgba(2,4,10,${Math.min(0.42, geometry.rightShadowAlpha + 0.14)}) 54%, transparent 100%)`
                : `linear-gradient(to right, transparent 0%, rgba(44,30,16,${Math.min(0.2, geometry.leftShadowAlpha * 0.85)}) 46%, rgba(26,17,8,0.28) 50%, rgba(44,30,16,${Math.min(0.2, geometry.rightShadowAlpha * 0.85)}) 54%, transparent 100%)`,
            }}
            className="book-spine-gutter pointer-events-none absolute inset-y-0 z-20 -translate-x-1/2 transition-[left,background] duration-500"
          />

          <div
            onTouchStart={(e) => {
              if (phase !== 'open') return;
              if (!isPortraitPhone && spreadKind !== 'answer') return;
              const target = e.target as HTMLElement | null;
              if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
              const touch = e.touches[0];
              if (touch) {
                touchStartRef.current = { x: touch.clientX, y: touch.clientY };
              }
            }}
            onTouchEnd={(e) => {
              const start = touchStartRef.current;
              touchStartRef.current = null;
              if (!start || phase !== 'open') return;
              const touch = e.changedTouches[0];
              if (!touch) return;
              const dx = touch.clientX - start.x;
              const dy = touch.clientY - start.y;
              if (Math.abs(dy) >= 48 || Math.abs(dx) < 56) return;
              if (isPortraitPhone) {
                // Camera-pan gesture: keep the book still, pan left/right across the spine
                setCameraSide(dx < 0 ? 'right' : 'left');
                return;
              }
              if (spreadKind !== 'answer') return;
              if (dx < 0) {
                onFlipAgain();
              } else {
                onPrevRecord?.();
              }
            }}
            className={`grid h-full w-full grid-cols-2 grid-rows-[minmax(0,1fr)] ${
              isMaskingUtilityInk ? 'spread-ink-hidden' : 'spread-ink-visible'
            }`}
          >
            {renderSpreadContent()}
          </div>

          {phase === 'turning' ? (
            <div
              key={flipTick}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30"
            >
              {intermediatePages.map((pg, idx) => (
                <div
                  key={`${flipTick}-${idx}`}
                  style={{
                    animationDelay: `${idx * flipPlan.staggerMs}ms`,
                    ['--leaf-duration' as string]: `${LEAF_ANIM_MS}ms`,
                  }}
                  className={`absolute inset-y-0 w-1/2 border border-[#d6c8ae]/75 shadow-[-10px_0_24px_rgba(22,14,6,0.22)] dark:border-[#2a3448]/85 ${
                    flipPlan.direction === 'forward'
                      ? 'flip-leaf-forward'
                      : 'flip-leaf-backward'
                  }`}
                >
                  <div className="flex h-full items-end justify-start px-8 py-7 text-[11px] tracking-wider text-[#94836c]/65 dark:text-[#7c889e]/65">
                    {toChineseUppercaseNumber(pg)}
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {/* Always-present 5 right-edge silk bookmark tabs ("翻开" when closed, "合上" when open) */}
        <nav
          aria-label="书页书签"
          style={burnHiddenStyle}
          className={`book-tabs-nav absolute z-[8] flex flex-col gap-2 transition-[right] duration-300 [@media(max-height:540px)]:gap-1.5 ${
            isClosedVisual
              ? '-right-[60px] [@media(max-height:540px)]:-right-[56px]'
              : '-right-[52px] [@media(max-height:540px)]:-right-[48px]'
          }`}
        >
          {ribbonTabs.map((tab) => {
            const isToggleTab = tab.id === 'toggle';
            const active = !isClosedVisual && tab.id === spreadKind;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'toggle') {
                    if (isClosedVisual) {
                      onOpenFromCover();
                    } else {
                      onCloseBook();
                    }
                  } else {
                    onOpenSpread(tab.id);
                  }
                }}
                aria-current={active ? 'page' : undefined}
                data-active={active ? 'true' : 'false'}
                data-kind={isToggleTab && isClosedVisual ? 'open' : 'normal'}
                className="ribbon-tab ribbon-tab-themed flex h-11 w-11 cursor-pointer items-center justify-center rounded-r-xl border border-l-0 text-xs tracking-widest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6b47c]"
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Single-clock 3D Front Leather Cover Leaf pivoting smoothly on the spine */}
        <div
          inert={!isClosedVisual}
          aria-hidden={!isClosedVisual || undefined}
          className={`book-front-cover-leaf absolute inset-y-0 left-1/2 w-1/2 ${coverStateClass}`}
        >
          <div
            className={`book-cover-face book-cover-bevel-closed absolute inset-0 rounded-l-[10px] rounded-r-[20px] ${coverOuterClass}`}
          >
            <div
              aria-hidden="true"
              className={`closed-page-edge pointer-events-none absolute top-[10px] -right-[8px] bottom-[10px] w-[9px] rounded-r-[10px] transition-opacity duration-200 ${
                phase === 'closed' ? 'opacity-100' : 'opacity-0'
              }`}
            />
            <CoverFaceContent
              question={question}
              questionError={questionError}
              coverImgError={coverImgError}
              afterglow={afterglow}
              showPortraitRotateIntro={isPortraitPhone && phase === 'closed' && showRotateHint}
              onDismissRotateIntro={() => setShowRotateHint(false)}
              onCoverImgError={() => setCoverImgError(true)}
              onChangeQuestion={onChangeQuestion}
              onSubmitFlip={onSubmitFlip}
              onRandomFlip={onRandomFlip}
              disabled={phase === 'opening' || phase === 'closing'}
              calendarFormat={calendarFormat}
              reducedMotion={reducedMotion}
            />
          </div>

          <div
            aria-hidden="true"
            className={`book-open-only book-cover-inside absolute inset-0 rounded-l-[20px] rounded-r-[10px] border border-[#c29b5f]/28 bg-[#182436] p-4 shadow-inner ${coverInnerClass}`}
          >
            <div className="flex h-full w-full items-center justify-center rounded-[12px] border border-[#c29b5f]/24 bg-[radial-gradient(circle_at_50%_40%,rgba(194,155,95,0.14),transparent_72%)]">
              <span className="font-oracle text-sm tracking-[0.38em] text-[#d9bb87]/50">
                答案之書
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Portrait-only slim silk bookmarks hanging directly beneath the book edge + quiet page-pan switch */}
      {isPortraitPhone ? (
        <div
          data-testid="portrait-camera-dock"
          style={burnHiddenStyle}
          className={`relative z-40 flex flex-col items-center ${
            resetAnimState === 'burning' ? 'book-burning-vanish pointer-events-none' : ''
          }`}
        >
          <nav
            aria-label="竖屏书页书签"
            className="flex items-start justify-center gap-1"
          >
            {ribbonTabs.map((tab) => {
              const isToggleTab = tab.id === 'toggle';
              const active = !isClosedVisual && tab.id === spreadKind;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (tab.id === 'toggle') {
                      if (isClosedVisual) {
                        onOpenFromCover();
                      } else {
                        onCloseBook();
                      }
                    } else {
                      onOpenSpread(tab.id);
                    }
                  }}
                  aria-current={active ? 'page' : undefined}
                  data-active={active ? 'true' : 'false'}
                  data-kind={isToggleTab && isClosedVisual ? 'open' : 'normal'}
                  className="ribbon-tab-mobile-themed flex h-8 min-w-[48px] cursor-pointer items-center justify-center rounded-b-[10px] border border-t-0 px-2.5 text-[11px] tracking-[0.12em] transition-transform duration-150 active:translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d6b47c]"
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {!isClosedVisual ? (
            <div
              role="group"
              aria-label="镜头切换左右书页"
              className="portrait-camera-dock mt-3 inline-flex items-center gap-0.5 rounded-full border p-0.5 text-[10.5px]"
            >
              {(
                [
                  {
                    id: 'left' as const,
                    label:
                      spreadKind === 'answer'
                        ? '问页'
                        : spreadKind === 'index'
                          ? '前卷'
                          : spreadKind === 'history'
                            ? '列表'
                            : '说明',
                  },
                  {
                    id: 'right' as const,
                    label:
                      spreadKind === 'answer'
                        ? '答页'
                        : spreadKind === 'index'
                          ? '后卷'
                          : spreadKind === 'history'
                            ? '详情'
                            : '设置',
                  },
                ]
              ).map((sideOpt) => {
                const active = cameraSide === sideOpt.id;
                return (
                  <button
                    key={sideOpt.id}
                    type="button"
                    aria-pressed={active}
                    data-active={active ? 'true' : 'false'}
                    onClick={() => setCameraSide(sideOpt.id)}
                    className={`portrait-camera-btn cursor-pointer rounded-full border border-transparent px-3 py-0.5 tracking-[0.12em] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982] ${
                      active ? 'font-medium' : ''
                    }`}
                  >
                    {sideOpt.label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

    </div>
  );
}
