import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { CHAPTER_MAP } from '../data/answers';
import type { ReadingRecord } from '../types/oracle';
import { formatChineseDate, formatRecordPageLabel } from '../utils/oracle';

export type KeepsakeThemeId = 'ivory' | 'midnight' | 'slate' | 'celadon' | 'burgundy';

interface KeepsakeTheme {
  id: KeepsakeThemeId;
  label: string;
  swatch: string;
  bg: string;
  glow: string;
  vignette: string;
  frame: string;
  titleInk: string;
  metaInk: string;
  labelInk: string;
  questionInk: string;
  answerInk: string;
  noteInk: string;
  footerInk: string;
  dateInk: string;
}

const KEEPSAKE_THEMES: KeepsakeTheme[] = [
  {
    id: 'ivory',
    label: '宣纸米白',
    swatch: '#f6f1e4',
    bg: '#f6f1e4',
    glow: 'rgba(255,253,248,0.82)',
    vignette: 'rgba(218,205,182,0.42)',
    frame: '#b08d57',
    titleInk: '#7b6c58',
    metaInk: '#9a8466',
    labelInk: '#8b7f70',
    questionInk: '#3c342b',
    answerInk: '#1e1b18',
    noteInk: '#5e554a',
    footerInk: '#8a7a64',
    dateInk: '#9a8f80',
  },
  {
    id: 'midnight',
    label: '曜夜藏蓝',
    swatch: '#151c2a',
    bg: '#141a27',
    glow: 'rgba(42,56,84,0.42)',
    vignette: 'rgba(6,9,16,0.62)',
    frame: '#d7b982',
    titleInk: '#a8b1c4',
    metaInk: '#d7b982',
    labelInk: '#8893a8',
    questionInk: '#dce1ec',
    answerInk: '#f6f0e4',
    noteInk: '#aeb7c7',
    footerInk: '#9fa8ba',
    dateInk: '#7f899e',
  },
  {
    id: 'slate',
    label: '松烟墨灰',
    swatch: '#23262c',
    bg: '#1e2025',
    glow: 'rgba(72,76,86,0.34)',
    vignette: 'rgba(10,11,14,0.58)',
    frame: '#c9b086',
    titleInk: '#9ea3ad',
    metaInk: '#c9b086',
    labelInk: '#8b909a',
    questionInk: '#d8dce3',
    answerInk: '#f2ede4',
    noteInk: '#aeb3bc',
    footerInk: '#9ea3ad',
    dateInk: '#80858f',
  },
  {
    id: 'celadon',
    label: '天青青瓷',
    swatch: '#e5ece8',
    bg: '#e8eeea',
    glow: 'rgba(248,252,249,0.78)',
    vignette: 'rgba(186,202,193,0.42)',
    frame: '#6d8477',
    titleInk: '#55695f',
    metaInk: '#6d8477',
    labelInk: '#667a70',
    questionInk: '#2c3a34',
    answerInk: '#1b2621',
    noteInk: '#495952',
    footerInk: '#5c7066',
    dateInk: '#71857b',
  },
  {
    id: 'burgundy',
    label: '绛紫檀红',
    swatch: '#2a181e',
    bg: '#24141a',
    glow: 'rgba(92,42,56,0.4)',
    vignette: 'rgba(14,6,9,0.65)',
    frame: '#d4ab82',
    titleInk: '#c2a6a0',
    metaInk: '#d4ab82',
    labelInk: '#a88c87',
    questionInk: '#ebd9d1',
    answerInk: '#faf1e6',
    noteInk: '#c9b2aa',
    footerInk: '#b99d96',
    dateInk: '#997f79',
  },
];

interface KeepsakeDialogProps {
  record: ReadingRecord | null;
  isDarkMode: boolean;
  isCopied: boolean;
  onCopy: (record: ReadingRecord) => void;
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

export function KeepsakeDialog({
  record,
  isDarkMode,
  isCopied,
  onCopy,
  onClose,
}: KeepsakeDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [selectedThemeId, setSelectedThemeId] = useState<KeepsakeThemeId>(
    isDarkMode ? 'midnight' : 'ivory',
  );
  const userPickedThemeRef = useRef(false);

  // Sync default card theme with system light/dark mode each time dialog opens (until user picks manually)
  useEffect(() => {
    if (record) {
      userPickedThemeRef.current = false;
      setSelectedThemeId(isDarkMode ? 'midnight' : 'ivory');
    }
  }, [record, isDarkMode]);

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

    const theme = KEEPSAKE_THEMES.find((t) => t.id === selectedThemeId) ?? KEEPSAKE_THEMES[0];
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

    // Top metadata (no redundant volume duplication)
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
    const aLines = wrapCanvasText(ctx, record.answer, 520);
    const aStartY = 516 - (aLines.length - 1) * 34;
    aLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, aStartY + idx * 68);
    });

    // Brass hairline rule below
    const bottomRuleY = aStartY + (aLines.length - 1) * 68 + 64;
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
      const nLines = wrapCanvasText(ctx, record.note, 480);
      nLines.forEach((line, idx) => {
        ctx.fillText(line, width / 2, bottomRuleY + 54 + idx * 34);
      });
    }

    // Footer imprint
    ctx.fillStyle = theme.footerInk;
    ctx.font = '400 16px "Noto Sans SC", system-ui, sans-serif';
    ctx.fillText(
      `题眼：${record.keyword}  ·  意象：${record.omen}`,
      width / 2,
      834,
    );
    ctx.fillStyle = theme.dateInk;
    ctx.font = '400 15px "Noto Sans SC", system-ui, sans-serif';
    ctx.fillText(formatChineseDate(record.createdAt), width / 2, 868);
  }, [record, selectedThemeId]);

  const handleDownload = () => {
    if (!canvasRef.current || !record) return;
    const link = document.createElement('a');
    link.download = `答案之書-第${String(record.page).padStart(3, '0')}页-${selectedThemeId}.png`;
    link.href = canvasRef.current.toDataURL('image/png');
    link.click();
  };

  const activeTheme = KEEPSAKE_THEMES.find((t) => t.id === selectedThemeId) ?? KEEPSAKE_THEMES[0];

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
      className="m-auto w-[min(92vw,440px)] rounded-2xl border border-[#231d17]/15 bg-[#f7f2e8] p-5 text-[#231d17] shadow-2xl backdrop:bg-black/68 backdrop:backdrop-blur-xs dark:border-[#d7b982]/24 dark:bg-[#141a26] dark:text-[#f2ede2]"
    >
      <div className="mb-4 flex items-center justify-between border-b border-[#231d17]/10 pb-3 dark:border-[#d7b982]/16">
        <h3
          id="keepsake-dialog-title"
          className="font-oracle text-lg font-medium tracking-wider text-[#231d17] dark:text-[#f2ede2]"
        >
          留存签卡
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭签卡窗口"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#6a5e50] transition-colors hover:bg-[#231d17]/8 hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] dark:text-[#98a2b4] dark:hover:bg-[#d7b982]/12 dark:hover:text-[#f2ede2]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#231d17]/12 shadow-sm dark:border-[#d7b982]/18">
        <canvas
          ref={canvasRef}
          role="img"
          className="block h-auto w-full"
          aria-label={
            record
              ? `签卡预览（${activeTheme.label}）：${record.isSilentQuestion ? '心中默念之问' : record.question}，答案：${record.answer}`
              : `可下载的答案之書签卡预览图（${activeTheme.label}）`
          }
        />
      </div>

      {/* Archival color palette selector */}
      <div className="mt-4 flex items-center justify-between">
        <span className="text-xs tracking-wider text-[#6a5e50] dark:text-[#98a2b4]">
          签卡底色 · <span className="text-[#231d17] dark:text-[#e6dcc8]">{activeTheme.label}</span>
        </span>
        <div role="group" aria-label="选择签卡底色" className="flex items-center gap-2">
          {KEEPSAKE_THEMES.map((theme) => {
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

      {record ? (
        <div className="mt-4 flex items-center justify-end gap-3 border-t border-[#231d17]/10 pt-3.5 dark:border-[#d7b982]/14">
          <button
            type="button"
            onClick={() => onCopy(record)}
            className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#231d17]/18 px-4 py-1.5 text-xs tracking-wider text-[#3a3128] transition-colors hover:border-[#8d6833]/55 hover:bg-[#231d17]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] dark:border-[#d7b982]/26 dark:text-[#d6dce8] dark:hover:border-[#d7b982]/60 dark:hover:bg-[#d7b982]/10"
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
            onClick={handleDownload}
            className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#9b7439] bg-gradient-to-b from-[#d8b67b] to-[#b98f4d] px-4 py-1.5 text-xs font-medium tracking-wider text-[#211509] shadow-[0_2px_8px_rgba(110,78,32,0.18),inset_0_1px_0_rgba(255,248,228,0.5)] transition-colors hover:from-[#e0bf86] hover:to-[#c29958] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b08d57] dark:border-[#d7b982] dark:bg-none dark:bg-[#d7b982] dark:text-[#121722] dark:shadow-none dark:hover:bg-[#e5ca95]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>下载图片</span>
          </button>
        </div>
      ) : null}
    </dialog>
  );
}
