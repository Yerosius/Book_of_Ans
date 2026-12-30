import { useEffect, useRef } from 'react';
import type { CapturedPageSnapshot } from '../utils/capturePageCanvas';
import {
  createPaperBurnField,
  mapIgnitionProgress,
  mulberry32,
  stepBurnAtmosphere,
  type BurnAtmosphereParticle,
} from '../utils/paperBurnPhysics';

interface BurningPageOverlayProps {
  /** Synchronous pixel-accurate snapshot of the page being burned */
  snapshot: CapturedPageSnapshot;
  /** Optional rounded corner class matching the underlying book page */
  roundedClassName: string;
  /** Random seed so every burn carves a distinct physical trajectory */
  seed: number;
  /** Normalized ignition origin X (defaults to bottom-right: 0.96) */
  originX?: number;
  /** Normalized ignition origin Y (defaults to bottom-right: 0.96) */
  originY?: number;
  /** Total active combustion duration in milliseconds */
  durationMs?: number;
  /** Optional stagger delay before corner ignition starts */
  delayMs?: number;
  /** Fired once flames, smoke, and embers have completely dissipated */
  onComplete: () => void;
}

const MAX_SMOKE = 135;
const MAX_EMBERS = 68;
const MAX_ASH = 36;

export function BurningPageOverlay({
  snapshot,
  roundedClassName,
  seed,
  originX = 0.96,
  originY = 0.96,
  durationMs = 2150,
  delayMs = 0,
  onComplete,
}: BurningPageOverlayProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const paperCanvasRef = useRef<HTMLCanvasElement>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const root = rootRef.current;
    const paperCanvas = paperCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!root || !paperCanvas || !fxCanvas) return;

    const pCtx = paperCanvas.getContext('2d', { willReadFrequently: false });
    const fCtx = fxCanvas.getContext('2d');
    if (!pCtx || !fCtx) {
      onCompleteRef.current();
      return;
    }

    const simW = snapshot.width;
    const simH = snapshot.height;
    paperCanvas.width = simW;
    paperCanvas.height = simH;

    // Grab immutable RGBA bytes of the untouched page snapshot
    const srcCtx = snapshot.canvas.getContext('2d');
    if (!srcCtx) {
      onCompleteRef.current();
      return;
    }
    const srcBytes = srcCtx.getImageData(0, 0, simW, simH).data;
    const outImage = pCtx.createImageData(simW, simH);
    const outBytes = outImage.data;

    // Precompute physically modeled 2D Eikonal/Dijkstra ignition-time field
    const field = createPaperBurnField(simW, simH, seed, originX, originY);
    const { burnTime, fuelNoise, fiberNoise, gradX, gradY } = field;
    const rng = mulberry32(Math.floor(Math.abs(seed) * 16381) + 7);
    const isDark = snapshot.isDark;

    // Precompute cell coordinates for fast front sampling (stride 2)
    const activeFront: number[] = [];
    const scorchFront: number[] = [];
    const particles: BurnAtmosphereParticle[] = [];

    const total = simW * simH;
    const startTime = performance.now() + delayMs;
    const tailMs = 1150; // Allow smoke plumes, embers & ash flakes to drift clear naturally
    let lastFrame = performance.now();
    let rafId: number | null = null;
    let finished = false;
    let cssW = 1;
    let cssH = 1;
    let dpr = 1;
    let smokeAccum = 0;
    let emberAccum = 0;
    let ashAccum = 0;

    const syncFxSize = () => {
      const rect = root.getBoundingClientRect();
      cssW = Math.max(1, rect.width);
      cssH = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const tw = Math.round(cssW * dpr);
      const th = Math.round(cssH * dpr);
      if (fxCanvas.width !== tw || fxCanvas.height !== th) {
        fxCanvas.width = tw;
        fxCanvas.height = th;
      }
      fCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    syncFxSize();

    // Immediately show untouched snapshot while waiting for stagger delay
    pCtx.drawImage(snapshot.canvas, 0, 0);

    const drawSmokePuff = (
      x: number,
      y: number,
      radius: number,
      alpha: number,
      shade: number,
    ) => {
      if (alpha <= 0.004 || radius <= 1) return;
      // Warm gray smoke reads distinctly against both parchment light mode and midnight dark mode
      const baseR = isDark
        ? Math.round(150 + shade * 46)
        : Math.round(78 + shade * 52);
      const baseG = isDark
        ? Math.round(142 + shade * 44)
        : Math.round(72 + shade * 48);
      const baseB = isDark
        ? Math.round(138 + shade * 42)
        : Math.round(68 + shade * 44);

      const grad = fCtx.createRadialGradient(x, y, 0, x, y, radius);
      grad.addColorStop(0, `rgba(${baseR},${baseG},${baseB},${alpha.toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(${baseR},${baseG},${baseB},${(alpha * 0.48).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${baseR},${baseG},${baseB},0)`);
      fCtx.fillStyle = grad;
      fCtx.beginPath();
      fCtx.arc(x, y, radius, 0, Math.PI * 2);
      fCtx.fill();
    };

    const drawFlameWisp = (
      x: number,
      y: number,
      h: number,
      w: number,
      leanX: number,
      intensity: number,
      heatShift: number,
    ) => {
      if (intensity <= 0.03 || h < 3) return;
      // Soft additive volumetric plume anchored directly to real combustion front
      const grad = fCtx.createRadialGradient(
        x + leanX * 0.28,
        y - h * 0.34,
        w * 0.08,
        x + leanX * 0.55,
        y - h * 0.58,
        Math.max(h * 0.88, w * 1.1),
      );
      const r1 = 255;
      const g1 = Math.round(198 + heatShift * 42);
      const b1 = Math.round(108 + heatShift * 54);
      grad.addColorStop(0, `rgba(${r1},${g1},${b1},${(0.46 * intensity).toFixed(3)})`);
      grad.addColorStop(0.35, `rgba(255,112,24,${(0.34 * intensity).toFixed(3)})`);
      grad.addColorStop(0.72, `rgba(196,46,8,${(0.14 * intensity).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(140,20,4,0)');

      fCtx.fillStyle = grad;
      fCtx.beginPath();
      fCtx.ellipse(
        x + leanX * 0.35,
        y - h * 0.42,
        w * 0.88,
        h * 0.72,
        Math.atan2(leanX, Math.max(12, h)) * 0.72,
        0,
        Math.PI * 2,
      );
      fCtx.fill();

      // Subtle hot blue-amber oxygen boundary right at the paper edge
      if (heatShift > 0.35) {
        const blueGrad = fCtx.createRadialGradient(x, y, 0, x, y, w * 0.62);
        blueGrad.addColorStop(0, `rgba(130,175,255,${(0.16 * intensity * heatShift).toFixed(3)})`);
        blueGrad.addColorStop(1, 'rgba(80,120,255,0)');
        fCtx.fillStyle = blueGrad;
        fCtx.beginPath();
        fCtx.arc(x, y, w * 0.62, 0, Math.PI * 2);
        fCtx.fill();
      }
    };

    const tick = (now: number) => {
      if (finished) return;
      const dt = Math.min(Math.max((now - lastFrame) / 1000, 0.001), 0.05);
      lastFrame = now;

      syncFxSize();
      fCtx.clearRect(0, 0, cssW, cssH);

      const elapsed = now - startTime;
      if (elapsed < 0) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const normT = Math.min(1, elapsed / durationMs);
      const timeSec = elapsed / 1000;
      // Push progress slightly past 1.0 so the final pyrolysis/char band completely burns away
      const frontT = mapIgnitionProgress(normT) * 1.24 - 0.02;

      activeFront.length = 0;
      scorchFront.length = 0;

      // Global flame intensity fades in gently at corner ignition and out as last embers vanish
      const flameEnv =
        normT < 0.08
          ? normT / 0.08
          : normT > 0.86
            ? Math.max(0, (1 - normT) / 0.14)
            : 1;

      // ─── 1. REAL PER-PIXEL THERMAL COMBUSTION & CARBONIZATION ───
      if (normT >= 1) {
        pCtx.clearRect(0, 0, simW, simH);
      } else {
        // Animated flicker wave sweeping across the paper
        const flickerBase = 0.86 + 0.14 * Math.sin(timeSec * 13.7 + seed);

        for (let i = 0; i < total; i += 1) {
          const p4 = i << 2;
          const bt = burnTime[i];
          const fuel = fuelNoise[i];
          const fiber = fiberNoise[i];

          // Irregular local edge thickness driven by paper fiber & fuel variation
          const edgeJitter = (fiber - 0.5) * 0.032 + (fuel - 0.5) * 0.044;
          const d = frontT - bt + edgeJitter;

          // Far ahead of combustion: untouched page pixel + faint warm firelight bounce
          if (d < -0.22) {
            outBytes[p4] = srcBytes[p4];
            outBytes[p4 + 1] = srcBytes[p4 + 1];
            outBytes[p4 + 2] = srcBytes[p4 + 2];
            outBytes[p4 + 3] = 255;
            continue;
          }

          // Far behind combustion: completely consumed, show live page underneath
          if (d > 0.095) {
            outBytes[p4 + 3] = 0;
            continue;
          }

          // Overhanging curled-paper drop shadow cast onto revealed page beneath
          if (d > 0.012) {
            const shadowT = (d - 0.012) / 0.083;
            const sAlpha = (1 - shadowT) * (1 - shadowT) * (isDark ? 0.52 : 0.34);
            // Slightly warmer shadow near the glowing ember rim
            const warm = Math.max(0, 1 - shadowT * 2.8) * 0.25 * flameEnv;
            outBytes[p4] = Math.round(28 + warm * 140);
            outBytes[p4 + 1] = Math.round(14 + warm * 38);
            outBytes[p4 + 2] = Math.round(10);
            outBytes[p4 + 3] = Math.round(sAlpha * 255);
            continue;
          }

          const sr = srcBytes[p4];
          const sg = srcBytes[p4 + 1];
          const sb = srcBytes[p4 + 2];

          // Incandescent active combustion rim (white-gold -> molten orange -> cherry ember)
          if (d >= -0.018) {
            // Collect real combustion edge coordinates for volumetric flames & embers
            if ((i & 3) === 0) activeFront.push(i);

            const rimU = (d + 0.018) / 0.03; // 0 = char boundary, 1 = outer burning ash edge
            const crackle =
              0.55 +
              0.45 *
                Math.sin(
                  timeSec * 22 +
                    (i % simW) * 0.37 +
                    Math.floor(i / simW) * 0.29 +
                    fiber * 9,
                );
            const temp = Math.min(1, (0.35 + 0.65 * Math.sin(rimU * Math.PI)) * crackle * flickerBase * (0.45 + 0.55 * flameEnv));

            let er: number;
            let eg: number;
            let eb: number;
            if (temp > 0.72) {
              const t = (temp - 0.72) / 0.28;
              er = 255;
              eg = Math.round(168 + 80 * t);
              eb = Math.round(52 + 165 * t);
            } else if (temp > 0.36) {
              const t = (temp - 0.36) / 0.36;
              er = Math.round(215 + 40 * t);
              eg = Math.round(48 + 120 * t);
              eb = Math.round(6 + 46 * t);
            } else {
              const t = temp / 0.36;
              er = Math.round(24 + 191 * t);
              eg = Math.round(12 + 36 * t);
              eb = Math.round(8 - 2 * t);
            }

            // Slight feathery flaking fade on the very outermost 20% of the ash rim
            const edgeAlpha = rimU > 0.76 ? Math.max(0, 1 - (rimU - 0.76) / 0.24) * (0.45 + 0.55 * fiber) : 1;
            outBytes[p4] = er;
            outBytes[p4 + 1] = eg;
            outBytes[p4 + 2] = eb;
            outBytes[p4 + 3] = Math.round(Math.min(1, edgeAlpha) * 255);
            continue;
          }

          // Porous matte carbonized charcoal crust with glowing micro-fissures
          if (d >= -0.072) {
            if ((i & 7) === 0 && d > -0.048) scorchFront.push(i);

            const charU = (d + 0.072) / 0.054; // 0 = toasted brown edge, 1 = hot ember edge
            const pore = 0.65 + 0.35 * fiber;

            // Velvety dark charcoal (slight warm rim reflection near fire)
            const coalBase = Math.round((16 + (1 - charU) * 32) * pore);
            const crackSignal = Math.abs(Math.sin(fiber * 26 + fuel * 14));
            const isFissure = charU > 0.42 && crackSignal > 0.965;
            const rimGlow = Math.pow(charU, 2.2) * (0.4 + 0.6 * flickerBase) * flameEnv;

            if (isFissure) {
              outBytes[p4] = 255;
              outBytes[p4 + 1] = Math.round(86 + 90 * charU);
              outBytes[p4 + 2] = 18;
            } else {
              outBytes[p4] = Math.min(255, Math.round(coalBase + rimGlow * 145 + (1 - charU) * 24));
              outBytes[p4 + 1] = Math.min(255, Math.round(coalBase * 0.84 + rimGlow * 42 + (1 - charU) * 8));
              outBytes[p4 + 2] = Math.min(255, Math.round(coalBase * 0.72 + rimGlow * 10));
            }
            outBytes[p4 + 3] = 255;
            continue;
          }

          // Wide pyrolysis / dehydration scorch zone (cream/dark -> ochre -> sepia -> roasted umber)
          if ((i & 15) === 0 && d > -0.14) scorchFront.push(i);
          const pyU = (d + 0.22) / 0.148; // 0 = intact edge, 1 = char boundary
          const mottle = Math.min(1, Math.max(0, pyU * (0.72 + 0.56 * fuel) + (fiber - 0.5) * 0.16));
          const heatWash = Math.pow(pyU, 1.8) * 0.35 * flameEnv * flickerBase;

          if (isDark) {
            // On dark archival slate paper, pyrolysis warms toward glowing amber-brown then darkens to soot
            const burnDark = 1 - Math.pow(mottle, 1.4) * 0.78;
            const amber = Math.sin(Math.min(1, mottle * 1.15) * Math.PI);
            outBytes[p4] = Math.min(255, Math.round(sr * burnDark + amber * 116 + heatWash * 110));
            outBytes[p4 + 1] = Math.min(255, Math.round(sg * burnDark + amber * 48 + heatWash * 36));
            outBytes[p4 + 2] = Math.min(255, Math.round(sb * burnDark + amber * 8));
          } else {
            // On light parchment paper, real Maillard/cellulose browning:
            // golden tan -> amber sepia -> dark roasted umber -> soot
            const rTarget = 165 * (1 - mottle) + 42 * mottle;
            const gTarget = 104 * (1 - mottle) + 24 * mottle;
            const bTarget = 38 * (1 - mottle) + 12 * mottle;
            const blend = Math.pow(mottle, 1.12);
            outBytes[p4] = Math.min(255, Math.round(sr * (1 - blend) + rTarget * blend + heatWash * 78));
            outBytes[p4 + 1] = Math.min(255, Math.round(sg * (1 - blend) + gTarget * blend + heatWash * 28));
            outBytes[p4 + 2] = Math.min(255, Math.round(sb * (1 - blend) + bTarget * blend));
          }
          outBytes[p4 + 3] = 255;
        }

        pCtx.putImageData(outImage, 0, 0);
      }

      // ─── 2. SPAWN VOLUMETRIC SMOKE, EMBERS & ASH FROM REAL FRONT CELLS ───
      const sx = cssW / simW;
      const sy = cssH / simH;

      if (normT < 0.98) {
        // Smoke pours strongest from the pyrolyzing / smoldering rim
        const smokeSource = scorchFront.length > 0 ? scorchFront : activeFront;
        smokeAccum += dt * (smokeSource.length > 0 ? 58 : 0) * Math.max(0.25, flameEnv);
        while (smokeAccum >= 1 && particles.length < MAX_SMOKE + MAX_EMBERS + MAX_ASH) {
          smokeAccum -= 1;
          const idx = smokeSource[Math.floor(rng() * smokeSource.length)];
          const px = (idx % simW) * sx;
          const py = Math.floor(idx / simW) * sy;
          particles.push({
            kind: 'smoke',
            x: px + (rng() - 0.5) * 10,
            y: py + (rng() - 0.5) * 8,
            vx: (rng() - 0.5) * 20 - 6,
            vy: -(18 + rng() * 28),
            radius: 7 + rng() * 8,
            maxRadius: 34 + rng() * 44,
            age: 0,
            life: 0.9 + rng() * 0.85,
            alpha: (isDark ? 0.14 : 0.19) * (0.65 + rng() * 0.55),
            shade: rng(),
            rot: rng() * Math.PI * 2,
            vrot: (rng() - 0.5) * 1.4,
            seed: rng() * 100,
          });
        }

        // Fast glowing embers snapped upward from the incandescent front
        if (activeFront.length > 0) {
          emberAccum += dt * 42 * flameEnv;
          while (emberAccum >= 1 && particles.length < MAX_SMOKE + MAX_EMBERS + MAX_ASH) {
            emberAccum -= 1;
            const idx = activeFront[Math.floor(rng() * activeFront.length)];
            const px = (idx % simW) * sx;
            const py = Math.floor(idx / simW) * sy;
            particles.push({
              kind: 'ember',
              x: px + (rng() - 0.5) * 8,
              y: py + (rng() - 0.5) * 6,
              vx: (rng() - 0.5) * 44 - gradX[idx] * 18,
              vy: -(48 + rng() * 88) - Math.max(0, -gradY[idx]) * 18,
              size: 0.9 + rng() * 1.9,
              age: 0,
              life: 0.35 + rng() * 0.65,
              heat: 1,
              popPhase: rng() * Math.PI * 2,
            });
          }

          // Occasional tumbling curled black ash chips flaking off behind the rim
          ashAccum += dt * 16 * flameEnv;
          while (ashAccum >= 1 && particles.length < MAX_SMOKE + MAX_EMBERS + MAX_ASH) {
            ashAccum -= 1;
            const idx = activeFront[Math.floor(rng() * activeFront.length)];
            const px = (idx % simW) * sx;
            const py = Math.floor(idx / simW) * sy;
            particles.push({
              kind: 'ash',
              x: px + (rng() - 0.5) * 10,
              y: py + (rng() - 0.5) * 8,
              vx: (rng() - 0.5) * 28,
              vy: -(22 + rng() * 38),
              w: 3.5 + rng() * 5.5,
              h: 2.0 + rng() * 3.5,
              rot: rng() * Math.PI * 2,
              vrot: (rng() - 0.5) * 5.2,
              tilt: rng() * Math.PI,
              vtilt: (rng() - 0.5) * 7.5,
              age: 0,
              life: 0.68 + rng() * 0.72,
              alpha: 0.52 + rng() * 0.32,
              seed: rng() * 50,
            });
          }
        }
      }

      // ─── 3. STEP ATMOSPHERE THROUGH CURL-NOISE BUOYANCY FIELD ───
      stepBurnAtmosphere(particles, dt, timeSec, seed);

      // ─── 4. DRAW SMOKE LAYER (soft ambient plume behind bright flames) ───
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (p.kind !== 'smoke') continue;
        const lifeT = p.age / p.life;
        // Soft fade-in then long billowing fade-out
        const env = lifeT < 0.16 ? lifeT / 0.16 : Math.pow(Math.max(0, 1 - (lifeT - 0.16) / 0.84), 1.45);
        drawSmokePuff(p.x, p.y, p.radius, p.alpha * env, p.shade);
      }

      // ─── 5. DRAW TRANSLUCENT ADDITIVE FLAME WISPS ON REAL FRONT ───
      if (activeFront.length > 0 && flameEnv > 0.04) {
        fCtx.save();
        fCtx.globalCompositeOperation = 'lighter';

        const maxWisps = Math.min(34, Math.max(10, Math.round(activeFront.length * 0.24)));
        const step = Math.max(1, Math.floor(activeFront.length / maxWisps));
        for (let k = 0; k < activeFront.length; k += step) {
          const idx = activeFront[k];
          const px = (idx % simW) * sx;
          const py = Math.floor(idx / simW) * sy;
          const f1 = Math.sin(timeSec * 16.5 + k * 2.1 + seed * 3);
          const f2 = Math.cos(timeSec * 25.3 - idx * 0.13);
          const intensity = (0.58 + 0.28 * f1 + 0.18 * f2) * flameEnv;
          const wispH = (22 + ((k * 13) % 24) + f1 * 9) * (0.65 + 0.35 * flameEnv);
          const wispW = 9 + ((k * 7) % 9);
          // Slight natural updraft tilt to the left with organic sway
          const leanX = -6 + Math.sin(timeSec * 9.2 + k * 1.4 + seed) * 10;
          const heatShift = Math.max(0, Math.min(1, 0.5 + 0.5 * f2));

          drawFlameWisp(px, py, wispH, wispW, leanX, intensity, heatShift);
        }

        fCtx.restore();
      }

      // ─── 6. DRAW TUMBLING CHARRED ASH FLAKES ───
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (p.kind !== 'ash') continue;
        const lifeT = p.age / p.life;
        const fade = Math.pow(Math.max(0, 1 - lifeT), 1.3);
        const squashY = Math.max(0.18, Math.abs(Math.cos(p.tilt)));

        fCtx.save();
        fCtx.translate(p.x, p.y);
        fCtx.rotate(p.rot);
        fCtx.scale(1, squashY);
        fCtx.fillStyle = `rgba(26, 20, 17, ${(p.alpha * fade).toFixed(3)})`;
        fCtx.beginPath();
        fCtx.moveTo(-p.w * 0.5, -p.h * 0.4);
        fCtx.lineTo(p.w * 0.45, -p.h * 0.52);
        fCtx.lineTo(p.w * 0.56, p.h * 0.32);
        fCtx.lineTo(-p.w * 0.38, p.h * 0.48);
        fCtx.closePath();
        fCtx.fill();
        fCtx.restore();
      }

      // ─── 7. DRAW CRISP GLOWING EMBERS ───
      fCtx.save();
      fCtx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (p.kind !== 'ember') continue;
        const h = p.heat;
        const r = 255;
        const g = Math.round(64 + h * 172);
        const b = Math.round(12 + Math.pow(h, 2.1) * 145);
        const rad = p.size * (0.45 + 0.55 * h);

        fCtx.fillStyle = `rgba(${r},${g},${b},${(0.92 * h).toFixed(3)})`;
        fCtx.beginPath();
        fCtx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        fCtx.fill();

        // Subtle soft bloom halo around brightest sparks
        if (h > 0.45) {
          fCtx.fillStyle = `rgba(255,140,40,${(0.28 * h).toFixed(3)})`;
          fCtx.beginPath();
          fCtx.arc(p.x, p.y, rad * 2.8, 0, Math.PI * 2);
          fCtx.fill();
        }
      }
      fCtx.restore();

      if (elapsed >= durationMs + tailMs && particles.length === 0) {
        finished = true;
        onCompleteRef.current();
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      finished = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [delayMs, durationMs, originX, originY, seed, snapshot]);

  return (
    <div
      ref={rootRef}
      data-burn-ignore="true"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-30"
    >
      {/* Clipped pixel-accurate burning paper buffer (shows charred edges, scorching, islands & shadow) */}
      <canvas
        ref={paperCanvasRef}
        className={`absolute inset-0 h-full w-full ${roundedClassName}`}
      />
      {/* Full-DPR atmospheric smoke plumes, volumetric flame wisps, embers & ash */}
      <canvas
        ref={fxCanvasRef}
        className={`absolute inset-0 h-full w-full ${roundedClassName}`}
      />
    </div>
  );
}
