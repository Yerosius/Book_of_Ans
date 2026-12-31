import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  FolderArchive,
  HelpCircle,
  History,
  Link2,
  Maximize2,
  PenLine,
  QrCode,
  ScrollText,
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
} from '../utils/oracle';
import { resolvePlateAsset } from '../utils/plates';
import { BOOK_THEMES } from '../utils/themes';
import { createZipArchive, sanitizeArchiveFilename, type ZipArchiveEntry } from '../utils/zip';
import { KeepsakeFullscreenDialog } from './KeepsakeFullscreenDialog';

const KEEPSAKE_QR_PREF_KEY = 'book_of_answers_keepsake_qr_v1';
const KEEPSAKE_HIDE_QUESTION_PREF_KEY = 'book_of_answers_keepsake_hide_question_v1';
const KEEPSAKE_HIDE_TIME_PREF_KEY = 'book_of_answers_keepsake_hide_time_v1';
const KEEPSAKE_SHOW_NOTE_PREF_KEY = 'book_of_answers_keepsake_show_note_v1';

interface KeepsakeDialogProps {
  record: ReadingRecord | null;
  history: ReadingRecord[];
  initialMode?: KeepsakeShareMode;
  defaultThemeId: BookThemeId;
  isCopied: boolean;
  isLinkCopied: boolean;
  onCopy: (
    record: ReadingRecord,
    timelineSeries?: ReadingRecord[],
    options?: { hideQuestion?: boolean; hideTime?: boolean; showNote?: boolean },
  ) => void;
  onCopyLink: (record: ReadingRecord) => void;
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
  initialMode = 'single',
  defaultThemeId,
  isCopied,
  isLinkCopied,
  onCopy,
  onCopyLink,
  onClose,
}: KeepsakeDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [selectedThemeId, setSelectedThemeId] = useState<BookThemeId>(defaultThemeId);
  const [shareMode, setShareMode] = useState<KeepsakeShareMode>(initialMode);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [isFullscreenOpen, setIsFullscreenOpen] = useState(false);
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
  const [showNote, setShowNote] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(KEEPSAKE_SHOW_NOTE_PREF_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [fontsReadyTick, setFontsReadyTick] = useState(0);
  const [loadedPlateImg, setLoadedPlateImg] = useState<HTMLImageElement | null>(null);
  const userPickedThemeRef = useRef(false);

  const sameQuestionSeries = useMemo(
    () => (record ? getSameQuestionSeries(history, record) : []),
    [history, record],
  );
  const hasSeries = sameQuestionSeries.length >= 2;
  const effectiveMode: KeepsakeShareMode =
    hasSeries && shareMode === 'timeline' ? 'timeline' : 'single';

  const plateAsset = useMemo(
    () =>
      record
        ? resolvePlateAsset(record.plateIndex, record.id, record)
        : null,
    [record],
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
      window.localStorage.setItem(KEEPSAKE_SHOW_NOTE_PREF_KEY, String(showNote));
    } catch {
      // Ignore storage errors
    }
  }, [showNote]);

  // Sync default theme & requested mode each time dialog opens for a record
  useEffect(() => {
    if (record) {
      userPickedThemeRef.current = false;
      setSelectedThemeId(defaultThemeId);
      setShareMode(hasSeries && initialMode === 'timeline' ? 'timeline' : 'single');
    } else {
      setIsFullscreenOpen(false);
    }
  }, [record, defaultThemeId, initialMode, hasSeries]);

  // Load matched copperplate engraving image for single-card centerpiece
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
    if (!record) {
      canvas.width = 0;
      canvas.height = 0;
      return;
    }

    const theme = BOOK_THEMES.find((t) => t.id === selectedThemeId) ?? BOOK_THEMES[0];
    if (effectiveMode === 'timeline' && sameQuestionSeries.length >= 2) {
      renderTimelineCardToCanvas(canvas, {
        series: sameQuestionSeries,
        theme,
        showQr,
        hideQuestion,
        hideTime,
        showNote,
      });
    } else {
      renderSingleKeepsakeCardToCanvas(canvas, {
        record,
        theme,
        showQr,
        hideQuestion,
        hideTime,
        showNote,
        loadedPlateImg,
        plateAsset,
      });
    }
  }, [
    record,
    effectiveMode,
    sameQuestionSeries,
    selectedThemeId,
    showQr,
    hideQuestion,
    hideTime,
    showNote,
    fontsReadyTick,
    loadedPlateImg,
    plateAsset,
  ]);

  const handleDownload = () => {
    if (!canvasRef.current || !record) return;
    const canvas = canvasRef.current;
    const filename =
      effectiveMode === 'timeline'
        ? `答案之書-同问时间线-${sanitizeArchiveFilename(record.question, 16)}-${selectedThemeId}.png`
        : `答案之書-第${String(record.page).padStart(3, '0')}页-${selectedThemeId}.png`;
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

      // 1. Chronological timeline overview image
      renderTimelineCardToCanvas(offCanvas, {
        series: sameQuestionSeries,
        theme,
        showQr,
        hideQuestion,
        hideTime,
        showNote,
      });
      entries.push({
        filename: `00-同问时间线-${sanitizeArchiveFilename(record.question, 18)}.png`,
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
      link.download = `答案之書-同问图集-${sanitizeArchiveFilename(record.question, 18)}.zip`;
      link.href = url;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    } finally {
      setIsExportingZip(false);
    }
  };

  const activeTheme = BOOK_THEMES.find((t) => t.id === selectedThemeId) ?? BOOK_THEMES[0];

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
            分享此页
          </h3>
          {hasSeries ? (
            <span className="truncate whitespace-nowrap text-xs text-[#7c7060] dark:text-[#98a2b4]">
              · 同问 {toChineseUppercaseNumber(sameQuestionSeries.length)} 次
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

      {/* Row 2 (only when series exists): Full-width single-line segmented switcher */}
      {hasSeries ? (
        <div
          role="tablist"
          aria-label="分享样式"
          className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-[#8d6833]/20 bg-[#efe8d9]/65 p-1 text-xs dark:border-[#d7b982]/18 dark:bg-[#0e131d]/75"
        >
          <button
            type="button"
            role="tab"
            data-testid="share-mode-single"
            aria-selected={effectiveMode === 'single'}
            onClick={() => setShareMode('single')}
            className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] ${
              effectiveMode === 'single'
                ? 'bg-gradient-to-b from-[#efe0be] to-[#e4cd9a] font-medium text-[#442d10] shadow-[inset_0_1px_0_rgba(255,252,245,0.7)] dark:bg-none dark:bg-[#d7b982] dark:text-[#121722] dark:shadow-none'
                : 'text-[#5c5043] hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:text-[#f2ede2]'
            }`}
          >
            <ScrollText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>单页签卡</span>
          </button>
          <button
            type="button"
            role="tab"
            data-testid="share-mode-timeline"
            aria-selected={effectiveMode === 'timeline'}
            onClick={() => setShareMode('timeline')}
            className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] ${
              effectiveMode === 'timeline'
                ? 'bg-gradient-to-b from-[#efe0be] to-[#e4cd9a] font-medium text-[#442d10] shadow-[inset_0_1px_0_rgba(255,252,245,0.7)] dark:bg-none dark:bg-[#d7b982] dark:text-[#121722] dark:shadow-none'
                : 'text-[#5c5043] hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:text-[#f2ede2]'
            }`}
          >
            <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>同问时间线</span>
          </button>
        </div>
      ) : null}

      {/* Focal artwork preview — click or tap to open fullscreen zoomed viewer */}
      <div
        className={`group relative ${
          effectiveMode === 'timeline'
            ? 'w-full'
            : 'mx-auto w-full max-w-[264px] sm:max-w-[300px]'
        }`}
      >
        <div
          className={
            effectiveMode === 'timeline'
              ? 'paper-scroll max-h-[34dvh] overflow-y-auto rounded-xl border border-[#231d17]/12 shadow-sm sm:max-h-[42dvh] dark:border-[#d7b982]/18'
              : 'aspect-[3/4] w-full overflow-hidden rounded-xl border border-[#231d17]/12 shadow-sm dark:border-[#d7b982]/18'
          }
        >
          <button
            type="button"
            data-testid="keepsake-preview-trigger"
            aria-label={effectiveMode === 'timeline' ? '全屏放大预览同问时间线' : '全屏放大预览签卡'}
            data-tooltip="放大预览"
            onClick={() => {
              if (record) setIsFullscreenOpen(true);
            }}
            className="block w-full cursor-zoom-in border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#b08d57]"
          >
            <canvas
              ref={canvasRef}
              role="img"
              data-testid="keepsake-canvas"
              data-share-mode={effectiveMode}
              data-series-count={String(sameQuestionSeries.length)}
              data-qr-enabled={showQr ? 'true' : 'false'}
              data-hide-question={hideQuestion ? 'true' : 'false'}
              data-hide-time={hideTime ? 'true' : 'false'}
              data-show-note={showNote ? 'true' : 'false'}
              className={`block h-auto w-full ${effectiveMode === 'single' ? 'aspect-[3/4]' : ''}`}
              aria-label={
                record
                  ? effectiveMode === 'timeline'
                    ? `同问时间线分享图预览（${activeTheme.label}，共 ${toChineseUppercaseNumber(sameQuestionSeries.length)} 次回响）`
                    : `分享签卡预览（${activeTheme.label}${showQr ? '，含直达二维码' : ''}）${
                        hideQuestion
                          ? ''
                          : `：${record.isSilentQuestion ? '静默之问' : record.question}`
                      }，答案：${record.answer}`
                  : `可下载的答案之書分享图（${activeTheme.label}）`
              }
            />
          </button>
        </div>

        {/* Subtle pinned corner hint for fullscreen zoom discovery (non-interactive so scroll & trigger stay unobstructed) */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#f5efe2]/35 bg-[#12161f]/62 text-[#f7f2e6] opacity-85 shadow-sm backdrop-blur-sm transition-opacity group-hover:opacity-100"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </span>
      </div>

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
                onClick={() => {
                  userPickedThemeRef.current = true;
                  setSelectedThemeId(theme.id);
                }}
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

      {/* Unified positive-polarity content toggles: selected = included in export */}
      <div
        role="group"
        aria-label="导出内容选项"
        className="mt-2.5 grid grid-cols-4 gap-1.5"
      >
        <button
          type="button"
          role="switch"
          aria-checked={showQr}
          aria-label="包含二维码"
          data-testid="qr-toggle"
          onClick={() => setShowQr((prev) => !prev)}
          className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-1.5 text-[11px] tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] ${
            showQr
              ? 'border-[#8d6833]/45 bg-[#c29b5f]/18 font-medium text-[#593c16] dark:border-[#d7b982]/50 dark:bg-[#d7b982]/18 dark:text-[#ebd8b0]'
              : 'border-[#231d17]/15 text-[#6a5e50] hover:bg-[#231d17]/5 dark:border-[#d7b982]/20 dark:text-[#8d97aa] dark:hover:bg-[#d7b982]/8'
          }`}
        >
          <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>二维码</span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={!hideQuestion}
          aria-label="包含提问"
          data-testid="show-question-toggle"
          onClick={() => setHideQuestion((prev) => !prev)}
          className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-1.5 text-[11px] tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] ${
            !hideQuestion
              ? 'border-[#8d6833]/45 bg-[#c29b5f]/18 font-medium text-[#593c16] dark:border-[#d7b982]/50 dark:bg-[#d7b982]/18 dark:text-[#ebd8b0]'
              : 'border-[#231d17]/15 text-[#6a5e50] hover:bg-[#231d17]/5 dark:border-[#d7b982]/20 dark:text-[#8d97aa] dark:hover:bg-[#d7b982]/8'
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>提问</span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={!hideTime}
          aria-label="包含时间"
          data-testid="show-time-toggle"
          onClick={() => setHideTime((prev) => !prev)}
          className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-1.5 text-[11px] tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] ${
            !hideTime
              ? 'border-[#8d6833]/45 bg-[#c29b5f]/18 font-medium text-[#593c16] dark:border-[#d7b982]/50 dark:bg-[#d7b982]/18 dark:text-[#ebd8b0]'
              : 'border-[#231d17]/15 text-[#6a5e50] hover:bg-[#231d17]/5 dark:border-[#d7b982]/20 dark:text-[#8d97aa] dark:hover:bg-[#d7b982]/8'
          }`}
        >
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>时间</span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={showNote}
          aria-label="包含批注"
          data-testid="show-note-toggle"
          onClick={() => setShowNote((prev) => !prev)}
          className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl border px-1.5 text-[11px] tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] ${
            showNote
              ? 'border-[#8d6833]/45 bg-[#c29b5f]/18 font-medium text-[#593c16] dark:border-[#d7b982]/50 dark:bg-[#d7b982]/18 dark:text-[#ebd8b0]'
              : 'border-[#231d17]/15 text-[#6a5e50] hover:bg-[#231d17]/5 dark:border-[#d7b982]/20 dark:text-[#8d97aa] dark:hover:bg-[#d7b982]/8'
          }`}
        >
          <PenLine className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>批注</span>
        </button>
      </div>

      {/* Editorial footer: quiet secondary actions + single primary download CTA */}
      {record ? (
        <div className="mt-3.5 space-y-2 border-t border-[#231d17]/10 pt-3 dark:border-[#d7b982]/14">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onCopy(
                  record,
                  effectiveMode === 'timeline' ? sameQuestionSeries : undefined,
                  { hideQuestion, hideTime, showNote },
                )
              }
              className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#231d17]/18 px-2.5 text-xs tracking-wide text-[#3a3128] transition-colors hover:border-[#8d6833]/55 hover:bg-[#231d17]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] dark:border-[#d7b982]/26 dark:text-[#d6dce8] dark:hover:border-[#d7b982]/60 dark:hover:bg-[#d7b982]/10"
            >
              {isCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 shrink-0 text-[#31633d] dark:text-[#86c796]" aria-hidden="true" />
                  <span>已复制</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{effectiveMode === 'timeline' ? '复制时间线' : '复制文字'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="copy-share-link-btn"
              onClick={() => onCopyLink(record)}
              className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#231d17]/18 px-2.5 text-xs tracking-wide text-[#3a3128] transition-colors hover:border-[#8d6833]/55 hover:bg-[#231d17]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] dark:border-[#d7b982]/26 dark:text-[#d6dce8] dark:hover:border-[#d7b982]/60 dark:hover:bg-[#d7b982]/10"
            >
              {isLinkCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 shrink-0 text-[#31633d] dark:text-[#86c796]" aria-hidden="true" />
                  <span>已复制链接</span>
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>复制链接</span>
                </>
              )}
            </button>

            {hasSeries ? (
              <button
                type="button"
                data-testid="export-series-zip-btn"
                disabled={isExportingZip}
                aria-label="导出同问时间线与全部逐页签卡图集 (.zip)"
                data-tooltip="导出图集"
                onClick={handleExportSeriesZip}
                className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#8d6833]/30 bg-[#fbf7ee]/65 px-2.5 text-xs tracking-wide text-[#5a3d17] transition-colors hover:border-[#8d6833]/60 hover:bg-[#efe0be]/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] disabled:cursor-wait disabled:opacity-55 dark:border-[#d7b982]/30 dark:bg-[#d7b982]/10 dark:text-[#e5cfa4] dark:hover:bg-[#d7b982]/18"
              >
                <FolderArchive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{isExportingZip ? '打包中…' : '导出图集'}</span>
              </button>
            ) : null}
          </div>

          <button
            type="button"
            data-testid="keepsake-download-btn"
            onClick={handleDownload}
            className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#9b7439] bg-gradient-to-b from-[#d8b67b] to-[#b98f4d] px-4 text-xs font-medium tracking-widest text-[#211509] shadow-[0_2px_8px_rgba(110,78,32,0.18),inset_0_1px_0_rgba(255,248,228,0.5)] transition-colors hover:from-[#e0bf86] hover:to-[#c29958] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] dark:border-[#d7b982] dark:bg-none dark:bg-[#d7b982] dark:text-[#121722] dark:shadow-none dark:hover:bg-[#e5ca95]"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{effectiveMode === 'timeline' ? '下载时间线长图' : '下载分享图片'}</span>
          </button>
        </div>
      ) : null}
    </dialog>
    <KeepsakeFullscreenDialog
      isOpen={Boolean(record) && isFullscreenOpen}
      sourceCanvasRef={canvasRef}
      mode={effectiveMode}
      themeLabel={activeTheme.label}
      imageAlt={
        record
          ? effectiveMode === 'timeline'
            ? `同问时间线大图预览（${activeTheme.label}）`
            : `分享签卡大图预览（${activeTheme.label}）：${record.answer}`
          : '分享签卡大图预览'
      }
      onDownload={handleDownload}
      onClose={() => setIsFullscreenOpen(false)}
    />
    </>
  );
}
