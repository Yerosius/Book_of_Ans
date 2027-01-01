import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FolderArchive,
  HelpCircle,
  LayoutGrid,
  List,
  Maximize2,
  PenLine,
  QrCode,
  X,
} from 'lucide-react';
import type { BookThemeId, KeepsakeShareMode, ReadingRecord } from '../types/oracle';
import {
  canvasToPngBytes,
  renderSingleKeepsakeCardToCanvas,
  renderTimelineCardToCanvas,
} from '../utils/keepsakeCanvas';
import {
  getSameQuestionSeries,
  toChineseUppercaseNumber,
  type CalendarDateFormat,
} from '../utils/oracle';
import { resolvePlateAsset } from '../utils/plates';
import { BOOK_THEMES } from '../utils/themes';
import { createZipArchive, sanitizeArchiveFilename, type ZipArchiveEntry } from '../utils/zip';
import { KeepsakeFullscreenDialog } from './KeepsakeFullscreenDialog';

const KEEPSAKE_QR_PREF_KEY = 'book_of_answers_keepsake_qr_v1';
const KEEPSAKE_HIDE_QUESTION_PREF_KEY = 'book_of_answers_keepsake_hide_question_v1';
const KEEPSAKE_HIDE_TIME_PREF_KEY = 'book_of_answers_keepsake_hide_time_v1';
const KEEPSAKE_TIME_FORMAT_PREF_KEY = 'book_of_answers_keepsake_time_format_v1';
const KEEPSAKE_SHOW_NOTE_PREF_KEY = 'book_of_answers_keepsake_show_note_v1';
const KEEPSAKE_SHOW_STATUS_PREF_KEY = 'book_of_answers_keepsake_show_status_v1';

type TimelineShareTab = 'compact' | 'individual';

interface KeepsakeDialogProps {
  record: ReadingRecord | null;
  history: ReadingRecord[];
  customSeries?: ReadingRecord[];
  initialMode?: KeepsakeShareMode;
  defaultThemeId: BookThemeId;
  onClose: () => void;
}

function loadImageOptional(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
    if (img.complete && img.naturalWidth > 0) {
      resolve(img);
    }
  });
}

export function KeepsakeDialog({
  record,
  history,
  customSeries,
  initialMode = 'single',
  defaultThemeId,
  onClose,
}: KeepsakeDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [selectedThemeId, setSelectedThemeId] = useState<BookThemeId>(defaultThemeId);
  const [timelineTab, setTimelineTab] = useState<TimelineShareTab>('compact');
  const [activeSeriesIndex, setActiveSeriesIndex] = useState<number>(0);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [isFullscreenOpen, setIsFullscreenOpen] = useState(false);
  const [renderTick, setRenderTick] = useState(0);
  const [showQr, setShowQr] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem(KEEPSAKE_QR_PREF_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [hideQuestion, setHideQuestion] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(KEEPSAKE_HIDE_QUESTION_PREF_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [hideTime, setHideTime] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(KEEPSAKE_HIDE_TIME_PREF_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [timeFormat, setTimeFormat] = useState<CalendarDateFormat>(() => {
    if (typeof window === 'undefined') return 'ganzhi';
    try {
      return window.localStorage.getItem(KEEPSAKE_TIME_FORMAT_PREF_KEY) === 'gregorian'
        ? 'gregorian'
        : 'ganzhi';
    } catch {
      return 'ganzhi';
    }
  });
  const [isTimeMenuOpen, setIsTimeMenuOpen] = useState(false);
  const timeMenuRef = useRef<HTMLDivElement>(null);
  const [showNote, setShowNote] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(KEEPSAKE_SHOW_NOTE_PREF_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [showStatus, setShowStatus] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem(KEEPSAKE_SHOW_STATUS_PREF_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [fontsReadyTick, setFontsReadyTick] = useState(0);
  const [loadedPlateImg, setLoadedPlateImg] = useState<HTMLImageElement | null>(null);

  const sameQuestionSeries = useMemo(() => {
    if (customSeries && customSeries.length >= 2) {
      return [...customSeries].sort((a, b) => a.createdAt - b.createdAt);
    }
    return record ? getSameQuestionSeries(history, record) : [];
  }, [customSeries, history, record]);
  const isMixedQuestions = useMemo(() => {
    if (sameQuestionSeries.length < 2) return false;
    const firstKey = sameQuestionSeries[0].isSilentQuestion
      ? '__silent__'
      : sameQuestionSeries[0].question.trim();
    return sameQuestionSeries.some((item) => {
      const key = item.isSilentQuestion ? '__silent__' : item.question.trim();
      return key !== firstKey;
    });
  }, [sameQuestionSeries]);
  const hasSeries = sameQuestionSeries.length >= 2;
  const isTimelineEntry = initialMode === 'timeline' && hasSeries;
  const isCompactTimeline = isTimelineEntry && timelineTab === 'compact';
  const isIndividualSeries = isTimelineEntry && timelineTab === 'individual';
  const effectiveCanvasMode: KeepsakeShareMode = isCompactTimeline ? 'timeline' : 'single';

  const safeSeriesIndex = Math.max(
    0,
    Math.min(activeSeriesIndex, Math.max(0, sameQuestionSeries.length - 1)),
  );
  const displayedRecord = isIndividualSeries
    ? sameQuestionSeries[safeSeriesIndex] ?? record
    : record;

  const plateAsset = useMemo(
    () =>
      displayedRecord
        ? resolvePlateAsset(displayedRecord.plateIndex, displayedRecord.id, displayedRecord)
        : null,
    [displayedRecord],
  );

  // Persist share card display preferences locally
  useEffect(() => {
    try {
      window.localStorage.setItem(KEEPSAKE_QR_PREF_KEY, String(showQr));
    } catch {
      // Ignore storage errors
    }
  }, [showQr]);

  useEffect(() => {
    try {
      window.localStorage.setItem(KEEPSAKE_HIDE_QUESTION_PREF_KEY, String(hideQuestion));
    } catch {
      // Ignore storage errors
    }
  }, [hideQuestion]);

  useEffect(() => {
    try {
      window.localStorage.setItem(KEEPSAKE_HIDE_TIME_PREF_KEY, String(hideTime));
    } catch {
      // Ignore storage errors
    }
  }, [hideTime]);

  useEffect(() => {
    try {
      window.localStorage.setItem(KEEPSAKE_TIME_FORMAT_PREF_KEY, timeFormat);
    } catch {
      // Ignore storage errors
    }
  }, [timeFormat]);

  useEffect(() => {
    if (!isTimeMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        timeMenuRef.current &&
        event.target instanceof Node &&
        !timeMenuRef.current.contains(event.target)
      ) {
        setIsTimeMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setIsTimeMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isTimeMenuOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem(KEEPSAKE_SHOW_NOTE_PREF_KEY, String(showNote));
    } catch {
      // Ignore storage errors
    }
  }, [showNote]);

  useEffect(() => {
    try {
      window.localStorage.setItem(KEEPSAKE_SHOW_STATUS_PREF_KEY, String(showStatus));
    } catch {
      // Ignore storage errors
    }
  }, [showStatus]);

  // Reset theme, tab, and carousel position when dialog opens for a new record/mode
  useEffect(() => {
    if (record) {
      setSelectedThemeId(defaultThemeId);
      setTimelineTab('compact');
      const idx = sameQuestionSeries.findIndex((item) => item.id === record.id);
      setActiveSeriesIndex(idx >= 0 ? idx : 0);
    } else {
      setIsFullscreenOpen(false);
      setIsTimeMenuOpen(false);
    }
  }, [record, defaultThemeId, initialMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load matched copperplate engraving image for the currently displayed single card
  useEffect(() => {
    if (!plateAsset) {
      setLoadedPlateImg(null);
      return;
    }
    let cancelled = false;
    loadImageOptional(plateAsset.src).then((img) => {
      if (!cancelled) {
        setLoadedPlateImg(img);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [plateAsset]);

  useEffect(() => {
    if (!record || typeof document === 'undefined' || !document.fonts?.ready) return;
    let cancelled = false;
    document.fonts.ready.then(() => {
      if (!cancelled) {
        setFontsReadyTick((prev) => prev + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [record]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (record) {
      if (!dialog.open) {
        previousFocusRef.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    }
  }, [record]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!record || !displayedRecord) {
      canvas.width = 0;
      canvas.height = 0;
      return;
    }

    const theme = BOOK_THEMES.find((t) => t.id === selectedThemeId) ?? BOOK_THEMES[0];
    if (isCompactTimeline && sameQuestionSeries.length >= 2) {
      renderTimelineCardToCanvas(canvas, {
        series: sameQuestionSeries,
        theme,
        hideQuestion,
        hideTime,
        showNote,
        showStatus,
        timeFormat,
      });
    } else {
      renderSingleKeepsakeCardToCanvas(canvas, {
        record: displayedRecord,
        theme,
        showQr,
        hideQuestion,
        hideTime,
        showNote,
        showStatus,
        timeFormat,
        loadedPlateImg,
        plateAsset,
      });
    }
    setRenderTick((prev) => prev + 1);
  }, [
    record,
    displayedRecord,
    isCompactTimeline,
    sameQuestionSeries,
    selectedThemeId,
    showQr,
    hideQuestion,
    hideTime,
    timeFormat,
    showNote,
    showStatus,
    fontsReadyTick,
    loadedPlateImg,
    plateAsset,
  ]);

  const handleDownload = () => {
    if (!canvasRef.current || !displayedRecord) return;
    const canvas = canvasRef.current;
    const filename = isCompactTimeline
      ? isMixedQuestions
        ? `答案之書-所选合集-${sameQuestionSeries.length}则-${selectedThemeId}.png`
        : `答案之書-同问时间线-${sanitizeArchiveFilename(displayedRecord.question, 16)}-${selectedThemeId}.png`
      : `答案之書-第${String(displayedRecord.page).padStart(3, '0')}页-${selectedThemeId}.png`;
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = filename;
        link.href = url;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, 'image/png');
      return;
    }
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleExportSeriesZip = async () => {
    if (!record || sameQuestionSeries.length < 2 || isExportingZip) return;
    setIsExportingZip(true);
    try {
      const theme = BOOK_THEMES.find((t) => t.id === selectedThemeId) ?? BOOK_THEMES[0];
      const offCanvas = document.createElement('canvas');
      const entries: ZipArchiveEntry[] = [];

      // 1. Chronological compact timeline overview image (no QR)
      renderTimelineCardToCanvas(offCanvas, {
        series: sameQuestionSeries,
        theme,
        hideQuestion,
        hideTime,
        showNote,
        showStatus,
        timeFormat,
      });
      entries.push({
        filename: isMixedQuestions
          ? `00-所选合集-${sameQuestionSeries.length}则.png`
          : `00-同问时间线-${sanitizeArchiveFilename(record.question, 18)}.png`,
        data: await canvasToPngBytes(offCanvas),
        modifiedAt: new Date(sameQuestionSeries[sameQuestionSeries.length - 1].createdAt),
      });

      // 2. Individual high-res keepsake card for every reading in chronological order
      for (let idx = 0; idx < sameQuestionSeries.length; idx += 1) {
        const item = sameQuestionSeries[idx];
        const asset = resolvePlateAsset(item.plateIndex, item.id, item);
        const plateImg = await loadImageOptional(asset.src);
        renderSingleKeepsakeCardToCanvas(offCanvas, {
          record: item,
          theme,
          showQr,
          hideQuestion,
          hideTime,
          showNote,
          showStatus,
          timeFormat,
          loadedPlateImg: plateImg,
          plateAsset: asset,
        });
        const seq = String(idx + 1).padStart(2, '0');
        const pageStr = String(item.page).padStart(3, '0');
        entries.push({
          filename: `${seq}-第${pageStr}页-${sanitizeArchiveFilename(item.answer, 14)}.png`,
          data: await canvasToPngBytes(offCanvas),
          modifiedAt: new Date(item.createdAt),
        });
      }

      offCanvas.width = 0;
      offCanvas.height = 0;

      const zipBytes = createZipArchive(entries);
      const blob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = isMixedQuestions
        ? `答案之書-所选图集-${sameQuestionSeries.length}张.zip`
        : `答案之書-同问图集-${sanitizeArchiveFilename(record.question, 18)}.zip`;
      link.href = url;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    } finally {
      setIsExportingZip(false);
    }
  };

  const activeTheme = BOOK_THEMES.find((t) => t.id === selectedThemeId) ?? BOOK_THEMES[0];
  const dialogTitle = isTimelineEntry
    ? isMixedQuestions
      ? '分享合集'
      : '分享时间线'
    : '分享此页';
  const fullscreenModeLabel = isCompactTimeline
    ? isMixedQuestions
      ? '合集长图预览'
      : '同问时间线预览'
    : isIndividualSeries
      ? `逐张签卡预览 (${safeSeriesIndex + 1}/${sameQuestionSeries.length})`
      : '单页签卡预览';

  return (
    <>
      <dialog
        ref={dialogRef}
        aria-labelledby="keepsake-dialog-title"
        onCancel={(e) => {
          e.preventDefault();
          onClose();
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current) onClose();
        }}
        className="keepsake-dialog-shell paper-scroll m-auto max-h-[92dvh] w-[min(92vw,420px)] overflow-y-auto rounded-2xl border border-[#231d17]/15 bg-[#f7f2e8] p-4 text-[#231d17] shadow-2xl backdrop:bg-black/72 sm:p-5 dark:border-[#d7b982]/24 dark:bg-[#141a26] dark:text-[#f2ede2]"
      >
        {/* Row 1: Uncrowded title bar */}
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-[#231d17]/10 pb-2.5 dark:border-[#d7b982]/16">
          <div className="flex min-w-0 items-baseline gap-2">
            <h3
              id="keepsake-dialog-title"
              className="font-oracle shrink-0 whitespace-nowrap text-base font-medium tracking-wider text-[#231d17] sm:text-lg dark:text-[#f2ede2]"
            >
              {dialogTitle}
            </h3>
            {isTimelineEntry ? (
              <span className="truncate whitespace-nowrap text-xs text-[#7c7060] dark:text-[#98a2b4]">
                · 共 {toChineseUppercaseNumber(sameQuestionSeries.length)} {isMixedQuestions ? '则' : '次回响'}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭分享窗口"
            data-tooltip="关闭"
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#6a5e50] transition-colors hover:bg-[#231d17]/8 hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] dark:text-[#98a2b4] dark:hover:bg-[#d7b982]/12 dark:hover:text-[#f2ede2]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Row 2 (only in timeline share entry): 紧凑 vs 逐张 */}
        {isTimelineEntry ? (
          <div
            role="tablist"
            aria-label="时间线分享样式"
            className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-[#8d6833]/20 bg-[#efe8d9]/65 p-1 text-xs dark:border-[#d7b982]/18 dark:bg-[#0e131d]/75"
          >
            <button
              type="button"
              role="tab"
              data-testid="share-mode-compact"
              aria-selected={timelineTab === 'compact'}
              onClick={() => setTimelineTab('compact')}
              className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] ${
                timelineTab === 'compact'
                  ? 'archival-btn-active font-medium'
                  : 'text-[#5c5043] hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:text-[#f2ede2]'
              }`}
            >
              <List className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>紧凑</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="share-mode-individual"
              aria-selected={timelineTab === 'individual'}
              onClick={() => setTimelineTab('individual')}
              className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] ${
                timelineTab === 'individual'
                  ? 'archival-btn-active font-medium'
                  : 'text-[#5c5043] hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:text-[#f2ede2]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>逐张</span>
            </button>
          </div>
        ) : null}

        {/* Focal artwork preview — click or tap to open fullscreen zoomed viewer */}
        <div
          className={`group relative ${
            isCompactTimeline
              ? 'w-full'
              : 'mx-auto w-full max-w-[264px] sm:max-w-[300px]'
          }`}
        >
          <div
            className={
              isCompactTimeline
                ? 'paper-scroll max-h-[34dvh] overflow-y-auto rounded-xl border border-[#231d17]/12 shadow-sm sm:max-h-[42dvh] dark:border-[#d7b982]/18'
                : 'aspect-[3/4] w-full overflow-hidden rounded-xl border border-[#231d17]/12 shadow-sm dark:border-[#d7b982]/18'
            }
          >
            <button
              type="button"
              data-testid="keepsake-preview-trigger"
              aria-label={isCompactTimeline ? '全屏放大预览同问时间线' : '全屏放大预览签卡'}
              data-tooltip="放大预览"
              onClick={() => {
                if (displayedRecord) setIsFullscreenOpen(true);
              }}
              className="block w-full cursor-zoom-in border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#b08d57]"
            >
              <canvas
                ref={canvasRef}
                role="img"
                data-testid="keepsake-canvas"
                data-share-mode={effectiveCanvasMode}
                data-timeline-tab={isTimelineEntry ? timelineTab : 'single'}
                data-series-count={String(sameQuestionSeries.length)}
                data-series-index={isIndividualSeries ? String(safeSeriesIndex) : undefined}
                data-qr-enabled={!isCompactTimeline && showQr ? 'true' : 'false'}
                data-hide-question={hideQuestion ? 'true' : 'false'}
                data-hide-time={hideTime ? 'true' : 'false'}
                data-time-format={timeFormat}
                data-show-note={showNote ? 'true' : 'false'}
                data-show-status={showStatus ? 'true' : 'false'}
                className={`block h-auto w-full ${effectiveCanvasMode === 'single' ? 'aspect-[3/4]' : ''}`}
                aria-label={
                  displayedRecord
                    ? isCompactTimeline
                      ? isMixedQuestions
                        ? `合集长图分享预览（${activeTheme.label}，共 ${toChineseUppercaseNumber(sameQuestionSeries.length)} 则）`
                        : `同问时间线分享图预览（${activeTheme.label}，共 ${toChineseUppercaseNumber(sameQuestionSeries.length)} 次回响）`
                      : `分享签卡预览（${activeTheme.label}${showQr ? '，含直达二维码' : ''}）${
                          hideQuestion
                            ? ''
                            : `：${displayedRecord.isSilentQuestion ? '静默之问' : displayedRecord.question}`
                        }，答案：${displayedRecord.answer}`
                    : `可下载的答案之書分享图（${activeTheme.label}）`
                }
              />
            </button>
          </div>

          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#f5efe2]/35 bg-[#12161f]/62 text-[#f7f2e6] opacity-85 shadow-sm backdrop-blur-sm transition-opacity group-hover:opacity-100"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </span>
        </div>

        {/* Carousel controls for 逐张 mode */}
        {isIndividualSeries ? (
          <div className="mt-2.5 flex items-center justify-center gap-3">
            <button
              type="button"
              data-testid="series-prev-btn"
              disabled={safeSeriesIndex <= 0}
              aria-label="上一张签卡"
              onClick={() => setActiveSeriesIndex((prev) => Math.max(0, prev - 1))}
              className="archival-btn-surface inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span
              data-testid="series-counter"
              className="min-w-[3.5rem] text-center font-mono text-xs tabular-nums text-[#5c5043] dark:text-[#c7cfdd]"
            >
              {safeSeriesIndex + 1} / {sameQuestionSeries.length}
            </span>
            <button
              type="button"
              data-testid="series-next-btn"
              disabled={safeSeriesIndex >= sameQuestionSeries.length - 1}
              aria-label="下一张签卡"
              onClick={() =>
                setActiveSeriesIndex((prev) =>
                  Math.min(sameQuestionSeries.length - 1, prev + 1),
                )
              }
              className="archival-btn-surface inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {/* Paper palette selector */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="whitespace-nowrap text-xs tracking-wider text-[#6a5e50] dark:text-[#98a2b4]">
            底色 · <span className="text-[#231d17] dark:text-[#e6dcc8]">{activeTheme.label}</span>
          </span>
          <div role="group" aria-label="选择签卡底色" className="flex items-center gap-2">
            {BOOK_THEMES.map((theme) => {
              const active = theme.id === selectedThemeId;
              return (
                <button
                  key={theme.id}
                  type="button"
                  aria-label={theme.label}
                  aria-pressed={active}
                  data-tooltip={theme.label}
                  onClick={() => setSelectedThemeId(theme.id)}
                  style={{ backgroundColor: theme.swatch }}
                  className={`h-5.5 w-5.5 cursor-pointer rounded-full border transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] ${
                    active
                      ? 'scale-110 border-[#b08d57] ring-2 ring-[#b08d57]/60 ring-offset-2 ring-offset-[#f7f2e8] dark:border-[#d7b982] dark:ring-[#d7b982]/70 dark:ring-offset-[#141a26]'
                      : 'border-[#231d17]/22 dark:border-white/22'
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Content toggles: soft tactile chip highlight (NOT blinding solid gold slabs) */}
        <div
          role="group"
          aria-label="导出内容选项"
          className={`mt-2.5 grid gap-1 sm:gap-1.5 ${isCompactTimeline ? 'grid-cols-4' : 'grid-cols-5'}`}
        >
          {!isCompactTimeline ? (
            <button
              type="button"
              role="switch"
              aria-checked={showQr}
              aria-label="包含二维码"
              data-testid="qr-toggle"
              onClick={() => setShowQr((prev) => !prev)}
              className={`inline-flex h-8 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border px-1 text-[10.5px] tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] sm:gap-1 sm:px-1.5 sm:text-[11px] sm:tracking-wider ${
                showQr
                  ? 'archival-chip-active font-medium'
                  : 'archival-btn-surface opacity-75 hover:opacity-100'
              }`}
            >
              <QrCode className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span>二维码</span>
            </button>
          ) : null}

          <button
            type="button"
            role="switch"
            aria-checked={!hideQuestion}
            aria-label="包含提问"
            data-testid="show-question-toggle"
            onClick={() => setHideQuestion((prev) => !prev)}
            className={`inline-flex h-8 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border px-1 text-[10.5px] tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] sm:gap-1 sm:px-1.5 sm:text-[11px] sm:tracking-wider ${
              !hideQuestion
                ? 'archival-chip-active font-medium'
                : 'archival-btn-surface opacity-75 hover:opacity-100'
            }`}
          >
            <HelpCircle className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            <span>提问</span>
          </button>

          <div ref={timeMenuRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={isTimeMenuOpen}
              aria-label="选择时间纪年方式"
              data-testid="show-time-toggle"
              data-tooltip={
                hideTime
                  ? '隐藏时间'
                  : timeFormat === 'gregorian'
                    ? '公元纪年'
                    : '干支纪年'
              }
              onClick={() => setIsTimeMenuOpen((prev) => !prev)}
              className={`inline-flex h-8 w-full cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border px-1 text-[10.5px] tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] sm:px-1.5 sm:text-[11px] sm:tracking-wider ${
                !hideTime
                  ? 'archival-chip-active font-medium'
                  : 'archival-btn-surface opacity-75 hover:opacity-100'
              }`}
            >
              <Clock className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
              <span>{hideTime ? '时间' : timeFormat === 'gregorian' ? '公元' : '干支'}</span>
              <ChevronDown
                className={`h-2.5 w-2.5 shrink-0 opacity-70 transition-transform ${isTimeMenuOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            {isTimeMenuOpen ? (
              <div
                role="menu"
                aria-label="时间格式选项"
                data-testid="keepsake-time-format-menu"
                className="archival-popover-surface absolute bottom-full left-1/2 z-40 mb-1.5 w-32 -translate-x-1/2 rounded-xl border p-1 shadow-xl"
              >
                {(
                  [
                    { id: 'ganzhi', label: '干支纪年' },
                    { id: 'gregorian', label: '公元纪年' },
                    { id: 'hidden', label: '隐藏时间' },
                  ] as const
                ).map((option) => {
                  const selected =
                    option.id === 'hidden'
                      ? hideTime
                      : !hideTime && timeFormat === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      data-testid={`keepsake-time-option-${option.id}`}
                      onClick={() => {
                        if (option.id === 'hidden') {
                          setHideTime(true);
                        } else {
                          setHideTime(false);
                          setTimeFormat(option.id);
                        }
                        setIsTimeMenuOpen(false);
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11px] transition-colors ${
                        selected
                          ? 'archival-chip-active font-medium'
                          : 'text-[#3b2f23] hover:bg-[#8d6833]/10 dark:text-[#e6dcc8] dark:hover:bg-[#d7b982]/12'
                      }`}
                    >
                      <span>{option.label}</span>
                      {selected ? <Check className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={showNote}
            aria-label="包含批注"
            data-testid="show-note-toggle"
            onClick={() => setShowNote((prev) => !prev)}
            className={`inline-flex h-8 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border px-1 text-[10.5px] tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] sm:gap-1 sm:px-1.5 sm:text-[11px] sm:tracking-wider ${
              showNote
                ? 'archival-chip-active font-medium'
                : 'archival-btn-surface opacity-75 hover:opacity-100'
            }`}
          >
            <PenLine className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            <span>批注</span>
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={showStatus}
            aria-label="包含书签与解决状态"
            data-testid="show-status-toggle"
            data-tooltip="书签与解决状态"
            onClick={() => setShowStatus((prev) => !prev)}
            className={`inline-flex h-8 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border px-1 text-[10.5px] tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] sm:gap-1 sm:px-1.5 sm:text-[11px] sm:tracking-wider ${
              showStatus
                ? 'archival-chip-active font-medium'
                : 'archival-btn-surface opacity-75 hover:opacity-100'
            }`}
          >
            <BookmarkCheck className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            <span>状态</span>
          </button>
        </div>

        {/* Footer: compact = only long-image download; individual = download single (left) + export zip (right) */}
        {displayedRecord ? (
          <div className="mt-3.5 flex items-center gap-2 border-t border-[#231d17]/10 pt-3 dark:border-[#d7b982]/14">
            {isIndividualSeries ? (
              <>
                <button
                  type="button"
                  data-testid="keepsake-download-btn"
                  onClick={handleDownload}
                  className="archival-btn-surface inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 text-xs tracking-wide"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>下载此张签卡</span>
                </button>

                <button
                  type="button"
                  data-testid="export-series-zip-btn"
                  disabled={isExportingZip}
                  aria-label="导出合集长图与全部逐张签卡图集 (.zip)"
                  data-tooltip="导出图集"
                  onClick={handleExportSeriesZip}
                  className="archival-btn-active inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-4 text-xs font-medium tracking-widest disabled:cursor-wait disabled:opacity-55"
                >
                  <FolderArchive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{isExportingZip ? '打包中…' : '导出图集'}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                data-testid="keepsake-download-btn"
                onClick={handleDownload}
                className="archival-btn-active inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-4 text-xs font-medium tracking-widest"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isCompactTimeline
                    ? isMixedQuestions
                      ? '下载合集长图'
                      : '下载时间线长图'
                    : '下载分享图片'}
                </span>
              </button>
            )}
          </div>
        ) : null}
      </dialog>

      <KeepsakeFullscreenDialog
        isOpen={Boolean(displayedRecord) && isFullscreenOpen}
        sourceCanvasRef={canvasRef}
        renderTick={renderTick}
        mode={effectiveCanvasMode}
        isCompactTimeline={isCompactTimeline}
        modeLabel={fullscreenModeLabel}
        themeLabel={activeTheme.label}
        selectedThemeId={selectedThemeId}
        onSelectTheme={setSelectedThemeId}
        showQr={showQr}
        onToggleQr={() => setShowQr((prev) => !prev)}
        hideQuestion={hideQuestion}
        onToggleQuestion={() => setHideQuestion((prev) => !prev)}
        hideTime={hideTime}
        timeFormat={timeFormat}
        onSelectTimeOption={(option) => {
          if (option === 'hidden') {
            setHideTime(true);
          } else {
            setHideTime(false);
            setTimeFormat(option);
          }
        }}
        showNote={showNote}
        onToggleNote={() => setShowNote((prev) => !prev)}
        showStatus={showStatus}
        onToggleStatus={() => setShowStatus((prev) => !prev)}
        seriesCount={isIndividualSeries ? sameQuestionSeries.length : 0}
        activeSeriesIndex={safeSeriesIndex}
        onChangeSeriesIndex={
          isIndividualSeries
            ? (nextIndex) =>
                setActiveSeriesIndex(
                  Math.max(0, Math.min(sameQuestionSeries.length - 1, nextIndex)),
                )
            : undefined
        }
        imageAlt={
          displayedRecord
            ? isCompactTimeline
              ? `同问时间线大图预览（${activeTheme.label}）`
              : `分享签卡大图预览（${activeTheme.label}）：${displayedRecord.answer}`
            : '分享签卡大图预览'
        }
        onDownload={handleDownload}
        onClose={() => setIsFullscreenOpen(false)}
      />
    </>
  );
}
