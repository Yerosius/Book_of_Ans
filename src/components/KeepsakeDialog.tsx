import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Link2, QrCode, X } from 'lucide-react';
import QRCode from 'qrcode';
import { CHAPTER_MAP } from '../data/answers';
import type { BookThemeId, ReadingRecord } from '../types/oracle';
import {
  createPlateWatermarkCanvas,
  drawHistoryStyleAstrolabeBackdrop,
  parsePlateScaleFactor,
} from '../utils/keepsakeCanvas';
import {
  buildPageShareUrl,
  formatChineseDate,
  formatRecordPageLabel,
  getGanzhiDateInfo,
} from '../utils/oracle';
import { resolvePlateAsset } from '../utils/plates';
import { BOOK_THEMES, type BookThemeSpec } from '../utils/themes';

const KEEPSAKE_QR_PREF_KEY = 'book_of_answers_keepsake_qr_v1';

interface KeepsakeDialogProps {
  record: ReadingRecord | null;
  defaultThemeId: BookThemeId;
  isCopied: boolean;
  isLinkCopied: boolean;
  onCopy: (record: ReadingRecord) => void;
  onCopyLink: (record: ReadingRecord) => void;
  onClose: () => void;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  if (ctx.measureText(text).width <= maxWidth) {
    return [text];
  }

  const clauses = text.split(/(?<=[，；：。！？])/);
  if (clauses.length > 1) {
    const balanced: string[] = [];
    let current = '';
    for (const clause of clauses) {
      if (!clause) continue;
      const candidate = current + clause;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) balanced.push(current);
        current = clause;
      }
    }
    if (current) balanced.push(current);
    if (balanced.every((line) => ctx.measureText(line).width <= maxWidth)) {
      return balanced;
    }
  }

  const chars = Array.from(text);
  const lines: string[] = [];
  let line = '';
  for (const ch of chars) {
    const testLine = line + ch;
    if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = testLine;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Stamps a quiet, paper-integrated QR seal directly onto the themed card
 * without any bright sticker box, framed only by tiny hairline corner ticks.
 */
function drawRestrainedQrSeal(
  ctx: CanvasRenderingContext2D,
  shareUrl: string,
  theme: BookThemeSpec,
  x: number,
  y: number,
  boxSize: number,
): void {
  const qr = QRCode.create(shareUrl, { errorCorrectionLevel: 'M' });
  const moduleCount = qr.modules.size;
  const pad = 4;
  const matrixSize = boxSize - pad * 2;
  const cell = matrixSize / moduleCount;

  ctx.save();

  // Whisper-thin corner registration ticks matching the card's brass/ink frame
  const tickLen = 7;
  ctx.strokeStyle = theme.frame;
  ctx.globalAlpha = 0.34;
  ctx.lineWidth = 1;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x, y + tickLen);
  ctx.lineTo(x, y);
  ctx.lineTo(x + tickLen, y);
  // Top-right
  ctx.moveTo(x + boxSize - tickLen, y);
  ctx.lineTo(x + boxSize, y);
  ctx.lineTo(x + boxSize, y + tickLen);
  // Bottom-left
  ctx.moveTo(x, y + boxSize - tickLen);
  ctx.lineTo(x, y + boxSize);
  ctx.lineTo(x + tickLen, y + boxSize);
  // Bottom-right
  ctx.moveTo(x + boxSize - tickLen, y + boxSize);
  ctx.lineTo(x + boxSize, y + boxSize);
  ctx.lineTo(x + boxSize, y + boxSize - tickLen);
  ctx.stroke();

  // Quiet theme-matched ink / brass modules stamped straight onto the card
  ctx.fillStyle = theme.qrInk;
  ctx.globalAlpha = 0.86;
  const ox = x + pad;
  const oy = y + pad;
  for (let row = 0; row < moduleCount; row += 1) {
    const y1 = Math.floor(oy + row * cell);
    const y2 = Math.floor(oy + (row + 1) * cell);
    const h = Math.max(1, y2 - y1);
    for (let col = 0; col < moduleCount; col += 1) {
      if (!qr.modules.get(row, col)) continue;
      const x1 = Math.floor(ox + col * cell);
      const x2 = Math.floor(ox + (col + 1) * cell);
      const w = Math.max(1, x2 - x1);
      ctx.fillRect(x1, y1, w, h);
    }
  }

  ctx.restore();
}

function drawPlatformColophon(
  ctx: CanvasRenderingContext2D,
  centerOrLeftX: number,
  y: number,
  align: 'left' | 'center',
  theme: BookThemeSpec,
): void {
  const cnLabel = '答案之書';
  const enLabel = 'The Book of Answers';
  const cnFont = '600 18.5px "Noto Serif SC", Georgia, serif';
  const enFont = 'italic 400 14px "Cormorant Garamond", Georgia, serif';
  const gap = 10;

  ctx.save();
  ctx.textAlign = 'left';

  ctx.font = cnFont;
  const cnWidth = ctx.measureText(cnLabel).width;

  ctx.font = enFont;
  const enWidth = ctx.measureText(enLabel).width;

  const startX =
    align === 'center'
      ? Math.round(centerOrLeftX - (cnWidth + gap + enWidth) / 2)
      : centerOrLeftX;

  ctx.fillStyle = theme.titleInk;
  ctx.font = cnFont;
  ctx.fillText(cnLabel, startX, y);

  ctx.fillStyle = theme.metaInk;
  ctx.globalAlpha = 0.86;
  ctx.font = enFont;
  ctx.fillText(enLabel, startX + cnWidth + gap, y - 0.5);
  ctx.restore();
}

export function KeepsakeDialog({
  record,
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
  const [showQr, setShowQr] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem(KEEPSAKE_QR_PREF_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [fontsReadyTick, setFontsReadyTick] = useState(0);
  const [loadedPlateImg, setLoadedPlateImg] = useState<HTMLImageElement | null>(null);
  const userPickedThemeRef = useRef(false);

  const plateAsset = useMemo(
    () =>
      record
        ? resolvePlateAsset(record.plateIndex, record.id, record)
        : null,
    [record],
  );

  // Persist QR toggle choice locally
  useEffect(() => {
    try {
      window.localStorage.setItem(KEEPSAKE_QR_PREF_KEY, String(showQr));
    } catch {
      // Ignore storage errors
    }
  }, [showQr]);

  // Sync default card theme with the active system theme each time dialog opens (until user picks manually)
  useEffect(() => {
    if (record) {
      userPickedThemeRef.current = false;
      setSelectedThemeId(defaultThemeId);
    }
  }, [record, defaultThemeId]);

  // Load matched copperplate engraving image so it blends cleanly inside the astrolabe backdrop
  useEffect(() => {
    if (!plateAsset) {
      setLoadedPlateImg(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (!cancelled) {
        setLoadedPlateImg(img);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setLoadedPlateImg(null);
      }
    };
    img.src = plateAsset.src;
    if (img.complete && img.naturalWidth > 0) {
      setLoadedPlateImg(img);
    }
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
    if (!record || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const theme = BOOK_THEMES.find((t) => t.id === selectedThemeId) ?? BOOK_THEMES[0];
    const width = 720;
    const height = 960;
    canvas.width = width;
    canvas.height = height;

    // Archival base color
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle tonal depth wash
    const grad = ctx.createRadialGradient(
      width / 2,
      height * 0.38,
      70,
      width / 2,
      height / 2,
      620,
    );
    grad.addColorStop(0, theme.glow);
    grad.addColorStop(1, theme.vignette);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Compute answer layout metrics early so the History-style astrolabe centers behind the answer
    ctx.font = '600 44px "Noto Serif SC", Georgia, serif';
    const aLines = wrapCanvasText(ctx, record.answer, 520);
    const aStartY = 516 - (aLines.length - 1) * 34;
    const bottomRuleY = aStartY + (aLines.length - 1) * 68 + 64;
    const astrolabeCenterY = Math.round((424 + bottomRuleY) / 2);

    const watermarkCanvas =
      loadedPlateImg && plateAsset
        ? createPlateWatermarkCanvas(
            loadedPlateImg,
            parsePlateScaleFactor(plateAsset.scaleClass),
            theme.plateInkRgb,
            280,
          )
        : null;

    drawHistoryStyleAstrolabeBackdrop(
      ctx,
      width / 2,
      astrolabeCenterY,
      406,
      getGanzhiDateInfo(record.createdAt),
      {
        isLight: theme.isLight,
        ringInk: theme.astrolabeRingInk,
        accentInk: theme.astrolabeAccentInk,
        bgColor: theme.bg,
        plateInkRgb: theme.plateInkRgb,
      },
      watermarkCanvas,
    );

    // Double brass hairline frame
    ctx.strokeStyle = theme.frame;
    ctx.lineWidth = 2;
    ctx.strokeRect(42, 42, width - 84, height - 84);
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 0.9;
    ctx.strokeRect(54, 54, width - 108, height - 108);
    ctx.globalAlpha = 1;

    // Small engraved corner diamonds
    const corners: Array<[number, number]> = [
      [42, 42],
      [width - 42, 42],
      [42, height - 42],
      [width - 42, height - 42],
    ];
    ctx.fillStyle = theme.frame;
    corners.forEach(([cx, cy]) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-3.5, -3.5, 7, 7);
      ctx.restore();
    });

    // Top metadata
    const chapter = CHAPTER_MAP[record.chapterId];
    ctx.textAlign = 'center';
    ctx.fillStyle = theme.titleInk;
    ctx.font = '400 20px "Noto Sans SC", system-ui, sans-serif';
    ctx.fillText('答案之書', width / 2, 120);

    ctx.fillStyle = theme.metaInk;
    ctx.font = '400 16px "Noto Sans SC", system-ui, sans-serif';
    ctx.fillText(
      `${chapter.title}  ·  ${formatRecordPageLabel(record)}`,
      width / 2,
      154,
    );

    // Question section
    ctx.fillStyle = theme.labelInk;
    ctx.font = '400 15px "Noto Sans SC", system-ui, sans-serif';
    ctx.fillText(
      record.isSilentQuestion ? '静默之问' : '所问',
      width / 2,
      254,
    );

    ctx.fillStyle = theme.questionInk;
    ctx.font = '400 24px "Noto Serif SC", Georgia, serif';
    const qLines = wrapCanvasText(ctx, record.question, 510).slice(0, 3);
    qLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, 298 + idx * 38);
    });

    // Brass hairline rule
    ctx.strokeStyle = theme.frame;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(width / 2 - 48, 424);
    ctx.lineTo(width / 2 + 48, 424);
    ctx.stroke();

    // Oracle answer
    ctx.fillStyle = theme.answerInk;
    ctx.font = '600 44px "Noto Serif SC", Georgia, serif';
    aLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, aStartY + idx * 68);
    });

    // Brass hairline rule below
    ctx.strokeStyle = theme.frame;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(width / 2 - 48, bottomRuleY);
    ctx.lineTo(width / 2 + 48, bottomRuleY);
    ctx.stroke();

    // Optional note
    if (record.note) {
      ctx.fillStyle = theme.noteInk;
      ctx.font = '400 21px "Noto Sans SC", system-ui, sans-serif';
      const nLines = wrapCanvasText(ctx, record.note, 480).slice(0, 2);
      nLines.forEach((line, idx) => {
        ctx.fillText(line, width / 2, bottomRuleY + 54 + idx * 34);
      });
    }

    // Footer imprint & optional restrained theme-matched QR seal
    if (showQr) {
      const shareUrl =
        typeof window !== 'undefined'
          ? buildPageShareUrl(window.location.href, record.page)
          : `?page=${record.page}`;

      ctx.textAlign = 'left';
      ctx.fillStyle = theme.footerInk;
      ctx.font = '400 14.5px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText(`题眼：${record.keyword}  ·  意象：${record.omen}`, 84, 818);

      ctx.fillStyle = theme.dateInk;
      ctx.font = '400 13.5px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText(formatChineseDate(record.createdAt), 84, 844);

      drawPlatformColophon(ctx, 84, 878, 'left', theme);
      drawRestrainedQrSeal(ctx, shareUrl, theme, width - 84 - 74, 804, 74);
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = theme.footerInk;
      ctx.font = '400 14.5px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText(
        `题眼：${record.keyword}  ·  意象：${record.omen}`,
        width / 2,
        818,
      );
      ctx.fillStyle = theme.dateInk;
      ctx.font = '400 13.5px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText(formatChineseDate(record.createdAt), width / 2, 844);

      drawPlatformColophon(ctx, width / 2, 878, 'center', theme);
    }
  }, [record, selectedThemeId, showQr, fontsReadyTick, loadedPlateImg, plateAsset]);

  const handleDownload = () => {
    if (!canvasRef.current || !record) return;
    const link = document.createElement('a');
    link.download = `答案之書-第${String(record.page).padStart(3, '0')}页-${selectedThemeId}.png`;
    link.href = canvasRef.current.toDataURL('image/png');
    link.click();
  };

  const activeTheme = BOOK_THEMES.find((t) => t.id === selectedThemeId) ?? BOOK_THEMES[0];

  return (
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
      className="keepsake-dialog-shell m-auto w-[min(94vw,440px)] rounded-2xl border border-[#231d17]/15 bg-[#f7f2e8] p-4 text-[#231d17] shadow-2xl backdrop:bg-black/72 sm:p-5 dark:border-[#d7b982]/24 dark:bg-[#141a26] dark:text-[#f2ede2]"
    >
      <div className="mb-3.5 flex items-center justify-between border-b border-[#231d17]/10 pb-3 dark:border-[#d7b982]/16">
        <h3
          id="keepsake-dialog-title"
          className="font-oracle text-lg font-medium tracking-wider text-[#231d17] dark:text-[#f2ede2]"
        >
          分享此页
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭分享窗口"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#6a5e50] transition-colors hover:bg-[#231d17]/8 hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] dark:text-[#98a2b4] dark:hover:bg-[#d7b982]/12 dark:hover:text-[#f2ede2]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#231d17]/12 shadow-sm dark:border-[#d7b982]/18">
        <canvas
          ref={canvasRef}
          role="img"
          data-testid="keepsake-canvas"
          data-qr-enabled={showQr ? 'true' : 'false'}
          className="block h-auto w-full"
          aria-label={
            record
              ? `分享签卡预览（${activeTheme.label}${showQr ? '，含直达二维码' : ''}）：${record.isSilentQuestion ? '心中默念之问' : record.question}，答案：${record.answer}`
              : `可下载的答案之書分享图（${activeTheme.label}）`
          }
        />
      </div>

      {/* Archival color palette selector */}
      <div className="mt-3.5 flex items-center justify-between gap-2">
        <span className="text-xs tracking-wider text-[#6a5e50] dark:text-[#98a2b4]">
          签卡底色 · <span className="text-[#231d17] dark:text-[#e6dcc8]">{activeTheme.label}</span>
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
                title={theme.label}
                onClick={() => {
                  userPickedThemeRef.current = true;
                  setSelectedThemeId(theme.id);
                }}
                style={{ backgroundColor: theme.swatch }}
                className={`h-6 w-6 cursor-pointer rounded-full border transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] ${
                  active
                    ? 'scale-110 border-[#b08d57] ring-2 ring-[#b08d57]/60 ring-offset-2 ring-offset-[#f7f2e8] dark:border-[#d7b982] dark:ring-[#d7b982]/70 dark:ring-offset-[#141a26]'
                    : 'border-[#231d17]/22 dark:border-white/22'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Restrained QR code seal toggle */}
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs tracking-wider text-[#6a5e50] dark:text-[#98a2b4]">
          <QrCode className="h-3.5 w-3.5 text-[#8d6833] dark:text-[#d7b982]" aria-hidden="true" />
          <span>页面二维码</span>
          <span className="text-[11px] opacity-75">· 扫码直达该页</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={showQr}
          data-testid="qr-toggle"
          onClick={() => setShowQr((prev) => !prev)}
          className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1 text-[11px] tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] ${
            showQr
              ? 'border-[#8d6833]/40 bg-[#c29b5f]/18 text-[#593c16] dark:border-[#d7b982]/45 dark:bg-[#d7b982]/16 dark:text-[#e8d5ad]'
              : 'border-[#231d17]/15 text-[#6a5e50] hover:bg-[#231d17]/5 dark:border-[#d7b982]/20 dark:text-[#8d97aa] dark:hover:bg-[#d7b982]/8'
          }`}
        >
          <span
            aria-hidden="true"
            className={`relative inline-flex h-3.5 w-6 items-center rounded-full transition-colors ${
              showQr
                ? 'bg-[#9a7338] dark:bg-[#d7b982]'
                : 'bg-[#231d17]/20 dark:bg-white/18'
            }`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full bg-[#fffdf8] transition-transform dark:bg-[#141a26] ${
                showQr ? 'translate-x-3' : 'translate-x-0.5'
              }`}
            />
          </span>
          <span>{showQr ? '已开启' : '已关闭'}</span>
        </button>
      </div>

      {record ? (
        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[#231d17]/10 pt-3.5 dark:border-[#d7b982]/14">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onCopy(record)}
              className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#231d17]/18 px-3 py-1.5 text-xs tracking-wider text-[#3a3128] transition-colors hover:border-[#8d6833]/55 hover:bg-[#231d17]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] sm:px-3.5 dark:border-[#d7b982]/26 dark:text-[#d6dce8] dark:hover:border-[#d7b982]/60 dark:hover:bg-[#d7b982]/10"
            >
              {isCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#31633d] dark:text-[#86c796]" aria-hidden="true" />
                  <span>已复制</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>复制文字</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="copy-share-link-btn"
              onClick={() => onCopyLink(record)}
              className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#231d17]/18 px-3 py-1.5 text-xs tracking-wider text-[#3a3128] transition-colors hover:border-[#8d6833]/55 hover:bg-[#231d17]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] sm:px-3.5 dark:border-[#d7b982]/26 dark:text-[#d6dce8] dark:hover:border-[#d7b982]/60 dark:hover:bg-[#d7b982]/10"
            >
              {isLinkCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#31633d] dark:text-[#86c796]" aria-hidden="true" />
                  <span>已复制链接</span>
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>复制链接</span>
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#9b7439] bg-gradient-to-b from-[#d8b67b] to-[#b98f4d] px-3.5 py-1.5 text-xs font-medium tracking-wider text-[#211509] shadow-[0_2px_8px_rgba(110,78,32,0.18),inset_0_1px_0_rgba(255,248,228,0.5)] transition-colors hover:from-[#e0bf86] hover:to-[#c29958] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] sm:px-4 dark:border-[#d7b982] dark:bg-none dark:bg-[#d7b982] dark:text-[#121722] dark:shadow-none dark:hover:bg-[#e5ca95]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>下载图片</span>
          </button>
        </div>
      ) : null}
    </dialog>
  );
}

