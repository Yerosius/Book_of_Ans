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
    let lastPaint = 0;
    let busyUntil = 0;
    let penumbras: HTMLElement[] = [];
    let contacts: HTMLElement[] = [];
    let bookStageEl: HTMLElement | null = null;
    const reducedMq =
      typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const coarseMq =
      typeof window !== 'undefined' ? window.matchMedia('(pointer: coarse)') : null;

    const nowInit = performance.now();
    cycleRef.current = createCandleCycle(nowInit, Math.random, FULL_BURN_CYCLE_SEC, 0);

    const tick = (now: number) => {
      const isStaticHost =
        reducedMotion || Boolean(reducedMq?.matches) || Boolean(coarseMq?.matches);

      if (!isStaticHost) {
        rafId = window.requestAnimationFrame(tick);
      }

      const stage = stageRef.current;
      if (!bookStageEl || !bookStageEl.isConnected) {
        bookStageEl = stage?.querySelector<HTMLElement>('[data-testid="book-stage"]') ?? null;
      }

      // While the book itself is opening/turning/closing/burning, hold candle updates still so
      // the main animation gets every frame's compositor budget.
      const phaseAttr = bookStageEl?.dataset.phase;
      const resetAttr = bookStageEl?.dataset.resetAnim;
      const isBusy =
        phaseAttr === 'opening' ||
        phaseAttr === 'closing' ||
        phaseAttr === 'turning' ||
        resetAttr === 'burning' ||
        resetAttr === 'rebirth';
      if (isBusy) {
        // Hold through the trailing CSS settle transitions (spine gutter, page stack shadows)
        busyUntil = now + 650;
        return;
      }
      if (now < busyUntil || (typeof document !== 'undefined' && document.hidden)) {
        return;
      }

      // Candle sway is slow and atmospheric: 30fps updates look identical to 60fps while
      // halving full-screen layer compositing work on desktop.
      if (!isStaticHost && lastPaint !== 0 && now - lastPaint < 32) {
        return;
      }
      lastPaint = now;

      let cycle = cycleRef.current;
      if (!cycle) {
        cycle = createCandleCycle(now, Math.random, FULL_BURN_CYCLE_SEC, 0);
        cycleRef.current = cycle;
      } else if (!isStaticHost) {
        const nextCycle = advanceCandleCycle(cycle, now, Math.random, FULL_BURN_CYCLE_SEC);
        if (nextCycle !== cycle) {
          cycle = nextCycle;
          cycleRef.current = cycle;
        }
      }

      const elapsedSec = isStaticHost ? 0 : (now - cycle.startedAtMs) / 1000;
      const timeSec = now / 1000;
      const effectiveInitialRatio = isStaticHost
        ? Math.max(0.88, cycle.initialHeightRatio)
        : cycle.initialHeightRatio;

      const proj = computeCandleProjection({
        elapsedSec,
        burnDurationSec: cycle.burnDurationSec,
        timeSec,
        initialHeightRatio: effectiveInitialRatio,
        reducedMotion: isStaticHost,
      });

      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      const isPortraitViewport = vh > vw;

      // Off-screen light wash anchored beyond upper-left corner, swaying in air currents on desktop
      const wash = washRef.current;
      if (wash) {
        const baseX = -vw * (isPortraitViewport ? 0.01 : 0.04);
        const baseY = -vh * (isPortraitViewport ? 0.02 : 0.05);
        const pxX = baseX + proj.flame.draftOffsetX;
        const pxY = baseY + proj.flame.draftOffsetY;
        const reachScale = isPortraitViewport
          ? Number(Math.max(1.06, proj.lightReachScale * 1.08).toFixed(4))
          : proj.lightReachScale;
        const shiftX = isPortraitViewport ? '-8%' : '-34%';
        const shiftY = isPortraitViewport ? '-8%' : '-34%';
        wash.style.transform = isStaticHost
          ? `translate(${pxX.toFixed(1)}px, ${pxY.toFixed(1)}px) translate(${shiftX}, ${shiftY}) scale(${reachScale})`
          : `translate(${pxX.toFixed(1)}px, ${pxY.toFixed(1)}px) translate(${shiftX}, ${shiftY}) scale(${reachScale})`;
        wash.style.opacity = String(
          ((isPortraitViewport ? 1 : 0.92) * proj.flame.intensity * proj.envelopeAlpha).toFixed(3),
        );

        // Update non-visible DOM attributes periodically for state observability
        if (lastCssUpdate === 0 || now - lastCssUpdate >= 50 || isStaticHost) {
          wash.dataset.cycle = String(cycle.cycleIndex);
          wash.dataset.heightRatio = String(proj.heightRatio);
          wash.dataset.elevationDeg = String(proj.elevationDeg);
        }
      }

      // Diagonal grazing beam sweeping across the walnut desk from the unseen upper-left candle
      const beam = beamRef.current;
      if (beam) {
        const baseTilt = isPortraitViewport ? 36 : 34;
        const tiltDeg = baseTilt + proj.flame.swayDeg * 0.55 + (1 - proj.heightRatio) * 4.5;
        const scaleX = Number(((isPortraitViewport ? 1.04 : 0.92) + proj.lightReachScale * 0.16).toFixed(4));
        const scaleY = Number(((isPortraitViewport ? 1.02 : 0.88) + (proj.flame.intensity - 0.85) * 0.35).toFixed(4));
        beam.style.transform = isStaticHost
          ? `translate(${(proj.flame.draftOffsetX * 0.7).toFixed(1)}px, ${(proj.flame.draftOffsetY * 0.7).toFixed(1)}px) rotate(${tiltDeg.toFixed(2)}deg) scale(${scaleX}, ${scaleY})`
          : `translate(${(proj.flame.draftOffsetX * 0.7).toFixed(1)}px, ${(proj.flame.draftOffsetY * 0.7).toFixed(1)}px) rotate(${tiltDeg.toFixed(2)}deg) scale(${scaleX}, ${scaleY})`;
        beam.style.opacity = String(
          ((isPortraitViewport ? 0.95 : 0.74) * proj.flame.intensity * proj.envelopeAlpha).toFixed(3),
        );
      }

      // Move the cast-shadow layers directly via inline transform/opacity (~10fps) instead of
      // mutating inherited CSS custom properties: no style recalc cascades through book pages,
      // and the promoted shadow layers update on the compositor.
      if (stage && (lastCssUpdate === 0 || now - lastCssUpdate >= 100 || isStaticHost)) {
        lastCssUpdate = now;
        if (penumbras.length === 0 || !penumbras[0].isConnected) {
          penumbras = Array.from(stage.querySelectorAll<HTMLElement>('.book-table-penumbra'));
          contacts = Array.from(stage.querySelectorAll<HTMLElement>('.book-table-contact'));
        }
        const px = (proj.shadowDx * 1.25).toFixed(1);
        const py = (proj.shadowDy * 1.25).toFixed(1);
        const penumbraTransform = `translate(${px}px, ${py}px) scale(${proj.shadowScale})`;
        const contactTransform = `translate(${(proj.shadowDx * 0.28).toFixed(1)}px, ${(proj.shadowDy * 0.28).toFixed(1)}px)`;
        const alpha = String(proj.shadowAlpha);
        for (let i = 0; i < penumbras.length; i += 1) {
          const el = penumbras[i];
          if (!el.isConnected) continue;
          el.style.transform = penumbraTransform;
          el.style.opacity = alpha;
        }
        for (let i = 0; i < contacts.length; i += 1) {
          const el = contacts[i];
          if (!el.isConnected) continue;
          el.style.transform = contactTransform;
        }
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [stageRef, reducedMotion]);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1] overflow-clip">
      {/* Off-screen upper-left candlelight pool swaying with drafts */}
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
