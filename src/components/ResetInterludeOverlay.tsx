import { useEffect, useState } from 'react';
import type { CapturedPageSnapshot } from '../utils/capturePageCanvas';
import { formatCycleLabel } from '../utils/storageReset';
import { BurningPageOverlay } from './BurningPageOverlay';

export type ResetSequencePhase = 'idle' | 'burning' | 'interlude' | 'rebirth';

interface ResetInterludeOverlayProps {
  phase: ResetSequencePhase;
  snapshot: CapturedPageSnapshot | null;
  burnSeed: number;
  isDarkTheme: boolean;
  backdropColor: string;
  cycleNumber: number;
  reducedMotion: boolean;
  updateStatusText: string | null;
  onBurnComplete: () => void;
}

/**
 * Full-viewport ritual overlay for factory reset:
 * 1. GPU WebGL burn sweeps across the entire screen (desk + book) into a hushed theme backdrop.
 * 2. Calm interlude displays "本回终" and "X周目" while storage clears and app version updates.
 * 3. Fades away seamlessly as the brand-new 《答案之書》 rises back onto the desk.
 */
export function ResetInterludeOverlay({
  phase,
  snapshot,
  burnSeed,
  isDarkTheme,
  backdropColor,
  cycleNumber,
  reducedMotion,
  updateStatusText,
  onBurnComplete,
}: ResetInterludeOverlayProps) {
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    if (phase === 'rebirth') {
      setFadingOut(true);
    } else {
      setFadingOut(false);
    }
  }, [phase]);

  if (phase === 'idle') return null;

  const isLightBackdrop = !isDarkTheme;
  const textPrimary = isLightBackdrop ? '#2c2218' : '#efe7d6';
  const textMuted = isLightBackdrop ? 'rgba(92, 74, 52, 0.8)' : 'rgba(215, 185, 130, 0.78)';
  const ruleGradient = isLightBackdrop
    ? 'linear-gradient(to right, transparent, rgba(141, 104, 51, 0.55), transparent)'
    : 'linear-gradient(to right, transparent, rgba(215, 185, 130, 0.55), transparent)';

  return (
    <div
      data-testid="reset-interlude-overlay"
      data-reset-phase={phase}
      aria-live="polite"
      style={{ backgroundColor: backdropColor }}
      className={`fixed inset-0 z-[90] flex items-center justify-center transition-opacity duration-900 ease-out ${
        fadingOut ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Subtle theme vignette so the blank screen feels warm and literary */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: isLightBackdrop
            ? 'radial-gradient(circle at 50% 48%, rgba(255,250,240,0.45) 0%, transparent 65%)'
            : 'radial-gradient(circle at 50% 48%, rgba(194,155,95,0.08) 0%, transparent 62%)',
        }}
      />

      {/* Full-viewport burning layer */}
      {phase === 'burning' && snapshot && !reducedMotion ? (
        <BurningPageOverlay
          key={`screen-burn-${burnSeed}`}
          snapshot={snapshot}
          roundedClassName=""
          seed={burnSeed}
          originX={0.5}
          originY={0.86}
          durationMs={2350}
          opaqueCharredBackdrop
          onComplete={onBurnComplete}
        />
      ) : null}

      {/* Calm interlude message: 本回终 / X周目 */}
      {phase === 'interlude' || phase === 'rebirth' ? (
        <div className="relative z-10 flex flex-col items-center px-6 text-center">
          <div
            aria-hidden="true"
            style={{ background: ruleGradient }}
            className="mb-6 h-px w-20"
          />
          <p
            style={{ color: textPrimary }}
            className="interlude-title-enter font-oracle text-[clamp(1.9rem,4.5vw,2.75rem)] font-semibold tracking-[0.32em] pl-[0.32em]"
          >
            本回终
          </p>
          <p
            style={{ color: textMuted }}
            className="interlude-sub-enter font-oracle mt-3.5 text-sm tracking-[0.26em] pl-[0.26em] sm:text-base"
          >
            {formatCycleLabel(cycleNumber)}
          </p>
          <div
            aria-hidden="true"
            style={{ background: ruleGradient }}
            className="mt-6 h-px w-20"
          />
          {updateStatusText ? (
            <p
              style={{ color: textMuted }}
              className="mt-5 text-[11px] tracking-[0.14em] opacity-80"
            >
              {updateStatusText}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
