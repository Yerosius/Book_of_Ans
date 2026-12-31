export type PerformanceAutoReason =
  | 'reduced-motion'
  | 'low-battery'
  | 'power-save'
  | 'low-hardware'
  | 'low-fps';

export interface StaticDeviceSignals {
  prefersReducedMotion: boolean;
  hardwareConcurrency?: number;
  deviceMemory?: number;
  saveData?: boolean;
}

export interface BatterySignals {
  level?: number;
  charging?: boolean;
}

export const LOW_BATTERY_THRESHOLD = 0.2;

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

export function detectBatteryPerformanceReason(
  battery: BatterySignals | null | undefined,
): PerformanceAutoReason | null {
  if (!battery || typeof battery.level !== 'number' || !Number.isFinite(battery.level)) {
    return null;
  }
  if (battery.charging === true) {
    return null;
  }
  if (battery.level >= 0 && battery.level <= LOW_BATTERY_THRESHOLD) {
    return 'low-battery';
  }
  return null;
}

/**
 * Evaluates zero-cost static browser signals to decide whether to auto-enable
 * eco mode (节能模式) when the user has not explicitly saved a manual preference.
 * Undefined hardware hints (e.g., Firefox/Safari omitting `deviceMemory`) are ignored.
 */
export function detectStaticPerformanceReason(
  signals: StaticDeviceSignals,
): PerformanceAutoReason | null {
  if (signals.prefersReducedMotion) {
    return 'reduced-motion';
  }

  if (signals.saveData === true) {
    return 'power-save';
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

interface BatteryManagerLike extends EventTarget {
  level: number;
  charging: boolean;
}

interface NetworkConnectionLike extends EventTarget {
  saveData?: boolean;
}

/**
 * Subscribes to the Battery Status API (where supported, e.g., Chromium/Android)
 * to auto-enable eco mode when unplugged and battery level is at or below 20%.
 */
export function subscribeBatteryLowPower(params: {
  onChange: (reason: PerformanceAutoReason | null) => void;
  win?: Window;
}): () => void {
  const win = params.win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!win) return () => {};
  const nav = win.navigator as Navigator & {
    getBattery?: () => Promise<BatteryManagerLike>;
  };
  if (typeof nav?.getBattery !== 'function') {
    return () => {};
  }

  let disposed = false;
  let batteryRef: BatteryManagerLike | null = null;

  const emit = () => {
    if (disposed || !batteryRef) return;
    params.onChange(
      detectBatteryPerformanceReason({
        level: batteryRef.level,
        charging: batteryRef.charging,
      }),
    );
  };

  nav
    .getBattery()
    .then((battery) => {
      if (disposed || !battery) return;
      batteryRef = battery;
      emit();
      battery.addEventListener?.('levelchange', emit);
      battery.addEventListener?.('chargingchange', emit);
    })
    .catch(() => {
      // Silently ignore when Battery Status API is unavailable or blocked
    });

  return () => {
    disposed = true;
    if (batteryRef) {
      batteryRef.removeEventListener?.('levelchange', emit);
      batteryRef.removeEventListener?.('chargingchange', emit);
      batteryRef = null;
    }
  };
}

/**
 * Subscribes to Network Information `saveData` changes (often toggled alongside
 * Android/browser power- and data-saving modes).
 */
export function subscribePowerSaveSignal(params: {
  onChange: (enabled: boolean) => void;
  win?: Window;
}): () => void {
  const win = params.win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!win) return () => {};
  const nav = win.navigator as Navigator & {
    connection?: NetworkConnectionLike;
  };
  const conn = nav?.connection;
  if (!conn || typeof conn.addEventListener !== 'function') {
    return () => {};
  }

  const handleChange = () => {
    params.onChange(conn.saveData === true);
  };

  conn.addEventListener('change', handleChange);
  return () => {
    conn.removeEventListener?.('change', handleChange);
  };
}

export function getPerformanceAutoNoticeMessage(reason: PerformanceAutoReason): string {
  if (reason === 'reduced-motion') {
    return '检测到系统已开启减弱动态效果，已自动开启精简动效';
  }
  if (reason === 'low-battery') {
    return '检测到设备电量偏低（≤20%），已自动开启精简动效';
  }
  if (reason === 'power-save') {
    return '检测到省电或省流量状态，已自动开启精简动效';
  }
  return '检测到设备负载较高，已自动开启精简动效';
}
