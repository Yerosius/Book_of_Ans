import type { GanzhiDateInfo } from './oracle';

export interface AstrolabeCanvasTheme {
  isLight: boolean;
  ringInk: string;
  accentInk: string;
  bgColor: string;
  plateInkRgb: [number, number, number];
  alphaScale?: number;
}

export function parsePlateScaleFactor(scaleClass: string): number {
  const match = scaleClass.match(/scale-\[([0-9.]+)\]/);
  if (!match) return 1.38;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) && parsed > 0.5 && parsed < 4 ? parsed : 1.38;
}

/**
 * Computes radial alpha falloff matching CSS `.history-plate-watermark`:
 * opaque core inside 46%, smooth ramp down across 46%..98%, fully transparent outside 98%.
 */
export function computeRadialFeatherAlpha(normDist: number): number {
  if (normDist >= 0.98) return 0;
  if (normDist <= 0.46) return 1;
  if (normDist <= 0.74) {
    const t = (normDist - 0.46) / (0.74 - 0.46);
    return 1 - 0.32 * t;
  }
  const t = (normDist - 0.74) / (0.98 - 0.74);
  return 0.68 * (1 - t);
}

/**
 * Maps a parchment pixel luminance [0..255] to restrained, evenly legible copperplate
 * ink opacity [0..1], lifting fine hatching strokes so engravings match the astrolabe
 * without muddy paper haze.
 */
export function computePlateInkStrength(lum: number): number {
  const contrasted = Math.max(0, Math.min(255, (lum * 1.05 - 128) * 1.52 + 128));
  const normInk = Math.min(1, Math.max(0, (248 - contrasted) / 132));
  if (normInk <= 0) return 0;
  return Math.min(1, Math.pow(normInk, 0.58));
}

/**
 * Converts a loaded copperplate engraving image into a soft radially feathered,
 * background-free archival ink/gold watermark offscreen canvas (cross-browser safe,
 * avoiding Canvas 2D CSS filter incompatibilities on older WebKit).
 */
export function createPlateWatermarkCanvas(
  img: HTMLImageElement,
  scaleFactor: number,
  plateInkRgb: [number, number, number],
  targetSize: number = 280,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || !img.naturalWidth || !img.naturalHeight) {
    return null;
  }
  const off = document.createElement('canvas');
  off.width = targetSize;
  off.height = targetSize;
  const octx = off.getContext('2d');
  if (!octx) return null;

  const coverScale =
    Math.max(targetSize / img.naturalWidth, targetSize / img.naturalHeight) *
    scaleFactor;
  const drawW = img.naturalWidth * coverScale;
  const drawH = img.naturalHeight * coverScale;
  const dx = (targetSize - drawW) / 2;
  const dy = (targetSize - drawH) / 2;

  octx.save();
  octx.beginPath();
  octx.arc(targetSize / 2, targetSize / 2, targetSize / 2, 0, Math.PI * 2);
  octx.clip();
  octx.drawImage(img, dx, dy, drawW, drawH);
  octx.restore();

  try {
    const imgData = octx.getImageData(0, 0, targetSize, targetSize);
    const data = imgData.data;
    const half = targetSize / 2;
    const [tintR, tintG, tintB] = plateInkRgb;

    for (let y = 0; y < targetSize; y += 1) {
      const ny = (y + 0.5 - half) / half;
      for (let x = 0; x < targetSize; x += 1) {
        const nx = (x + 0.5 - half) / half;
        const idx = (y * targetSize + x) * 4;
        const alpha = data[idx + 3];
        if (alpha === 0) continue;

        const normDist = Math.hypot(nx, ny);
        const feather = computeRadialFeatherAlpha(normDist);
        if (feather <= 0) {
          data[idx + 3] = 0;
          continue;
        }

        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        const inkStrength = computePlateInkStrength(lum);
        const finalAlpha = Math.round(inkStrength * feather * 255);

        data[idx] = tintR;
        data[idx + 1] = tintG;
        data[idx + 2] = tintB;
        data[idx + 3] = finalAlpha;
      }
    }

    octx.putImageData(imgData, 0, 0);
    return off;
  } catch {
    return null;
  }
}

const STAR_SPECKS: Array<[number, number, number]> = [
  [36, 86, 1.05],
  [82, 34, 1.1],
  [218, 34, 1.0],
  [264, 86, 1.15],
  [268, 214, 1.05],
  [216, 266, 1.1],
  [84, 266, 1.05],
  [32, 214, 1.0],
  [112, 74, 0.85],
  [188, 74, 0.85],
  [226, 122, 0.85],
  [226, 178, 0.85],
  [188, 226, 0.85],
  [112, 226, 0.85],
  [74, 178, 0.85],
  [74, 122, 0.85],
];

function drawStarburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  majorR: number,
  minorR: number,
  innerR: number,
  points: number = 4,
): void {
  const step = Math.PI / points;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const angle = -Math.PI / 2 + i * step;
    const isVertex = i % 2 === 0;
    const radius = isVertex ? (i % 4 === 0 ? majorR : minorR) : innerR;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function drawMoonPhaseGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  phaseIndex: number,
  isActiveMoon: boolean,
  theme: AstrolabeCanvasTheme,
): void {
  const angle = (phaseIndex / 12) * Math.PI * 2;
  const illum = (1 - Math.cos(angle)) / 2;
  const waxing = phaseIndex <= 6;
  const k = Math.cos(angle);
  const rx = Math.abs(k) * r;
  const strokeInk = isActiveMoon ? theme.accentInk : theme.ringInk;

  const inheritedAlpha = ctx.globalAlpha;

  ctx.save();
  if (isActiveMoon) {
    const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.9);
    halo.addColorStop(0, theme.isLight ? 'rgba(192,157,98,0.14)' : 'rgba(207,220,242,0.16)');
    halo.addColorStop(0.5, theme.isLight ? 'rgba(178,142,84,0.05)' : 'rgba(165,186,221,0.06)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = strokeInk;
    ctx.globalAlpha = inheritedAlpha * 0.2;
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 1.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = strokeInk;
  ctx.lineWidth = isActiveMoon ? 0.9 : 0.72;
  ctx.globalAlpha = inheritedAlpha * (isActiveMoon ? 0.6 : 0.48);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  if (isActiveMoon && illum <= 0.04) {
    ctx.fillStyle = strokeInk;
    ctx.globalAlpha = inheritedAlpha * 0.14;
    ctx.fill();
  }

  if (illum > 0.04) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = strokeInk;
    ctx.globalAlpha = inheritedAlpha * (isActiveMoon ? 0.44 : 0.28);

    if (illum >= 0.96) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Half-disc + elliptical terminator mask in normalized coordinates
      const steps = 28;
      const signX = waxing ? 1 : -1;
      const termSignX = waxing ? (illum > 0.5 ? -1 : 1) : illum > 0.5 ? 1 : -1;

      ctx.beginPath();
      for (let i = 0; i <= steps; i += 1) {
        const theta = -Math.PI / 2 + (i / steps) * Math.PI;
        const px = cx + signX * r * Math.cos(theta);
        const py = cy + r * Math.sin(theta);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      for (let i = steps; i >= 0; i -= 1) {
        const theta = -Math.PI / 2 + (i / steps) * Math.PI;
        const px = cx + termSignX * rx * Math.cos(theta);
        const py = cy + r * Math.sin(theta);
        ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Draws the History-spread right-page concentric celestial astrolabe + faint copperplate
 * watermark directly onto the Keepsake canvas behind the central oracle answer.
 */
export function drawHistoryStyleAstrolabeBackdrop(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  diameter: number,
  ganzhi: GanzhiDateInfo,
  theme: AstrolabeCanvasTheme,
  watermarkCanvas: HTMLCanvasElement | null,
): void {
  // 1. Faint radially feathered copperplate watermark inside central 60% ring
  // Shares the exact same ink opacity as the astrolabe rings below for a balanced backdrop.
  const backdropOpacity = getKeepsakeBackdropOpacity(theme.isLight);
  if (watermarkCanvas) {
    const wmSize = diameter * 0.6;
    ctx.save();
    ctx.globalAlpha = backdropOpacity;
    ctx.drawImage(
      watermarkCanvas,
      centerX - wmSize / 2,
      centerY - wmSize / 2,
      wmSize,
      wmSize,
    );
    ctx.restore();
  }

  // 2. Medallion CelestialAstrolabe scaled smoothly from 300x300 viewBox
  const scale = diameter / 300;
  const cx = 150;
  const cy = 150;
  const outerR = 136;
  const moonRingR = 116;
  const innerR = 95;
  const moonRadius = 10.2;
  const litMoonIdx = ganzhi.lunarPhaseIdx;

  ctx.save();
  ctx.translate(centerX - diameter / 2, centerY - diameter / 2);
  ctx.scale(scale, scale);
  ctx.globalAlpha = backdropOpacity * (theme.alphaScale ?? 1);

  // Outer guide ring
  ctx.strokeStyle = theme.ringInk;
  ctx.lineWidth = 0.75;
  ctx.save();
  ctx.globalAlpha *= 0.5;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Mid-inner crisp celestial circle
  ctx.save();
  ctx.globalAlpha *= 0.58;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 24 radial celestial rays harmonized within a restrained band so none overpower
  for (let idx = 0; idx < 24; idx += 1) {
    const deg = idx * 15 - 90;
    const rad = (deg * Math.PI) / 180;
    const isSectorRay = idx % 2 === 0;
    const sectorIdx = Math.floor(idx / 2);
    const isActiveRay = isSectorRay && sectorIdx === ganzhi.hourBranchIdx;
    const startR = innerR - 4;
    const endR = isSectorRay ? outerR + 5.5 : outerR;

    ctx.save();
    ctx.strokeStyle = theme.ringInk;
    ctx.lineWidth = isActiveRay ? 0.9 : isSectorRay ? 0.65 : 0.42;
    ctx.globalAlpha *= isActiveRay ? 0.6 : isSectorRay ? 0.46 : 0.36;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * startR, cy + Math.sin(rad) * startR);
    ctx.lineTo(cx + Math.cos(rad) * endR, cy + Math.sin(rad) * endR);
    ctx.stroke();
    ctx.restore();
  }

  // 12 Lunar phases orbiting outer band
  for (let idx = 0; idx < 12; idx += 1) {
    const deg = idx * 30 - 90 + 15;
    const rad = (deg * Math.PI) / 180;
    const mx = cx + Math.cos(rad) * moonRingR;
    const my = cy + Math.sin(rad) * moonRingR;
    drawMoonPhaseGlyph(ctx, mx, my, moonRadius, idx, litMoonIdx === idx, theme);
  }

  // 4 Cardinal 8-point stars on the inner ring (restrained opacity matching outer rings)
  ctx.save();
  ctx.fillStyle = theme.ringInk;
  ctx.globalAlpha *= 0.56;
  [0, 90, 180, 270].forEach((deg) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    drawStarburst(
      ctx,
      cx + Math.cos(rad) * innerR,
      cy + Math.sin(rad) * innerR,
      8.8,
      5.4,
      1.9,
      4,
    );
  });
  ctx.restore();

  // 4 Intercardinal double-ring nodes
  [45, 135, 225, 315].forEach((deg) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    const nx = cx + Math.cos(rad) * innerR;
    const ny = cy + Math.sin(rad) * innerR;
    ctx.save();
    ctx.strokeStyle = theme.ringInk;
    ctx.fillStyle = theme.ringInk;
    ctx.globalAlpha *= 0.54;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.arc(nx, ny, 3.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(nx, ny, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Scattered celestial star dust
  ctx.save();
  ctx.fillStyle = theme.ringInk;
  ctx.globalAlpha *= 0.45;
  STAR_SPECKS.forEach(([sx, sy, sr]) => {
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  // Secondary hand: Sun ecliptic longitude marker on inner ring
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((ganzhi.solarLongitudeDeg * Math.PI) / 180);
  ctx.fillStyle = theme.bgColor;
  ctx.strokeStyle = theme.accentInk;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.arc(0, -innerR, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha *= 0.58;
  ctx.stroke();
  ctx.fillStyle = theme.accentInk;
  ctx.beginPath();
  ctx.arc(0, -innerR, 1.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Primary hand: True solar hour needle aligned softly to 12-branch ring
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((ganzhi.branchDialAngleDeg * Math.PI) / 180);
  ctx.strokeStyle = theme.accentInk;
  ctx.fillStyle = theme.accentInk;
  ctx.lineWidth = 0.9;
  ctx.globalAlpha *= 0.58;
  ctx.beginPath();
  ctx.moveTo(0, -(innerR - 6));
  ctx.lineTo(0, -(outerR + 2));
  ctx.stroke();

  ctx.fillStyle = theme.bgColor;
  ctx.beginPath();
  ctx.moveTo(0, -103);
  ctx.lineTo(2.3, -99.5);
  ctx.lineTo(0, -96);
  ctx.lineTo(-2.3, -99.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = theme.accentInk;
  ctx.beginPath();
  ctx.moveTo(0, -(outerR + 5.5));
  ctx.lineTo(1.9, -(outerR - 0.5));
  ctx.lineTo(0, -(outerR + 1.5));
  ctx.lineTo(-1.9, -(outerR - 0.5));
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

import QRCode from 'qrcode';
import { CHAPTER_MAP, ORACLE_ANSWER_BY_ID } from '../data/answers';
import type { ReadingRecord } from '../types/oracle';
import {
  buildPageShareUrl,
  canShareQuestionInLink,
  formatDateByCalendar,
  formatRecordPageLabel,
  getGanzhiDateInfo,
  SHARED_PLACEHOLDER_QUESTION,
  toChineseUppercaseNumber,
  type CalendarDateFormat,
} from './oracle';
import type { BookPlateAsset } from './plates';
import type { BookThemeSpec } from './themes';

export const KEEPSAKE_WIDTH = 720;
export const KEEPSAKE_HEIGHT = 960;
export const KEEPSAKE_EXPORT_SCALE = 3; // 2160 × 2880 crisp Retina/OLED export

/**
 * Unified backdrop ink opacity shared by the celestial astrolabe and the copperplate
 * watermark in exported keepsake cards. Calibrated to stay legible behind the answer
 * text without ever competing with it.
 */
export const KEEPSAKE_BACKDROP_INK_OPACITY = {
  light: 0.24,
  dark: 0.22,
} as const;

export function getKeepsakeBackdropOpacity(isLight: boolean): number {
  return isLight ? KEEPSAKE_BACKDROP_INK_OPACITY.light : KEEPSAKE_BACKDROP_INK_OPACITY.dark;
}

export function getKeepsakeQuestionLabel(): string {
  return '所问';
}

export function getKeepsakeQuestionDisplay(record: Pick<ReadingRecord, 'question' | 'isSilentQuestion'>): string {
  return record.isSilentQuestion ? '静默之问' : record.question;
}

export function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  if (ctx.measureText(text).width <= maxWidth) {
    return [text];
  }

  const trimmed = text.trim();
  if (!trimmed) return [text];

  const clauses = trimmed.split(/(?<=[，；：。！？])/);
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

  if (/\s/.test(trimmed)) {
    const words = trimmed.split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
      } else {
        if (line) {
          lines.push(line);
          line = '';
        }
        if (ctx.measureText(word).width <= maxWidth) {
          line = word;
        } else {
          for (const ch of Array.from(word)) {
            const testWord = line + ch;
            if (ctx.measureText(testWord).width > maxWidth && line.length > 0) {
              lines.push(line);
              line = ch;
            } else {
              line = testWord;
            }
          }
        }
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  const chars = Array.from(trimmed);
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
  pixelScale: number = 1,
  fallbackUrl?: string,
): void {
  const ecLevel: 'L' | 'M' = shareUrl.length > 120 ? 'L' : 'M';
  let qr: ReturnType<typeof QRCode.create>;
  try {
    qr = QRCode.create(shareUrl, { errorCorrectionLevel: ecLevel });
  } catch {
    qr = QRCode.create(fallbackUrl ?? shareUrl.split('&q=')[0], { errorCorrectionLevel: 'M' });
  }
  const moduleCount = qr.modules.size;
  const pad = 4;
  const matrixSize = boxSize - pad * 2;
  const cell = matrixSize / moduleCount;
  const snap = (v: number) => Math.round(v * pixelScale) / pixelScale;

  ctx.save();

  const tickLen = 7;
  ctx.strokeStyle = theme.frame;
  ctx.globalAlpha = 0.34;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + tickLen);
  ctx.lineTo(x, y);
  ctx.lineTo(x + tickLen, y);
  ctx.moveTo(x + boxSize - tickLen, y);
  ctx.lineTo(x + boxSize, y);
  ctx.lineTo(x + boxSize, y + tickLen);
  ctx.moveTo(x, y + boxSize - tickLen);
  ctx.lineTo(x, y + boxSize);
  ctx.lineTo(x + tickLen, y + boxSize);
  ctx.moveTo(x + boxSize - tickLen, y + boxSize);
  ctx.lineTo(x + boxSize, y + boxSize);
  ctx.lineTo(x + boxSize, y + boxSize - tickLen);
  ctx.stroke();

  ctx.fillStyle = theme.qrInk;
  ctx.globalAlpha = 0.88;
  const ox = x + pad;
  const oy = y + pad;
  for (let row = 0; row < moduleCount; row += 1) {
    const y1 = snap(oy + row * cell);
    const y2 = snap(oy + (row + 1) * cell);
    const h = y2 - y1;
    for (let col = 0; col < moduleCount; col += 1) {
      if (!qr.modules.get(row, col)) continue;
      const x1 = snap(ox + col * cell);
      const x2 = snap(ox + (col + 1) * cell);
      ctx.fillRect(x1, y1, x2 - x1, h);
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
  const cnFont = '600 18.5px "Noto Serif SC Variable", "Noto Serif SC", Georgia, serif';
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

function drawBookmarkRibbonGlyph(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  isLight: boolean,
): void {
  const w = height * 0.72;
  ctx.save();
  ctx.fillStyle = isLight ? '#9d3a36' : '#d2655d';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + height);
  ctx.lineTo(x + w / 2, y + height * 0.74);
  ctx.lineTo(x, y + height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawResolvedCheckGlyph(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  isLight: boolean,
): void {
  ctx.save();
  ctx.strokeStyle = isLight ? '#2f6d40' : '#82c992';
  ctx.lineWidth = Math.max(1.8, size * 0.16);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x + size * 0.14, y + size * 0.54);
  ctx.lineTo(x + size * 0.42, y + size * 0.8);
  ctx.lineTo(x + size * 0.88, y + size * 0.24);
  ctx.stroke();
  ctx.restore();
}

function drawArchivalCardShell(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: BookThemeSpec,
): void {
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, width, height);

  const grad = ctx.createRadialGradient(
    width / 2,
    height * 0.36,
    70,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.72,
  );
  grad.addColorStop(0, theme.glow);
  grad.addColorStop(1, theme.vignette);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = theme.frame;
  ctx.lineWidth = 2;
  ctx.strokeRect(42, 42, width - 84, height - 84);
  ctx.globalAlpha = 0.58;
  ctx.lineWidth = 0.9;
  ctx.strokeRect(54, 54, width - 108, height - 108);
  ctx.globalAlpha = 1;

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
}

export function renderSingleKeepsakeCardToCanvas(
  canvas: HTMLCanvasElement,
  params: {
    record: ReadingRecord;
    theme: BookThemeSpec;
    showQr: boolean;
    hideQuestion: boolean;
    hideTime: boolean;
    showNote?: boolean;
    showStatus?: boolean;
    timeFormat?: CalendarDateFormat;
    loadedPlateImg: HTMLImageElement | null;
    plateAsset: BookPlateAsset | null;
    shareBaseHref?: string;
    scale?: number;
  },
): void {
  const {
    record,
    theme,
    showQr,
    hideQuestion,
    hideTime,
    showNote = false,
    showStatus = true,
    timeFormat = 'ganzhi',
    loadedPlateImg,
    plateAsset,
    shareBaseHref,
    scale = KEEPSAKE_EXPORT_SCALE,
  } = params;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const width = KEEPSAKE_WIDTH;
  const height = KEEPSAKE_HEIGHT;
  canvas.width = width * scale;
  canvas.height = height * scale;

  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  drawArchivalCardShell(ctx, width, height, theme);

  const questionDisplay = getKeepsakeQuestionDisplay(record);
  ctx.font = '400 22px "Noto Serif SC Variable", "Noto Serif SC", Georgia, serif';
  const qLines = hideQuestion ? [] : wrapCanvasText(ctx, questionDisplay, 504).slice(0, 3);

  ctx.font = '600 46px "Noto Serif SC Variable", "Noto Serif SC", Georgia, serif';
  const aLines = wrapCanvasText(ctx, record.answer, 512);

  const originalAnswer =
    record.original || ORACLE_ANSWER_BY_ID[record.answerId]?.original || '';
  const enFont = 'italic 400 15.5px "Cormorant Garamond", Georgia, serif';
  ctx.font = enFont;
  const enLines = originalAnswer ? wrapCanvasText(ctx, originalAnswer, 496).slice(0, 3) : [];

  const hasNote = Boolean(showNote && record.note.trim());
  const noteMaxW = showQr ? width - 84 - 70 - 28 - 84 : width - 168;
  const noteFont = 'italic 400 15.5px "Noto Serif SC Variable", "Noto Serif SC", Georgia, serif';
  ctx.font = noteFont;
  const nLines = hasNote
    ? wrapCanvasText(ctx, `“${record.note.trim()}”`, noteMaxW).slice(0, 2)
    : [];
  const showNoteTime = Boolean(hasNote && !hideTime);

  const noteLineH = 23;
  const noteTimeH = showNoteTime ? 19 : 0;
  const noteBlockH = nLines.length > 0 ? nLines.length * noteLineH + noteTimeH + 14 : 0;

  const colophonY = 834;
  const footerRuleY = hasNote ? Math.min(754, colophonY - 30 - noteBlockH - 18) : 756;

  const stageTopBound = 122;
  const stageAvailableH = footerRuleY - stageTopBound - 24;
  const stageCenterY = Math.round((stageTopBound + footerRuleY) / 2);
  const showQuestionLabel =
    qLines.length > 0 &&
    !(!record.isSilentQuestion && record.question.trim() === SHARED_PLACEHOLDER_QUESTION);
  const qLabelHeight = showQuestionLabel ? 32 : 0;
  const qTextSpan = qLines.length > 0 ? (qLines.length - 1) * 34 : 0;
  let gapQToTopRule = qLines.length > 0 ? 44 : 0;
  let topRuleToAnswer = enLines.length > 0 ? 68 : 74;
  const answerSpan = (aLines.length - 1) * 66;
  const gapAnswerToEn = enLines.length > 0 ? 38 : 0;
  const enLineH = 23;
  const enSpan = enLines.length > 1 ? (enLines.length - 1) * enLineH : 0;
  let answerToBottomRule = enLines.length > 0 ? 30 : 46;
  let bottomRuleToOmen = 40;
  const showResolvedLine = Boolean(showStatus && record.resolved);
  const omenToDate = !hideTime ? 30 : 0;
  const toResolvedLine = showResolvedLine ? 26 : 0;

  const measureStack = () =>
    qLabelHeight +
    qTextSpan +
    gapQToTopRule +
    topRuleToAnswer +
    answerSpan +
    gapAnswerToEn +
    enSpan +
    answerToBottomRule +
    bottomRuleToOmen +
    omenToDate +
    toResolvedLine;

  let totalStackH = measureStack();
  if (totalStackH > stageAvailableH) {
    const excess = totalStackH - stageAvailableH;
    const compress = Math.max(0.62, 1 - excess / Math.max(120, gapQToTopRule + topRuleToAnswer + answerToBottomRule + bottomRuleToOmen));
    gapQToTopRule = Math.round(gapQToTopRule * compress);
    topRuleToAnswer = Math.round(topRuleToAnswer * compress);
    answerToBottomRule = Math.round(answerToBottomRule * compress);
    bottomRuleToOmen = Math.round(bottomRuleToOmen * compress);
    totalStackH = measureStack();
  }

  const stackTopY = Math.max(stageTopBound + 12, Math.round(stageCenterY - totalStackH / 2));
  const qLabelY = stackTopY + 12;
  const qStartY = showQuestionLabel ? qLabelY + 34 : stackTopY + 18;
  const topRuleY =
    qLines.length > 0 ? qStartY + qTextSpan + gapQToTopRule : stackTopY;
  const aStartY = topRuleY + topRuleToAnswer;
  const enStartY = aStartY + answerSpan + gapAnswerToEn;
  const bottomRuleY = enStartY + enSpan + answerToBottomRule;
  const omenY = bottomRuleY + bottomRuleToOmen;
  const dateY = omenY + omenToDate;
  const resolvedY = dateY + toResolvedLine;

  const rawAstrolabeY = Math.round((topRuleY + bottomRuleY) / 2);
  const astrolabeCenterY = Math.max(336, Math.min(506, rawAstrolabeY));
  const astrolabeDiameter = hasNote ? 372 : 392;

  const watermarkTargetSize = Math.round(astrolabeDiameter * 0.6 * scale);
  const watermarkCanvas =
    loadedPlateImg && plateAsset
      ? createPlateWatermarkCanvas(
          loadedPlateImg,
          parsePlateScaleFactor(plateAsset.scaleClass),
          theme.plateInkRgb,
          watermarkTargetSize,
        )
      : null;

  drawHistoryStyleAstrolabeBackdrop(
    ctx,
    width / 2,
    astrolabeCenterY,
    astrolabeDiameter,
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

  const chapter = CHAPTER_MAP[record.chapterId];
  ctx.fillStyle = theme.metaInk;
  ctx.textAlign = 'left';
  ctx.font = '400 15px "Noto Sans SC", system-ui, sans-serif';
  ctx.fillText(chapter.title, 84, 102);

  ctx.fillStyle = theme.titleInk;
  ctx.textAlign = 'right';
  ctx.font = '500 15px "Noto Sans SC", system-ui, sans-serif';
  let pageLabelRightX = width - 84;
  if (showStatus && record.resolved) {
    drawResolvedCheckGlyph(ctx, pageLabelRightX - 13, 90, 13, theme.isLight);
    pageLabelRightX -= 20;
  }
  if (showStatus && record.isFavorite) {
    drawBookmarkRibbonGlyph(ctx, pageLabelRightX - 9.5, 90, 13, theme.isLight);
    pageLabelRightX -= 17;
  }
  ctx.fillText(formatRecordPageLabel(record), pageLabelRightX, 102);

  ctx.save();
  ctx.strokeStyle = theme.frame;
  ctx.globalAlpha = 0.24;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(84, 122);
  ctx.lineTo(width - 84, 122);
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = 'center';
  if (!hideQuestion && qLines.length > 0) {
    if (showQuestionLabel) {
      ctx.fillStyle = theme.labelInk;
      ctx.font = '400 13.5px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText(getKeepsakeQuestionLabel(), width / 2, qLabelY);
    }

    ctx.fillStyle = theme.questionInk;
    ctx.font = '400 22px "Noto Serif SC Variable", "Noto Serif SC", Georgia, serif';
    qLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, qStartY + idx * 34);
    });
  }

  ctx.strokeStyle = theme.frame;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 48, topRuleY);
  ctx.lineTo(width / 2 + 48, topRuleY);
  ctx.stroke();

  ctx.fillStyle = theme.answerInk;
  ctx.font = '600 46px "Noto Serif SC Variable", "Noto Serif SC", Georgia, serif';
  aLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, aStartY + idx * 66);
  });

  if (enLines.length > 0) {
    ctx.save();
    ctx.fillStyle = theme.metaInk;
    ctx.globalAlpha = 0.92;
    ctx.font = enFont;
    enLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, enStartY + idx * enLineH);
    });
    ctx.restore();
  }

  ctx.strokeStyle = theme.frame;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 48, bottomRuleY);
  ctx.lineTo(width / 2 + 48, bottomRuleY);
  ctx.stroke();

  ctx.fillStyle = theme.footerInk;
  ctx.font = '400 14.5px "Noto Sans SC", system-ui, sans-serif';
  ctx.fillText(`${record.keyword}  ·  ${record.omen}`, width / 2, omenY);

  if (!hideTime) {
    ctx.fillStyle = theme.dateInk;
    ctx.font = '400 12.5px "Noto Sans SC", system-ui, sans-serif';
    ctx.fillText(formatDateByCalendar(record.createdAt, timeFormat), width / 2, dateY);
  }

  if (showResolvedLine) {
    const resolvedLabel =
      !hideTime && record.resolvedAt
        ? `已解决 · ${formatDateByCalendar(record.resolvedAt, timeFormat)}`
        : '已解决';
    ctx.save();
    ctx.font = '400 12px "Noto Sans SC", system-ui, sans-serif';
    ctx.fillStyle = theme.isLight ? '#2f6d40' : '#82c992';
    ctx.textAlign = 'left';
    const textW = ctx.measureText(resolvedLabel).width;
    const iconSize = 11.5;
    const iconGap = 5;
    const groupW = iconSize + iconGap + textW;
    const startX = width / 2 - groupW / 2;
    drawResolvedCheckGlyph(ctx, startX, resolvedY - 10, iconSize, theme.isLight);
    ctx.fillText(resolvedLabel, startX + iconSize + iconGap, resolvedY);
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = theme.frame;
  ctx.globalAlpha = 0.24;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(84, footerRuleY);
  ctx.lineTo(width - 84, footerRuleY);
  ctx.stroke();
  ctx.restore();

  // Optional marginalia note placed bottom-left above platform colophon
  if (nLines.length > 0) {
    const noteStartY = footerRuleY + 26;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.fillStyle = theme.noteInk;
    ctx.font = noteFont;
    nLines.forEach((line, idx) => {
      ctx.fillText(line, 84, noteStartY + idx * noteLineH);
    });
    if (showNoteTime) {
      ctx.fillStyle = theme.dateInk;
      ctx.globalAlpha = 0.85;
      ctx.font = '400 11.5px "Noto Sans SC", system-ui, sans-serif';
      const noteTs = formatDateByCalendar(record.noteUpdatedAt ?? record.createdAt, timeFormat);
      ctx.fillText(`${noteTs} 记`, 84, noteStartY + nLines.length * noteLineH);
    }
    ctx.restore();
  }

  if (showQr || nLines.length > 0) {
    drawPlatformColophon(ctx, 84, nLines.length > 0 ? colophonY : 816, 'left', theme);
  } else {
    drawPlatformColophon(ctx, width / 2, 816, 'center', theme);
  }

  if (showQr) {
    const baseHref =
      shareBaseHref ??
      (typeof window !== 'undefined' ? window.location.href : '');
    const questionToShare =
      !hideQuestion && canShareQuestionInLink(record) ? record.question : undefined;
    const shareUrl = baseHref
      ? buildPageShareUrl(baseHref, record.page, questionToShare)
      : buildPageShareUrl('https://placeholder.local/', record.page, questionToShare).replace(
          'https://placeholder.local/',
          '',
        );
    const fallbackUrl = baseHref
      ? buildPageShareUrl(baseHref, record.page)
      : `?page=${record.page}`;
    const qrY = nLines.length > 0 ? Math.round((footerRuleY + 848 - 70) / 2) : 775;
    drawRestrainedQrSeal(ctx, shareUrl, theme, width - 84 - 70, qrY, 70, scale, fallbackUrl);
  }

  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.metaInk;
  ctx.globalAlpha = 0.62;
  ctx.font = '400 11.5px "Noto Sans SC", system-ui, sans-serif';
  ctx.fillText('仅供参考，不构成建议；如需帮助请咨询相关领域专业人士', width / 2, 882);
  ctx.restore();
}

export interface TimelineRenderEntry {
  record: ReadingRecord;
  yTop: number;
  height: number;
  questionLines: string[];
  answerLines: string[];
  originalLines: string[];
  noteLines: string[];
}

export interface TimelineLayoutPlan {
  width: number;
  height: number;
  scale: number;
  qLines: string[];
  headerBottomY: number;
  listStartY: number;
  entries: TimelineRenderEntry[];
  footerTopY: number;
}

export function computeTimelineLayout(params: {
  question: string;
  series: ReadingRecord[];
  hideQuestion: boolean;
  hideTime?: boolean;
  showNote?: boolean;
  mixedQuestions?: boolean;
  measureQuestion: (text: string, maxWidth: number) => string[];
  measureAnswer: (text: string, maxWidth: number) => string[];
  measureOriginal?: (text: string, maxWidth: number) => string[];
  measureNote: (text: string, maxWidth: number) => string[];
}): TimelineLayoutPlan {
  const width = KEEPSAKE_WIDTH;
  const showNote = params.showNote ?? false;
  const hideTime = params.hideTime ?? false;
  const mixedQuestions = params.mixedQuestions ?? false;
  const qLines =
    mixedQuestions || params.hideQuestion || !params.question.trim()
      ? []
      : params.measureQuestion(params.question.trim(), 536).slice(0, 3);

  const headerBottomY = qLines.length > 0 ? 156 + qLines.length * 32 + 18 : 146;
  let cursorY = headerBottomY + 26;

  const entries: TimelineRenderEntry[] = params.series.map((record, idx) => {
    const itemQuestion = record.isSilentQuestion ? '静默之问' : record.question.trim() || '静默之问';
    const questionLines =
      mixedQuestions && !params.hideQuestion
        ? params.measureNote(`问：${itemQuestion}`, 458).slice(0, 2)
        : [];
    const answerLines = params.measureAnswer(record.answer, 468);
    const originalText =
      record.original || ORACLE_ANSWER_BY_ID[record.answerId]?.original || '';
    const originalLines = originalText
      ? (params.measureOriginal ? params.measureOriginal(originalText, 468) : [originalText]).slice(
          0,
          3,
        )
      : [];
    const trimmedNote = record.note.trim();
    const noteLines =
      showNote && trimmedNote
        ? params.measureNote(`“${trimmedNote}”`, 458).slice(0, 2)
        : [];
    const noteTimeExtra = noteLines.length > 0 && !hideTime ? 18 : 0;
    const entryHeight =
      26 + // row 1: sequence + date
      (questionLines.length > 0 ? questionLines.length * 20 + 4 : 0) +
      answerLines.length * 32 +
      (originalLines.length > 0 ? 4 + originalLines.length * 18 : 0) +
      22 + // row 2 below answer: 籤 · page · keyword · omen
      (noteLines.length > 0 ? 6 + noteLines.length * 22 + noteTimeExtra : 0) +
      (idx < params.series.length - 1 ? 26 : 10);

    const item: TimelineRenderEntry = {
      record,
      yTop: cursorY,
      height: entryHeight,
      questionLines,
      answerLines,
      originalLines,
      noteLines,
    };
    cursorY += entryHeight;
    return item;
  });

  const footerTopY = Math.max(768, cursorY + 20);
  const height = footerTopY + 182;
  // Cap physical bitmap pixel height below ~7600px so high-entry exports stay crisp & memory-safe
  const scale = height * KEEPSAKE_EXPORT_SCALE > 7600 ? 2 : KEEPSAKE_EXPORT_SCALE;

  return {
    width,
    height,
    scale,
    qLines,
    headerBottomY,
    listStartY: headerBottomY + 26,
    entries,
    footerTopY,
  };
}

export function renderTimelineCardToCanvas(
  canvas: HTMLCanvasElement,
  params: {
    series: ReadingRecord[];
    theme: BookThemeSpec;
    showQr?: boolean;
    hideQuestion: boolean;
    hideTime: boolean;
    showNote?: boolean;
    showStatus?: boolean;
    timeFormat?: CalendarDateFormat;
    shareBaseHref?: string;
  },
): void {
  const {
    series,
    theme,
    hideQuestion,
    hideTime,
    showNote = false,
    showStatus = true,
    timeFormat = 'ganzhi',
  } = params;
  if (series.length === 0) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const first = series[0];
  const firstKey = first.isSilentQuestion ? '__silent__' : first.question.trim();
  const mixedQuestions = series.some((item) => {
    const key = item.isSilentQuestion ? '__silent__' : item.question.trim();
    return key !== firstKey;
  });
  const questionText = mixedQuestions || first.isSilentQuestion ? '' : first.question.trim();
  const isResolved = showStatus && !mixedQuestions && series.some((item) => item.resolved);

  const layout = computeTimelineLayout({
    question: questionText,
    series,
    hideQuestion,
    hideTime,
    showNote,
    mixedQuestions,
    measureQuestion: (text, maxW) => {
      ctx.font = '600 22px "Noto Serif SC Variable", "Noto Serif SC", Georgia, serif';
      return wrapCanvasText(ctx, text, maxW);
    },
    measureAnswer: (text, maxW) => {
      ctx.font = '600 22px "Noto Serif SC Variable", "Noto Serif SC", Georgia, serif';
      return wrapCanvasText(ctx, text, maxW);
    },
    measureOriginal: (text, maxW) => {
      ctx.font = 'italic 400 13px "Cormorant Garamond", Georgia, serif';
      return wrapCanvasText(ctx, text, maxW);
    },
    measureNote: (text, maxW) => {
      ctx.font = 'italic 400 14.5px "Noto Serif SC Variable", "Noto Serif SC", Georgia, serif';
      return wrapCanvasText(ctx, text, maxW);
    },
  });

  const { width, height, scale, qLines, headerBottomY, entries, footerTopY } = layout;
  canvas.width = width * scale;
  canvas.height = height * scale;

  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  drawArchivalCardShell(ctx, width, height, theme);

  // Subtle centered astrolabe watermark always locked to exact horizontal & vertical center
  drawHistoryStyleAstrolabeBackdrop(
    ctx,
    width / 2,
    Math.round(height / 2),
    340,
    getGanzhiDateInfo(series[series.length - 1].createdAt),
    {
      isLight: theme.isLight,
      ringInk: theme.astrolabeRingInk,
      accentInk: theme.astrolabeAccentInk,
      bgColor: theme.bg,
      plateInkRgb: theme.plateInkRgb,
      alphaScale: 0.56,
    },
    null,
  );

  // Running folio header
  ctx.fillStyle = theme.metaInk;
  ctx.textAlign = 'left';
  ctx.font = '400 15px "Noto Sans SC", system-ui, sans-serif';
  ctx.fillText(mixedQuestions ? '所选合集' : '同问时间线', 84, 102);

  ctx.fillStyle = theme.titleInk;
  ctx.textAlign = 'right';
  ctx.font = '500 15px "Noto Sans SC", system-ui, sans-serif';
  const countText = mixedQuestions
    ? `共 ${toChineseUppercaseNumber(series.length)} 则`
    : `共 ${toChineseUppercaseNumber(series.length)} 次回响`;
  if (isResolved) {
    ctx.fillStyle = theme.titleInk;
    ctx.fillText(countText, width - 84, 102);
    const countW = ctx.measureText(countText).width;
    const prefix = '已解决 · ';
    const prefixX = width - 84 - countW;
    ctx.fillStyle = theme.isLight ? '#2f6d40' : '#82c992';
    ctx.fillText(prefix, prefixX, 102);
    const prefixW = ctx.measureText(prefix).width;
    drawResolvedCheckGlyph(ctx, prefixX - prefixW - 16, 90, 12.5, theme.isLight);
  } else {
    ctx.fillStyle = theme.titleInk;
    ctx.fillText(countText, width - 84, 102);
  }

  ctx.save();
  ctx.strokeStyle = theme.frame;
  ctx.globalAlpha = 0.24;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(84, 122);
  ctx.lineTo(width - 84, 122);
  ctx.stroke();
  ctx.restore();

  if (qLines.length > 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = theme.labelInk;
    ctx.font = '400 13px "Noto Sans SC", system-ui, sans-serif';
    ctx.fillText('所问', width / 2, 150);

    ctx.fillStyle = theme.questionInk;
    ctx.font = '600 22px "Noto Serif SC Variable", "Noto Serif SC", Georgia, serif';
    qLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, 182 + idx * 32);
    });

    ctx.save();
    ctx.strokeStyle = theme.frame;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(width / 2 - 48, headerBottomY);
    ctx.lineTo(width / 2 + 48, headerBottomY);
    ctx.stroke();
    ctx.restore();
  }

  // Chronological vertical timeline rail & nodes
  const railX = 114;
  const contentX = 148;

  if (entries.length > 1) {
    const firstNodeY = entries[0].yTop + 10;
    const lastNodeY = entries[entries.length - 1].yTop + 10;
    ctx.save();
    ctx.strokeStyle = theme.frame;
    ctx.globalAlpha = 0.34;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(railX, firstNodeY);
    ctx.lineTo(railX, lastNodeY);
    ctx.stroke();
    ctx.restore();
  }

  entries.forEach((entry, idx) => {
    const { record, yTop, questionLines, answerLines, originalLines, noteLines } = entry;
    const nodeY = yTop + 10;
    const isLatest = idx === entries.length - 1;

    // Brass node circle along the rail
    ctx.save();
    ctx.fillStyle = isLatest ? theme.frame : theme.bg;
    ctx.strokeStyle = theme.frame;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(railX, nodeY, isLatest ? 5.5 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Row 1 above answer: ordinal & optional date
    const seqLabel = mixedQuestions
      ? `第${toChineseUppercaseNumber(idx + 1)}则`
      : `第${toChineseUppercaseNumber(idx + 1)}问`;
    const metaText = hideTime
      ? seqLabel
      : `${seqLabel} · ${formatDateByCalendar(record.createdAt, timeFormat)}`;

    ctx.textAlign = 'left';
    ctx.fillStyle = theme.metaInk;
    ctx.font = '400 13px "Noto Sans SC", system-ui, sans-serif';
    ctx.fillText(metaText, contentX, yTop + 14);

    if (showStatus) {
      let badgeRightX = width - 84;
      if (record.resolved) {
        drawResolvedCheckGlyph(ctx, badgeRightX - 12, yTop + 3, 12, theme.isLight);
        badgeRightX -= 18;
      }
      if (record.isFavorite) {
        drawBookmarkRibbonGlyph(ctx, badgeRightX - 8.5, yTop + 3, 11.5, theme.isLight);
      }
    }

    // Optional per-entry question line when multi-selecting mixed questions
    let answerBaseY = yTop + 44;
    if (questionLines.length > 0) {
      ctx.fillStyle = theme.labelInk;
      ctx.font = '400 13px "Noto Sans SC", system-ui, sans-serif';
      questionLines.forEach((line, lineIdx) => {
        ctx.fillText(line, contentX, yTop + 34 + lineIdx * 20);
      });
      answerBaseY = yTop + 34 + questionLines.length * 20 + 10;
    }

    // Answer lines
    ctx.fillStyle = theme.answerInk;
    ctx.font = '600 22px "Noto Serif SC Variable", "Noto Serif SC", Georgia, serif';
    answerLines.forEach((line, lineIdx) => {
      ctx.fillText(line, contentX, answerBaseY + lineIdx * 32);
    });

    let afterAnswerY = answerBaseY + (answerLines.length - 1) * 32;
    if (originalLines.length > 0) {
      const origBaseY = afterAnswerY + 21;
      ctx.save();
      ctx.fillStyle = theme.metaInk;
      ctx.globalAlpha = 0.86;
      ctx.font = 'italic 400 13px "Cormorant Garamond", Georgia, serif';
      originalLines.forEach((line, lineIdx) => {
        ctx.fillText(line, contentX, origBaseY + lineIdx * 18);
      });
      ctx.restore();
      afterAnswerY = origBaseY + (originalLines.length - 1) * 18;
    }

    // Row 2 beneath answer: 籤 · page · keyword · omen
    const tagY = afterAnswerY + 24;
    ctx.fillStyle = theme.footerInk;
    ctx.font = '400 12.5px "Noto Sans SC", system-ui, sans-serif';
    ctx.fillText(
      `${formatRecordPageLabel(record)} · ${record.keyword} · ${record.omen}`,
      contentX,
      tagY,
    );

    // Optional personal note in matching serif-italic voice
    if (noteLines.length > 0) {
      const noteBaseY = tagY + 23;
      ctx.fillStyle = theme.noteInk;
      ctx.font = 'italic 400 14.5px "Noto Serif SC Variable", "Noto Serif SC", Georgia, serif';
      noteLines.forEach((line, lineIdx) => {
        ctx.fillText(line, contentX, noteBaseY + lineIdx * 22);
      });
      if (!hideTime) {
        ctx.save();
        ctx.fillStyle = theme.dateInk;
        ctx.globalAlpha = 0.85;
        ctx.font = '400 11.5px "Noto Sans SC", system-ui, sans-serif';
        const noteTs = formatDateByCalendar(record.noteUpdatedAt ?? record.createdAt, timeFormat);
        ctx.fillText(`${noteTs} 记`, contentX, noteBaseY + noteLines.length * 22 - 2);
        ctx.restore();
      }
    }
  });

  // Footer rule & colophon (no QR code on timeline cards)
  ctx.save();
  ctx.strokeStyle = theme.frame;
  ctx.globalAlpha = 0.24;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(84, footerTopY);
  ctx.lineTo(width - 84, footerTopY);
  ctx.stroke();
  ctx.restore();

  const latestRecord = series[series.length - 1];
  const latestSpanText = hideTime
    ? `共收录 ${toChineseUppercaseNumber(series.length)} 次翻页`
    : `${formatDateByCalendar(series[0].createdAt, timeFormat)} — ${formatDateByCalendar(latestRecord.createdAt, timeFormat)}`;

  drawPlatformColophon(ctx, width / 2, footerTopY + 52, 'center', theme);
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.dateInk;
  ctx.font =
    timeFormat === 'gregorian'
      ? '400 11px "Noto Sans SC", system-ui, sans-serif'
      : '400 12.5px "Noto Sans SC", system-ui, sans-serif';
  ctx.fillText(latestSpanText, width / 2, footerTopY + 84);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.metaInk;
  ctx.globalAlpha = 0.62;
  ctx.font = '400 11.5px "Noto Sans SC", system-ui, sans-serif';
  ctx.fillText('仅供参考，不构成建议；如需帮助请咨询相关领域专业人士', width / 2, footerTopY + 124);
  ctx.restore();
}

export async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), 'image/png'),
    );
    if (blob) {
      return new Uint8Array(await blob.arrayBuffer());
    }
  }
  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] ?? '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

