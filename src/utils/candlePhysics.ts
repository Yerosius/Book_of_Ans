export interface CandleCycleState {
  cycleIndex: number;
  startedAtMs: number;
  initialHeightRatio: number;
  burnDurationSec: number;
}

export interface CandleProjectionParams {
  elapsedSec: number;
  burnDurationSec: number;
  timeSec: number;
  initialHeightRatio?: number;
  reducedMotion?: boolean;
}

export interface CandleFlameState {
  swayDeg: number;
  scaleX: number;
  scaleY: number;
  intensity: number;
  jitterX: number;
  jitterY: number;
  draftOffsetX: number;
  draftOffsetY: number;
  glowRadiusPx: number;
}

export interface CandleProjectionState {
  burnProgress: number;
  initialHeightRatio: number;
  heightRatio: number;
  candleHeightMm: number;
  elevationDeg: number;
  shadowLengthPx: number;
  shadowDx: number;
  shadowDy: number;
  shadowBlurPx: number;
  shadowScale: number;
  shadowAlpha: number;
  lightReachScale: number;
  warmthMix: number;
  envelopeAlpha: number;
  flame: CandleFlameState;
}

export const MIN_INIT_HEIGHT_RATIO = 0.55;
export const MAX_INIT_HEIGHT_RATIO = 1.0;
export const MIN_HEIGHT_RATIO = 0.14;
export const FULL_BURN_CYCLE_SEC = 90;

const MAX_CANDLE_MM = 160;
const DESK_LIGHT_DIST_MM = 340;

// Unit vector from off-screen upper-left light source toward centered tome (~50%, 52%)
const LIGHT_DIR_X = 0.743;
const LIGHT_DIR_Y = 0.669;

function clamp(val: number, min: number, max: number): number {
  return Math.min(Math.max(val, min), max);
}

/**
 * Samples a randomized initial candle height ratio within [0.55, 1.0]
 * so each initialized or auto-reset candle begins at a natural distinct elevation angle.
 */
export function sampleInitialCandleHeight(rng: () => number = Math.random): number {
  const r = clamp(rng(), 0, 1);
  const ratio = MIN_INIT_HEIGHT_RATIO + r * (MAX_INIT_HEIGHT_RATIO - MIN_INIT_HEIGHT_RATIO);
  return Number(ratio.toFixed(4));
}

/**
 * Computes how long a candle starting at `initialHeightRatio` takes to burn down to `MIN_HEIGHT_RATIO`.
 */
export function computeBurnDurationSec(
  initialHeightRatio: number,
  fullCycleDurationSec: number = FULL_BURN_CYCLE_SEC,
): number {
  const safeInit = clamp(initialHeightRatio, MIN_INIT_HEIGHT_RATIO, MAX_INIT_HEIGHT_RATIO);
  const fullSpan = 1 - MIN_HEIGHT_RATIO;
  const remainingSpan = Math.max(0.05, safeInit - MIN_HEIGHT_RATIO);
  const safeCycle = fullCycleDurationSec > 0 ? fullCycleDurationSec : FULL_BURN_CYCLE_SEC;
  return Number(((remainingSpan / fullSpan) * safeCycle).toFixed(3));
}

export function createCandleCycle(
  nowMs: number,
  rng: () => number = Math.random,
  fullCycleDurationSec: number = FULL_BURN_CYCLE_SEC,
  cycleIndex: number = 0,
): CandleCycleState {
  const initialHeightRatio = sampleInitialCandleHeight(rng);
  const burnDurationSec = computeBurnDurationSec(initialHeightRatio, fullCycleDurationSec);
  return {
    cycleIndex,
    startedAtMs: nowMs,
    initialHeightRatio,
    burnDurationSec,
  };
}

/**
 * Advances or automatically resets the candle cycle with a newly randomized height
 * once the current candle has burned down to exhaustion.
 */
export function advanceCandleCycle(
  cycle: CandleCycleState,
  nowMs: number,
  rng: () => number = Math.random,
  fullCycleDurationSec: number = FULL_BURN_CYCLE_SEC,
): CandleCycleState {
  const elapsedSec = (nowMs - cycle.startedAtMs) / 1000;
  if (elapsedSec < cycle.burnDurationSec) {
    return cycle;
  }
  return createCandleCycle(nowMs, rng, fullCycleDurationSec, cycle.cycleIndex + 1);
}

/**
 * Samples multi-harmonic wind-blown candlelight oscillation and brightness flicker
 * for an off-screen upper-left background flame source.
 */
export function sampleCandleFlame(
  timeSec: number,
  heightRatio: number,
  reducedMotion: boolean = false,
): CandleFlameState {
  const safeHeight = clamp(heightRatio, MIN_HEIGHT_RATIO, 1);
  if (reducedMotion) {
    return {
      swayDeg: 0,
      scaleX: 1,
      scaleY: 1,
      intensity: 0.94,
      jitterX: 0,
      jitterY: 0,
      draftOffsetX: 0,
      draftOffsetY: 0,
      glowRadiusPx: 280 + safeHeight * 90,
    };
  }

  // Slow room air current + sharper breeze gusts + fast convection flicker
  const breezeEnvelope = 0.72 + 0.52 * (0.5 + 0.5 * Math.sin(timeSec * 0.43 + 0.8));
  const slowWave = Math.sin(timeSec * 1.35) * 0.58 + Math.sin(timeSec * 2.21 + 1.1) * 0.42;
  const gustWave = (Math.sin(timeSec * 4.4 + 0.4) * 0.6 + Math.cos(timeSec * 6.8) * 0.4) * breezeEnvelope;
  const microFlicker = Math.sin(timeSec * 11.8 + 2.1) * 0.5 + Math.sin(timeSec * 17.2) * 0.5;

  // Shorter stub candles flicker and lean slightly more strongly in air drafts
  const stubFactor = 1 + (1 - safeHeight) * 0.34;
  const swayDeg = (slowWave * 7.2 + gustWave * 4.2) * stubFactor;
  const scaleY = clamp(1 + (slowWave * 0.065 + gustWave * 0.06 + microFlicker * 0.03) * stubFactor, 0.82, 1.24);
  const scaleX = clamp(1 - (scaleY - 1) * 0.42 + microFlicker * 0.025, 0.86, 1.14);
  const intensity = clamp(0.95 + slowWave * 0.075 + gustWave * 0.095 + microFlicker * 0.055, 0.72, 1.2);

  // Noticeable background light-pool drift and cast-shadow sway under room drafts
  const draftOffsetX = Number(((slowWave * 16 + gustWave * 11) * stubFactor).toFixed(2));
  const draftOffsetY = Number(((slowWave * 9 + gustWave * 7.5 + microFlicker * 2.5) * stubFactor).toFixed(2));
  const jitterX = Number(((slowWave * 4.4 + gustWave * 3.1) * stubFactor).toFixed(2));
  const jitterY = Number(((slowWave * 2.8 + gustWave * 2.2 + microFlicker * 0.9) * stubFactor).toFixed(2));
  const glowRadiusPx = Number((260 + safeHeight * 110 + (intensity - 0.95) * 160).toFixed(1));

  return {
    swayDeg: Number(swayDeg.toFixed(2)),
    scaleX: Number(scaleX.toFixed(4)),
    scaleY: Number(scaleY.toFixed(4)),
    intensity: Number(intensity.toFixed(4)),
    jitterX,
    jitterY,
    draftOffsetX,
    draftOffsetY,
    glowRadiusPx,
  };
}

/**
 * Physically models candle burn-down and grazing-angle shadow projection across the desk:
 * as the candle shortens, flame elevation drops, lengthening and sharpening the book's cast shadow.
 */
export function computeCandleProjection({
  elapsedSec,
  burnDurationSec,
  timeSec,
  initialHeightRatio = 1,
  reducedMotion = false,
}: CandleProjectionParams): CandleProjectionState {
  const safeDuration = burnDurationSec > 0 ? burnDurationSec : 1;
  const safeInit = clamp(initialHeightRatio, MIN_INIT_HEIGHT_RATIO, MAX_INIT_HEIGHT_RATIO);
  const burnProgress = clamp(elapsedSec / safeDuration, 0, 1);

  const heightRatio = Number(
    clamp(safeInit - burnProgress * (safeInit - MIN_HEIGHT_RATIO), MIN_HEIGHT_RATIO, 1).toFixed(4),
  );
  const candleHeightMm = Number((heightRatio * MAX_CANDLE_MM).toFixed(2));

  const elevationRad = Math.atan2(candleHeightMm, DESK_LIGHT_DIST_MM);
  const elevationDeg = Number(((elevationRad * 180) / Math.PI).toFixed(2));

  // Optical cast shadow length grows inversely with tan(elevation)
  const rawCot = 1 / Math.max(Math.tan(elevationRad), 0.065);
  const tallCot = DESK_LIGHT_DIST_MM / MAX_CANDLE_MM; // ~2.125 at full height 1.0
  const stretchRatio = clamp(rawCot / tallCot, 1, 3.85);

  const flame = sampleCandleFlame(timeSec, heightRatio, reducedMotion);

  // Smooth fade-in after auto-reset (~1.4s) & gentle burnout fade (~1.4s) so cycle reset feels organic
  const clampedElapsed = clamp(elapsedSec, 0, safeDuration);
  const fadeWindowSec = Math.min(1.4, safeDuration * 0.12);
  const igniteAlpha = fadeWindowSec > 0 ? clamp(clampedElapsed / fadeWindowSec, 0.25, 1) : 1;
  const snuffAlpha =
    fadeWindowSec > 0 ? clamp((safeDuration - clampedElapsed) / fadeWindowSec, 0.35, 1) : 1;
  const envelopeAlpha = Number((reducedMotion ? 1 : Math.min(igniteAlpha, snuffAlpha)).toFixed(3));

  const baseShadowPx = 15;
  const shadowLengthPx = Number((baseShadowPx * stretchRatio).toFixed(2));
  const shadowDx = Number((LIGHT_DIR_X * shadowLengthPx + flame.jitterX).toFixed(2));
  const shadowDy = Number((LIGHT_DIR_Y * shadowLengthPx + flame.jitterY).toFixed(2));

  // Normalize global drop-off from heightRatio = 1.0 down to MIN_HEIGHT_RATIO
  const overallDrop = clamp((1 - heightRatio) / (1 - MIN_HEIGHT_RATIO), 0, 1);

  const shadowBlurPx = Number((26 - overallDrop * 8 + (flame.intensity - 0.95) * 8).toFixed(2));
  const shadowScale = Number((1 + overallDrop * 0.11).toFixed(4));
  const shadowAlpha = Number(
    clamp(0.72 + overallDrop * 0.2 + (flame.intensity - 0.95) * 0.22, 0.65, 0.95).toFixed(3),
  );
  const lightReachScale = Number(
    clamp(1.04 - overallDrop * 0.3 + (flame.intensity - 0.95) * 0.22, 0.68, 1.15).toFixed(4),
  );
  const warmthMix = Number(clamp(overallDrop * 0.85 + (1 - flame.intensity) * 0.45, 0, 1).toFixed(3));

  return {
    burnProgress: Number(burnProgress.toFixed(4)),
    initialHeightRatio: Number(safeInit.toFixed(4)),
    heightRatio,
    candleHeightMm,
    elevationDeg,
    shadowLengthPx,
    shadowDx,
    shadowDy,
    shadowBlurPx,
    shadowScale,
    shadowAlpha,
    lightReachScale,
    warmthMix,
    envelopeAlpha,
    flame,
  };
}
