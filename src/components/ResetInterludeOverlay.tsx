import { useEffect, useState } from 'react';
import type { CapturedPageSnapshot } from '../utils/capturePageCanvas';
import {
  formatDateByCalendar,
  formatDateTooltipByCalendar,
  type CalendarDateFormat,
} from '../utils/oracle';
import { formatCycleLabel } from '../utils/storageReset';
import { BurningPageOverlay } from './BurningPageOverlay';

export type ResetSequencePhase = 'idle' | 'burning' | 'interlude' | 'rebirth';
export type ResetInterludeStage = 'ending' | 'starting';

interface ResetInterludeOverlayProps {
  phase: ResetSequencePhase;
  interludeStage: ResetInterludeStage;
  snapshot: CapturedPageSnapshot | null;
  burnSeed: number;
  isDarkTheme: boolean;
  backdropColor: string;
  cycleNumber: number;
  endingCycleStartedAt: number;
  nextCycleStartedAt: number;
  calendarFormat?: CalendarDateFormat;
  reducedMotion: boolean;
  updateStatusText: string | null;
  onBurnComplete: () => void;
}

/**
 * Full-viewport ritual overlay for factory reset:
 * 1. GPU WebGL burn sweeps across the entire screen (desk + book) into a hushed theme backdrop.
 * 2. Sequential interlude shows "本回终" (with ending cycle start time), fades cleanly,
 *    then shows "X周目" (with the current start time) while storage clears and app updates.
 * 3. Fades away seamlessly as the brand-new 《答案之書》 rises back onto the desk.
 */
export function ResetInterludeOverlay({
  phase,
  interludeStage,
  snapshot,
  burnSeed,
  isDarkTheme,
  backdropColor,
  cycleNumber,
  endingCycleStartedAt,
  nextCycleStartedAt,
  calendarFormat = 'ganzhi',
  reducedMotion,
  updateStatusText,
  onBurnComplete,
}: ResetInterludeOverlayProps) {
  const [fadingOut, setFadingOut] = useState(false);
  const [displayedStage, setDisplayedStage] = useState<ResetInterludeStage>('ending');
  const [stageExiting, setStageExiting] = useState(false);

  useEffect(() => {
    if (phase === 'rebirth') {
      setFadingOut(true);
    } else {
      setFadingOut(false);
    }
  }, [phase]);

  useEffect(() => {
    if (phase === 'idle' || phase === 'burning') {
      setDisplayedStage('ending');
      setStageExiting(false);
      return;
    }
    if (interludeStage === displayedStage) {
      setStageExiting(false);
      return;
    }
    if (reducedMotion) {
      setDisplayedStage(interludeStage);
      setStageExiting(false);
      return;
    }
    setStageExiting(true);
    const timer = window.setTimeout(() => {
      setDisplayedStage(interludeStage);
      setStageExiting(false);
    }, 420);
    return () => window.clearTimeout(timer);
  }, [displayedStage, interludeStage, phase, reducedMotion]);

  if (phase === 'idle') return null;

  const isLightBackdrop = !isDarkTheme;
  const textPrimary = isLightBackdrop ? '#2c2218' : '#efe7d6';
  const textMuted = isLightBackdrop ? 'rgba(92, 74, 52, 0.8)' : 'rgba(215, 185, 130, 0.78)';
  const ruleGradient = isLightBackdrop
    ? 'linear-gradient(to right, transparent, rgba(141, 104, 51, 0.55), transparent)'
    : 'linear-gradient(to right, transparent, rgba(215, 185, 130, 0.55), transparent)';

  const isEndingStage = displayedStage === 'ending';
  const stageTitle = isEndingStage ? '本回终' : formatCycleLabel(cycleNumber);
  const stageSubtitle = isEndingStage
    ? `${formatDateByCalendar(endingCycleStartedAt, calendarFormat)} — ${formatDateByCalendar(nextCycleStartedAt, calendarFormat)}`
    : formatDateByCalendar(nextCycleStartedAt, calendarFormat);
  const stageTooltip = isEndingStage
    ? `${formatDateTooltipByCalendar(endingCycleStartedAt, calendarFormat)} — ${formatDateTooltipByCalendar(nextCycleStartedAt, calendarFormat)}`
    : formatDateTooltipByCalendar(nextCycleStartedAt, calendarFormat);

  return (
    <div
      data-testid="reset-interlude-overlay"
      data-reset-phase={phase}
      data-interlude-stage={displayedStage}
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

      {/* Sequential calm interlude: first 本回终 (+ start time), then X周目 (+ current time) */}
      {phase === 'interlude' || phase === 'rebirth' ? (
        <div
          key={displayedStage}
          className={`relative z-10 flex flex-col items-center px-6 text-center ${
            stageExiting ? 'interlude-stage-exit' : ''
          }`}
        >
          <div
            aria-hidden="true"
            style={{ background: ruleGradient }}
            className="mb-6 h-px w-20"
          />
          <p
            style={{ color: textPrimary }}
            className="interlude-title-enter font-oracle pl-[0.32em] text-[clamp(1.9rem,4.5vw,2.75rem)] font-semibold tracking-[0.32em]"
          >
            {stageTitle}
          </p>
          <p
            data-tooltip={stageTooltip}
            style={{ color: textMuted }}
            className="interlude-sub-enter font-oracle mt-3.5 max-w-2xl cursor-default text-balance pl-[0.14em] text-xs leading-relaxed tracking-[0.14em] sm:text-sm"
          >
            {stageSubtitle}
          </p>
          <div
            aria-hidden="true"
            style={{ background: ruleGradient }}
            className="mt-6 h-px w-20"
          />
          {!isEndingStage && updateStatusText ? (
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
