import { useEffect, useRef, type RefObject } from 'react';
import {
  advanceCandleCycle,
  computeCandleProjection,
  createCandleCycle,
  FULL_BURN_CYCLE_SEC,
  type CandleCycleState,
} from '../utils/candlePhysics';

interface CandleLightingProps {
  /** Root container element receiving live CSS lighting & shadow projection variables */
  stageRef: RefObject<HTMLDivElement | null>;
  reducedMotion?: boolean;
}

/**
 * Simulates an unseen upper-left desk candle exclusively via projected background lighting
 * and cast-shadow optics: wind gusts sway the light sweep, burning wax lowers the light
 * elevation angle (stretching book cast shadows), and each depleted candle automatically
 * resets with a newly randomized starting height.
 */
export function CandleLighting({ stageRef, reducedMotion = false }: CandleLightingProps) {
  const cycleRef = useRef<CandleCycleState | null>(null);
  const washRef = useRef<HTMLDivElement>(null);
  const beamRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let rafId: number | null = null;
    let lastCssUpdate = 0;
    const reducedMq =
      typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

    const nowInit = performance.now();
    cycleRef.current = createCandleCycle(nowInit, Math.random, FULL_BURN_CYCLE_SEC, 0);

    const tick = (now: number) => {
      const effectiveReducedMotion = reducedMotion || Boolean(reducedMq?.matches);

      let cycle = cycleRef.current;
      if (!cycle) {
        cycle = createCandleCycle(now, Math.random, FULL_BURN_CYCLE_SEC, 0);
        cycleRef.current = cycle;
      } else if (!effectiveReducedMotion) {
        const nextCycle = advanceCandleCycle(cycle, now, Math.random, FULL_BURN_CYCLE_SEC);
        if (nextCycle !== cycle) {
          cycle = nextCycle;
          cycleRef.current = cycle;
        }
      }

      const elapsedSec = (now - cycle.startedAtMs) / 1000;
      const timeSec = now / 1000;

      const proj = computeCandleProjection({
        elapsedSec,
        burnDurationSec: cycle.burnDurationSec,
        timeSec,
        initialHeightRatio: cycle.initialHeightRatio,
        reducedMotion: effectiveReducedMotion,
      });

      // Off-screen light wash anchored beyond upper-left viewport corner, swaying in air currents
      const wash = washRef.current;
      if (wash) {
        const baseX = typeof window !== 'undefined' ? -window.innerWidth * 0.04 : -48;
        const baseY = typeof window !== 'undefined' ? -window.innerHeight * 0.05 : -42;
        const pxX = baseX + proj.flame.draftOffsetX;
        const pxY = baseY + proj.flame.draftOffsetY;
        wash.style.transform = `translate3d(${pxX.toFixed(1)}px, ${pxY.toFixed(1)}px, 0) translate(-34%, -34%) scale(${proj.lightReachScale})`;
        wash.style.opacity = String((0.92 * proj.flame.intensity * proj.envelopeAlpha).toFixed(3));

        // Update non-visible DOM attributes periodically for state observability
        if (lastCssUpdate === 0 || now - lastCssUpdate >= 50 || effectiveReducedMotion) {
          wash.dataset.cycle = String(cycle.cycleIndex);
          wash.dataset.heightRatio = String(proj.heightRatio);
          wash.dataset.elevationDeg = String(proj.elevationDeg);
        }
      }

      // Diagonal grazing beam sweeping across the walnut desk from the unseen upper-left candle
      const beam = beamRef.current;
      if (beam) {
        const tiltDeg = 34 + proj.flame.swayDeg * 0.55 + (1 - proj.heightRatio) * 4.5;
        const scaleX = Number((0.92 + proj.lightReachScale * 0.16).toFixed(4));
        const scaleY = Number((0.88 + (proj.flame.intensity - 0.85) * 0.35).toFixed(4));
        beam.style.transform = `translate3d(${(proj.flame.draftOffsetX * 0.7).toFixed(1)}px, ${(proj.flame.draftOffsetY * 0.7).toFixed(1)}px, 0) rotate(${tiltDeg.toFixed(2)}deg) scale(${scaleX}, ${scaleY})`;
        beam.style.opacity = String((0.74 * proj.flame.intensity * proj.envelopeAlpha).toFixed(3));
      }

      // Sync stage cast-shadow projection variables (~20fps keeps software compositors fast)
      const stage = stageRef.current;
      if (stage && (lastCssUpdate === 0 || now - lastCssUpdate >= 50 || effectiveReducedMotion)) {
        lastCssUpdate = now;
        const s = stage.style;
        s.setProperty('--candle-burn', String(proj.burnProgress));
        s.setProperty('--candle-height-ratio', String(proj.heightRatio));
        s.setProperty('--candle-shadow-dx', `${proj.shadowDx}px`);
        s.setProperty('--candle-shadow-dy', `${proj.shadowDy}px`);
        s.setProperty('--candle-shadow-scale', String(proj.shadowScale));
        s.setProperty('--candle-shadow-alpha', String(proj.shadowAlpha));
        s.setProperty('--candle-intensity', String(proj.flame.intensity));
      }

      if (!effectiveReducedMotion) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [stageRef, reducedMotion]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[1] overflow-hidden">
      {/* Off-screen upper-left candlelight pool swaying with drafts (GPU transform + opacity only) */}
      <div
        ref={washRef}
        data-testid="candle-light-field"
        className="desk-candle-wash absolute -top-[16%] -left-[16%] h-[118%] w-[118%]"
      />
      {/* Directional warm candlelight sweep grazing diagonally toward bottom-right */}
      <div
        ref={beamRef}
        className="desk-candle-beam absolute -top-[18%] -left-[16%] h-[92%] w-[118%] origin-top-left"
      />
    </div>
  );
}
