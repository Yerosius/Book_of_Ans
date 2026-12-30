import type { GanzhiDateInfo } from './oracle';

export interface AstrolabeCanvasTheme {
  isLight: boolean;
  ringInk: string;
  accentInk: string;
  bgColor: string;
  plateInkRgb: [number, number, number];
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
        // Copperplate lines are dark on warm parchment; map dark strokes to ink opacity
        const inkStrength = Math.min(1, Math.max(0, (216 - lum) / 150));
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

  ctx.save();
  if (isActiveMoon) {
    const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 2);
    halo.addColorStop(0, theme.isLight ? 'rgba(192,157,98,0.22)' : 'rgba(207,220,242,0.24)');
    halo.addColorStop(0.45, theme.isLight ? 'rgba(178,142,84,0.08)' : 'rgba(165,186,221,0.09)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = strokeInk;
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 1.2, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = strokeInk;
  ctx.lineWidth = isActiveMoon ? 0.95 : 0.7;
  ctx.globalAlpha = isActiveMoon ? 0.75 : 0.45;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  if (isActiveMoon && illum <= 0.04) {
    ctx.fillStyle = strokeInk;
    ctx.globalAlpha = 0.12;
    ctx.fill();
  }

  if (illum > 0.04) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = strokeInk;
    ctx.globalAlpha = isActiveMoon ? (theme.isLight ? 0.48 : 0.54) : 0.24;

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
  if (watermarkCanvas) {
    const wmSize = diameter * 0.6;
    ctx.save();
    ctx.globalAlpha = theme.isLight ? 0.16 : 0.17;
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
  ctx.globalAlpha = theme.isLight ? 0.34 : 0.28;

  // Outer guide ring
  ctx.strokeStyle = theme.ringInk;
  ctx.lineWidth = 0.7;
  ctx.save();
  ctx.globalAlpha *= 0.42;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Mid-inner crisp celestial circle
  ctx.save();
  ctx.globalAlpha *= 0.62;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 24 radial celestial rays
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
    ctx.lineWidth = isActiveRay ? 1.0 : isSectorRay ? 0.65 : 0.38;
    ctx.globalAlpha *= isActiveRay ? 0.85 : isSectorRay ? 0.38 : 0.22;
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

  // 4 Cardinal 8-point stars on the inner ring
  ctx.save();
  ctx.fillStyle = theme.ringInk;
  ctx.globalAlpha *= 0.82;
  [0, 90, 180, 270].forEach((deg) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    drawStarburst(
      ctx,
      cx + Math.cos(rad) * innerR,
      cy + Math.sin(rad) * innerR,
      9.2,
      5.6,
      2.0,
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
    ctx.globalAlpha *= 0.68;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(nx, ny, 3.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(nx, ny, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Scattered celestial star dust
  ctx.save();
  ctx.fillStyle = theme.ringInk;
  ctx.globalAlpha *= 0.42;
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
  ctx.globalAlpha *= 0.62;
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
  ctx.globalAlpha *= 0.62;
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
