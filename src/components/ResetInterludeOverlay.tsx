import { useEffect, useRef, useState } from 'react';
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

interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
  phase: number;
}

interface SmokeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  maxRadius: number;
  age: number;
  life: number;
  alpha: number;
}

const SWEEP_DURATION_MS = 720;

function createSprite(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) paint(ctx);
  return canvas;
}

function buildFlameSprite(hot: boolean): HTMLCanvasElement {
  return createSprite(72, 128, (ctx) => {
    ctx.beginPath();
    ctx.moveTo(36, 6);
    ctx.bezierCurveTo(54, 42, 66, 76, 56, 102);
    ctx.quadraticCurveTo(36, 126, 16, 102);
    ctx.bezierCurveTo(6, 76, 18, 42, 36, 6);
    ctx.closePath();

    const grad = ctx.createRadialGradient(36, 92, 4, 36, 70, 62);
    if (hot) {
      grad.addColorStop(0, 'rgba(255,244,205,0.95)');
      grad.addColorStop(0.24, 'rgba(255,190,82,0.78)');
      grad.addColorStop(0.56, 'rgba(232,92,18,0.38)');
      grad.addColorStop(0.84, 'rgba(156,30,6,0.1)');
      grad.addColorStop(1, 'rgba(90,12,2,0)');
    } else {
      grad.addColorStop(0, 'rgba(255,212,126,0.88)');
      grad.addColorStop(0.3, 'rgba(255,126,30,0.64)');
      grad.addColorStop(0.65, 'rgba(196,52,12,0.26)');
      grad.addColorStop(1, 'rgba(98,16,4,0)');
    }
    ctx.fillStyle = grad;
    ctx.fill();
  });
}

function buildGlowSprite(): HTMLCanvasElement {
  return createSprite(96, 96, (ctx) => {
    const grad = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    grad.addColorStop(0, 'rgba(255,156,56,0.44)');
    grad.addColorStop(0.45, 'rgba(210,72,16,0.18)');
    grad.addColorStop(1, 'rgba(100,20,4,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 96, 96);
  });
}

function buildEmberSprite(): HTMLCanvasElement {
  return createSprite(36, 36, (ctx) => {
    const grad = ctx.createRadialGradient(18, 18, 0, 18, 18, 18);
    grad.addColorStop(0, 'rgba(255,248,214,1)');
    grad.addColorStop(0.28, 'rgba(255,176,68,0.9)');
    grad.addColorStop(0.62, 'rgba(248,88,18,0.34)');
    grad.addColorStop(1, 'rgba(255,54,8,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 36, 36);
  });
}

function buildSmokeSprite(): HTMLCanvasElement {
  return createSprite(96, 96, (ctx) => {
    const grad = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    grad.addColorStop(0, 'rgba(92,76,66,0.72)');
    grad.addColorStop(0.42, 'rgba(64,52,46,0.38)');
    grad.addColorStop(0.76, 'rgba(42,34,30,0.12)');
    grad.addColorStop(1, 'rgba(24,20,18,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 96, 96);
  });
}

/**
 * Full-viewport ritual overlay for factory reset:
 * 1. GPU WebGL burn consumes the live desk + book into a warm charred ash backdrop.
 * 2. During "本回终", low-burning flames, glowing embers, and smoke simmer continuously
 *    along the viewport perimeter while the center stays crisp and readable with the
 *    ending cycle's start–end time range.
 * 3. As "本回终" finishes, an upward luminous flame curtain sweeps across and burns away
 *    the entire ash + "本回终" layer, revealing the calm current theme backdrop for "X周目".
 * 4. Holds peacefully on "X周目" until storage clearing and update checks finish, then
 *    fades away as the brand-new 《答案之書》 rises onto the desk.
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
  const [ashVisible, setAshVisible] = useState(true);
  const [showStartingText, setShowStartingText] = useState(false);

  const ashLayerRef = useRef<HTMLDivElement>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement>(null);
  const sweepStartRef = useRef<number | null>(null);
  const prevStageRef = useRef<ResetInterludeStage>('ending');
  const stageRef = useRef<ResetInterludeStage>(interludeStage);
  const phaseRef = useRef<ResetSequencePhase>(phase);
  stageRef.current = interludeStage;
  phaseRef.current = phase;

  useEffect(() => {
    setFadingOut(phase === 'rebirth');
  }, [phase]);

  // Reset stage flags whenever a new reset sequence begins
  useEffect(() => {
    if (phase === 'idle') {
      setAshVisible(true);
      setShowStartingText(false);
      sweepStartRef.current = null;
      prevStageRef.current = 'ending';
      if (ashLayerRef.current) {
        ashLayerRef.current.style.clipPath = 'inset(0px 0px 0px 0px)';
      }
      return;
    }

    if (phase === 'burning') {
      setAshVisible(true);
      setShowStartingText(false);
      sweepStartRef.current = null;
      prevStageRef.current = 'ending';
      if (ashLayerRef.current) {
        ashLayerRef.current.style.clipPath = 'inset(0px 0px 0px 0px)';
      }
      return;
    }

    if (interludeStage === 'ending') {
      setAshVisible(true);
      setShowStartingText(false);
      sweepStartRef.current = null;
      prevStageRef.current = 'ending';
      if (ashLayerRef.current) {
        ashLayerRef.current.style.clipPath = 'inset(0px 0px 0px 0px)';
      }
      return;
    }

    if (interludeStage === 'starting' && prevStageRef.current !== 'starting') {
      prevStageRef.current = 'starting';
      if (reducedMotion) {
        setAshVisible(false);
        setShowStartingText(true);
      } else {
        sweepStartRef.current = performance.now();
        // Let the calm X周目 title begin emerging just as the flame curtain finishes clearing
        const timer = window.setTimeout(() => {
          setShowStartingText(true);
        }, Math.round(SWEEP_DURATION_MS * 0.58));
        return () => window.clearTimeout(timer);
      }
    }
  }, [interludeStage, phase, reducedMotion]);

  // Lightweight 60fps ambient perimeter burn + upward sweep curtain (zero React state churn per frame)
  useEffect(() => {
    if (phase === 'idle' || reducedMotion || !ashVisible) return;
    const canvas = fxCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const flameHot = buildFlameSprite(true);
    const flameWarm = buildFlameSprite(false);
    const glowSprite = buildGlowSprite();
    const emberSprite = buildEmberSprite();
    const smokeSprite = buildSmokeSprite();

    let w = Math.max(1, window.innerWidth);
    let h = Math.max(1, window.innerHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      w = Math.max(1, window.innerWidth);
      h = Math.max(1, window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const embers: EmberParticle[] = [];
    const smokes: SmokeParticle[] = [];
    let emberAccum = 0;
    let smokeAccum = 0;
    let simmerAlpha = phaseRef.current === 'interlude' ? 1 : 0;
    let lastNow = performance.now();
    let rafId: number | null = null;
    let stopped = false;

    const tick = (now: number) => {
      if (stopped) return;
      const dt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
      lastNow = now;
      const t = now * 0.001;

      ctx.clearRect(0, 0, w, h);

      const targetSimmer = phaseRef.current === 'interlude' ? 1 : 0;
      simmerAlpha += (targetSimmer - simmerAlpha) * Math.min(1, dt * 4.5);

      const sweepStart = sweepStartRef.current;
      const isSweeping = sweepStart !== null;
      const sweepT = isSweeping ? Math.min(1, (now - sweepStart) / SWEEP_DURATION_MS) : 0;
      // Smooth ease-in-out curve so the flame curtain accelerates up across 本回终
      const easedSweep =
        sweepT < 0.5 ? 2 * sweepT * sweepT : 1 - Math.pow(-2 * sweepT + 2, 2) / 2;

      // Clip the charred ash + 本回终 layer upward right behind the sweeping flame line
      const clipBottomPx = isSweeping ? Math.round(easedSweep * (h + 64)) : 0;
      if (ashLayerRef.current) {
        if (isSweeping) {
          ashLayerRef.current.style.clipPath = `inset(0px 0px ${Math.max(0, clipBottomPx)}px 0px)`;
        } else {
          ashLayerRef.current.style.clipPath = 'inset(0px 0px 0px 0px)';
        }
      }

      // Compute active flame line Y (bottom edge while simmering, rising across screen while sweeping)
      const activeBottomY = isSweeping ? h + 28 - easedSweep * (h + 92) : h;
      const showPerimeter = (!isSweeping || sweepT < 0.72) && simmerAlpha > 0.01;
      const perimeterAlpha = !showPerimeter
        ? 0
        : (isSweeping ? Math.max(0, 1 - sweepT / 0.72) : 1) * simmerAlpha;

      // Spawn rising perimeter smoke & embers while simmering (or along the sweeping curtain)
      if (phaseRef.current === 'interlude' && (!isSweeping || sweepT < 0.96)) {
        const spawnRateEmber = isSweeping ? 85 : 22 * simmerAlpha;
        emberAccum += dt * spawnRateEmber;
        while (emberAccum >= 1 && embers.length < 72) {
          emberAccum -= 1;
          const fromSide = !isSweeping && Math.random() < 0.28;
          const sx = fromSide
            ? Math.random() < 0.5
              ? Math.random() * 44
              : w - Math.random() * 44
            : Math.random() * w;
          const sy = fromSide ? h * (0.35 + Math.random() * 0.65) : Math.min(h + 8, Math.max(-10, activeBottomY));
          embers.push({
            x: sx,
            y: sy,
            vx: (Math.random() - 0.5) * 34,
            vy: -(48 + Math.random() * 88),
            size: 1.4 + Math.random() * 2.4,
            age: 0,
            life: 0.7 + Math.random() * 1.15,
            phase: Math.random() * Math.PI * 2,
          });
        }

        const spawnRateSmoke = isSweeping ? 30 : 8;
        smokeAccum += dt * spawnRateSmoke;
        while (smokeAccum >= 1 && smokes.length < 28) {
          smokeAccum -= 1;
          smokes.push({
            x: Math.random() * w,
            y: isSweeping ? activeBottomY + 12 : h + 10,
            vx: (Math.random() - 0.5) * 18,
            vy: -(24 + Math.random() * 34),
            radius: 26 + Math.random() * 24,
            maxRadius: 96 + Math.random() * 72,
            age: 0,
            life: 1.35 + Math.random() * 1.0,
            alpha: isSweeping ? 0.24 : 0.16,
          });
        }
      }

      // Draw soft smoke wisps
      ctx.save();
      for (let i = smokes.length - 1; i >= 0; i -= 1) {
        const p = smokes[i];
        p.age += dt;
        if (p.age >= p.life) {
          smokes[i] = smokes[smokes.length - 1];
          smokes.pop();
          continue;
        }
        const lt = p.age / p.life;
        p.x += (p.vx + Math.sin(t * 0.8 + i) * 10) * dt;
        p.y += p.vy * dt;
        p.radius += (p.maxRadius - p.radius) * Math.min(1, dt * 2.2);
        const env = lt < 0.2 ? lt / 0.2 : Math.pow(Math.max(0, 1 - (lt - 0.2) / 0.8), 1.4);
        ctx.globalAlpha = p.alpha * env;
        ctx.drawImage(smokeSprite, p.x - p.radius, p.y - p.radius, p.radius * 2, p.radius * 2);
      }
      ctx.restore();

      // Draw low-burning bottom/corner edge glow & gentle flame tongues
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      if (showPerimeter && perimeterAlpha > 0.01) {
        const edgeCount = Math.max(10, Math.min(26, Math.round(w / 56)));
        for (let i = 0; i < edgeCount; i += 1) {
          const frac = (i + 0.5) / edgeCount;
          const x = frac * w;
          // Higher licking tongues near the two bottom corners so center stays uncluttered
          const cornerWeight = 0.55 + Math.pow(Math.abs(frac - 0.5) * 2, 1.4) * 0.9;
          const flick1 = Math.sin(t * 9.5 + i * 2.13);
          const flick2 = Math.cos(t * 14.2 - i * 1.47);
          const intensity = (0.45 + 0.22 * flick1 + 0.14 * flick2) * perimeterAlpha;
          const fh = (38 + (i % 4) * 16 + flick1 * 12) * cornerWeight;
          const fw = 30 + (i % 3) * 12;
          const tilt = Math.sin(t * 5.2 + i * 1.7) * 0.16;

          const glowR = 54 * cornerWeight;
          ctx.globalAlpha = Math.min(0.38, intensity * 0.34);
          ctx.drawImage(glowSprite, x - glowR, h - glowR * 0.82, glowR * 2, glowR * 1.6);

          ctx.save();
          ctx.translate(x, h + 14);
          ctx.rotate(tilt);
          ctx.globalAlpha = Math.min(0.82, intensity * 0.72);
          ctx.drawImage(flick2 > 0.1 ? flameHot : flameWarm, -fw * 0.5, -fh, fw, fh);
          ctx.restore();
        }

        // Subtle warm licks climbing both lower side edges
        const sideCount = Math.max(4, Math.min(8, Math.round(h / 110)));
        for (let s = 0; s < sideCount; s += 1) {
          const sy = h - ((s + 0.4) / sideCount) * h * 0.56;
          const edgeScale = 1 - (s / sideCount) * 0.65;
          const flick = Math.sin(t * 10.6 + s * 2.7);
          const intensity = (0.34 + 0.18 * flick) * edgeScale * perimeterAlpha;
          const glowR = 40 * edgeScale;
          ctx.globalAlpha = Math.min(0.28, intensity * 0.34);
          ctx.drawImage(glowSprite, -glowR * 0.6, sy - glowR, glowR * 2, glowR * 2);
          ctx.drawImage(glowSprite, w - glowR * 1.4, sy - glowR, glowR * 2, glowR * 2);
        }
      }

      // Sweeping flame curtain consuming 本回终 upward into the clean theme backdrop
      if (isSweeping && sweepT < 1) {
        const curtainEnv =
          sweepT < 0.12 ? sweepT / 0.12 : sweepT > 0.82 ? Math.max(0, (1 - sweepT) / 0.18) : 1;
        const curtainCount = Math.max(14, Math.min(34, Math.round(w / 40)));
        const bandY = h - clipBottomPx;
        for (let i = 0; i < curtainCount; i += 1) {
          const frac = (i + 0.5) / curtainCount;
          const wave =
            Math.sin(frac * Math.PI * 5 + t * 8.4) * 14 +
            Math.cos(frac * Math.PI * 9 - t * 6.2) * 8;
          const px = frac * w;
          const py = bandY + wave;
          const flick = Math.sin(t * 15.2 + i * 1.9);
          const fh = (58 + (i % 5) * 16 + flick * 14) * (0.72 + 0.28 * curtainEnv);
          const fw = 38 + (i % 3) * 14;
          const tilt = Math.sin(t * 7.8 + i * 1.3) * 0.22;

          ctx.globalAlpha = Math.min(0.55, 0.42 * curtainEnv);
          ctx.drawImage(glowSprite, px - 58, py - 48, 116, 96);

          ctx.save();
          ctx.translate(px, py + 24);
          ctx.rotate(tilt);
          ctx.globalAlpha = Math.min(0.95, (0.72 + 0.2 * flick) * curtainEnv);
          ctx.drawImage(flick > 0 ? flameHot : flameWarm, -fw * 0.5, -fh, fw, fh);
          ctx.restore();
        }
      }

      // Draw drifting golden embers
      for (let i = embers.length - 1; i >= 0; i -= 1) {
        const p = embers[i];
        p.age += dt;
        if (p.age >= p.life) {
          embers[i] = embers[embers.length - 1];
          embers.pop();
          continue;
        }
        const lt = p.age / p.life;
        p.x += (p.vx + Math.sin(t * 6.5 + p.phase) * 28) * dt;
        p.y += p.vy * dt;
        const heat = Math.max(0, 1 - Math.pow(lt, 1.3));
        const r = p.size * (0.5 + 0.5 * heat) * 3.1;
        ctx.globalAlpha = Math.min(1, 0.92 * heat);
        ctx.drawImage(emberSprite, p.x - r, p.y - r, r * 2, r * 2);
      }

      ctx.restore();

      if (isSweeping && sweepT >= 1 && embers.length === 0 && smokes.length === 0) {
        stopped = true;
        setAshVisible(false);
        return;
      }

      if (isSweeping && sweepT >= 1 && ashLayerRef.current) {
        ashLayerRef.current.style.clipPath = `inset(0px 0px ${h + 64}px 0px)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      stopped = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [ashVisible, phase, reducedMotion]);

  if (phase === 'idle') return null;

  const isLightBackdrop = !isDarkTheme;
  const startingTextPrimary = isLightBackdrop ? '#2c2218' : '#efe7d6';
  const startingTextMuted = isLightBackdrop
    ? 'rgba(92, 74, 52, 0.8)'
    : 'rgba(215, 185, 130, 0.78)';
  const startingRuleGradient = isLightBackdrop
    ? 'linear-gradient(to right, transparent, rgba(141, 104, 51, 0.55), transparent)'
    : 'linear-gradient(to right, transparent, rgba(215, 185, 130, 0.55), transparent)';

  const endingTitle = '本回终';
  const endingSubtitle = `${formatDateByCalendar(endingCycleStartedAt, calendarFormat)} — ${formatDateByCalendar(nextCycleStartedAt, calendarFormat)}`;
  const endingTooltip = `${formatDateTooltipByCalendar(endingCycleStartedAt, calendarFormat)} — ${formatDateTooltipByCalendar(nextCycleStartedAt, calendarFormat)}`;

  const startingTitle = formatCycleLabel(cycleNumber);
  const startingSubtitle = formatDateByCalendar(nextCycleStartedAt, calendarFormat);
  const startingTooltip = formatDateTooltipByCalendar(nextCycleStartedAt, calendarFormat);

  return (
    <div
      data-testid="reset-interlude-overlay"
      data-reset-phase={phase}
      data-interlude-stage={interludeStage}
      aria-live="polite"
      style={{ backgroundColor: backdropColor }}
      className={`fixed inset-0 z-[90] flex items-center justify-center transition-opacity duration-900 ease-out ${
        fadingOut ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* Layer 1 (base): calm clean current theme backdrop + X周目 once flame curtain sweeps up */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: isLightBackdrop
            ? 'radial-gradient(circle at 50% 48%, rgba(255,250,240,0.45) 0%, transparent 65%)'
            : 'radial-gradient(circle at 50% 48%, rgba(194,155,95,0.08) 0%, transparent 62%)',
        }}
      />

      {(phase === 'interlude' || phase === 'rebirth') && showStartingText ? (
        <div className="relative z-[2] flex flex-col items-center px-6 text-center">
          <div
            aria-hidden="true"
            style={{ background: startingRuleGradient }}
            className="mb-6 h-px w-20"
          />
          <p
            style={{ color: startingTextPrimary }}
            className="interlude-title-enter font-oracle pl-[0.32em] text-[clamp(1.9rem,4.5vw,2.75rem)] font-semibold tracking-[0.32em]"
          >
            {startingTitle}
          </p>
          <p
            data-tooltip={startingTooltip}
            style={{ color: startingTextMuted }}
            className="interlude-sub-enter font-oracle mt-3.5 max-w-2xl cursor-default text-balance pl-[0.14em] text-xs leading-relaxed tracking-[0.14em] sm:text-sm"
          >
            {startingSubtitle}
          </p>
          <div
            aria-hidden="true"
            style={{ background: startingRuleGradient }}
            className="mt-6 h-px w-20"
          />
          {updateStatusText ? (
            <p
              style={{ color: startingTextMuted }}
              className="mt-5 text-[11px] tracking-[0.14em] opacity-80"
            >
              {updateStatusText}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Layer 2 (smoldering ash + 本回终): clipped upward by the flame curtain to reveal Layer 1 */}
      {ashVisible ? (
        <div
          ref={ashLayerRef}
          aria-hidden={interludeStage === 'starting'}
          style={{
            background:
              'radial-gradient(ellipse at 50% 46%, #1f1712 0%, #140f0c 58%, #0c0907 100%)',
            clipPath: 'inset(0px 0px 0px 0px)',
          }}
          className="absolute inset-0 z-[5] flex items-center justify-center"
        >
          {/* Subtle warm ember vignette kissing the bottom & edges */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse at 50% 106%, rgba(208, 92, 26, 0.24) 0%, rgba(124, 42, 14, 0.1) 34%, transparent 66%)',
            }}
          />

          {/* Full-viewport live desk + book burning layer */}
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

          {/* 本回终 + start–end time emerging clearly over the smoldering ash */}
          {phase === 'interlude' ? (
            <div className="relative z-10 flex flex-col items-center px-6 text-center">
              <div
                aria-hidden="true"
                style={{
                  background:
                    'linear-gradient(to right, transparent, rgba(226, 174, 108, 0.56), transparent)',
                }}
                className="mb-6 h-px w-20"
              />
              <p
                style={{ color: '#f4ead8' }}
                className="interlude-title-enter font-oracle pl-[0.32em] text-[clamp(1.9rem,4.5vw,2.75rem)] font-semibold tracking-[0.32em] drop-shadow-[0_2px_18px_rgba(0,0,0,0.6)]"
              >
                {endingTitle}
              </p>
              <p
                data-tooltip={endingTooltip}
                style={{ color: 'rgba(229, 198, 146, 0.86)' }}
                className="interlude-sub-enter font-oracle mt-3.5 max-w-2xl cursor-default text-balance pl-[0.14em] text-xs leading-relaxed tracking-[0.14em] drop-shadow-[0_1px_10px_rgba(0,0,0,0.65)] sm:text-sm"
              >
                {endingSubtitle}
              </p>
              <div
                aria-hidden="true"
                style={{
                  background:
                    'linear-gradient(to right, transparent, rgba(226, 174, 108, 0.56), transparent)',
                }}
                className="mt-6 h-px w-20"
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Layer 3 (topmost FX): continuous low perimeter flames, embers, smoke & sweeping curtain */}
      {!reducedMotion && ashVisible ? (
        <canvas
          ref={fxCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[10] h-full w-full"
        />
      ) : null}
    </div>
  );
}
