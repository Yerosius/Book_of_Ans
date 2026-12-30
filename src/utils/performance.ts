export type PerformanceAutoReason = 'reduced-motion' | 'low-hardware' | 'low-fps';

export interface StaticDeviceSignals {
  prefersReducedMotion: boolean;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  saveData?: boolean;
}

export interface FrameProbeResult {
  slow: boolean;
  sampleCount: number;
  medianMs: number;
}

const MAX_VALID_DELTA_MS = 250;
const MIN_VALID_SAMPLES = 10;
const SLOW_MEDIAN_MS = 40; // < 25 FPS (avoids false-positives on 30Hz power-save screens)
const SLOW_FRAME_MS = 34;
const SLOW_FRAME_RATIO = 0.6;

/**
 * Evaluates zero-cost static browser signals to decide whether to auto-enable
 * performance mode when the user has not explicitly saved a manual preference.
 * Undefined hardware hints (e.g., Firefox/Safari omitting `deviceMemory`) are ignored.
 */
export function detectStaticPerformanceReason(
  signals: StaticDeviceSignals,
): PerformanceAutoReason | null {
  if (signals.prefersReducedMotion) {
    return 'reduced-motion';
  }

  if (
    typeof signals.hardwareConcurrency === 'number' &&
    signals.hardwareConcurrency > 0 &&
    signals.hardwareConcurrency <= 2
  ) {
    return 'low-hardware';
  }

  if (
    typeof signals.deviceMemory === 'number' &&
    signals.deviceMemory > 0 &&
    signals.deviceMemory <= 2
  ) {
    return 'low-hardware';
  }

  if (signals.saveData === true) {
    return 'low-hardware';
  }

  return null;
}

/**
 * Evaluates sampled `requestAnimationFrame` deltas while ignoring long GC/tab-switch
 * gaps so only sustained sluggish rendering triggers performance mode.
 */
export function evaluateFrameTimings(deltasMs: number[]): FrameProbeResult {
  const valid = deltasMs
    .filter((d) => Number.isFinite(d) && d > 0 && d <= MAX_VALID_DELTA_MS)
    .sort((a, b) => a - b);

  if (valid.length < MIN_VALID_SAMPLES) {
    return { slow: false, sampleCount: valid.length, medianMs: 0 };
  }

  const mid = Math.floor(valid.length / 2);
  const medianMs =
    valid.length % 2 === 0 ? (valid[mid - 1] + valid[mid]) / 2 : valid[mid];

  const slowCount = valid.filter((d) => d >= SLOW_FRAME_MS).length;
  const slow = medianMs >= SLOW_MEDIAN_MS && slowCount / valid.length >= SLOW_FRAME_RATIO;

  return {
    slow,
    sampleCount: valid.length,
    medianMs: Number(medianMs.toFixed(1)),
  };
}

export function readStaticDeviceSignals(
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined,
): StaticDeviceSignals {
  if (!win) {
    return { prefersReducedMotion: false };
  }

  const prefersReducedMotion = Boolean(
    win.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const nav = win.navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };

  return {
    prefersReducedMotion,
    hardwareConcurrency:
      typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined,
    deviceMemory: typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : undefined,
    saveData: nav?.connection?.saveData === true,
  };
}

/**
 * Runs a brief, abortable rAF probe after initial paint settles to catch low-end
 * GPUs or throttled devices whose static hints are absent or optimistic.
 */
export function startFrameRateProbe(params: {
  onSlowDetected: (result: FrameProbeResult) => void;
  delayMs?: number;
  targetFrames?: number;
}): () => void {
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    return () => {};
  }

  const delayMs = params.delayMs ?? 900;
  const targetFrames = params.targetFrames ?? 16;
  let cancelled = false;
  let rafId: number | null = null;
  let timerId: number | null = null;
  let lastTs: number | null = null;
  const deltas: number[] = [];

  const cleanup = () => {
    cancelled = true;
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    document.removeEventListener('visibilitychange', handleVisibility);
  };

  const handleVisibility = () => {
    if (document.hidden) {
      cleanup();
    }
  };

  const step = (ts: number) => {
    if (cancelled || document.hidden) {
      cleanup();
      return;
    }
    if (lastTs !== null) {
      deltas.push(ts - lastTs);
    }
    lastTs = ts;

    if (deltas.length >= targetFrames) {
      const result = evaluateFrameTimings(deltas);
      cleanup();
      if (result.slow) {
        params.onSlowDetected(result);
      }
      return;
    }
    rafId = window.requestAnimationFrame(step);
  };

  document.addEventListener('visibilitychange', handleVisibility);
  timerId = window.setTimeout(() => {
    timerId = null;
    if (cancelled || document.hidden) {
      cleanup();
      return;
    }
    rafId = window.requestAnimationFrame(step);
  }, delayMs);

  return cleanup;
}

export function getPerformanceAutoNoticeMessage(reason: PerformanceAutoReason): string {
  if (reason === 'reduced-motion') {
    return '检测到系统已开启减弱动态效果，已自动开启性能模式';
  }
  return '检测到设备性能较弱，已自动开启性能模式';
}
