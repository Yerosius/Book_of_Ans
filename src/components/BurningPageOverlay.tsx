import { useEffect, useRef } from 'react';
import type { CapturedPageSnapshot } from '../utils/capturePageCanvas';
import {
  buildSolidSilhouetteMask,
  createPaperBurnFieldBuilder,
  mapIgnitionProgress,
  mulberry32,
  stepBurnAtmosphere,
  type BurnAtmosphereParticle,
  type PaperBurnField,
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
  /** Leave opaque charred ash behind consumed pixels so no live DOM can ever bleed through */
  opaqueCharredBackdrop?: boolean;
  /** Fired once flames, smoke, and embers have completely dissipated */
  onComplete: () => void;
}

const MAX_SMOKE = 120;
const MAX_EMBERS = 64;
const MAX_ASH = 32;

function createSprite(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) paint(ctx);
  return canvas;
}

function buildSmokeSprites(isDark: boolean): HTMLCanvasElement[] {
  const sprites: HTMLCanvasElement[] = [];
  for (let s = 0; s < 3; s += 1) {
    const shade = (s + 0.5) / 3;
    const baseR = isDark ? Math.round(150 + shade * 46) : Math.round(78 + shade * 52);
    const baseG = isDark ? Math.round(142 + shade * 44) : Math.round(72 + shade * 48);
    const baseB = isDark ? Math.round(138 + shade * 42) : Math.round(68 + shade * 44);
    sprites.push(
      createSprite(96, 96, (ctx) => {
        const grad = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
        grad.addColorStop(0, `rgba(${baseR},${baseG},${baseB},1)`);
        grad.addColorStop(0.45, `rgba(${baseR},${baseG},${baseB},0.48)`);
        grad.addColorStop(1, `rgba(${baseR},${baseG},${baseB},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 96, 96);
      }),
    );
  }
  return sprites;
}

function buildFlameSprite(hot: boolean): HTMLCanvasElement {
  return createSprite(128, 128, (ctx) => {
    const grad = ctx.createRadialGradient(64, 64, 5, 64, 64, 62);
    if (hot) {
      grad.addColorStop(0, 'rgba(255,228,170,0.92)');
      grad.addColorStop(0.32, 'rgba(255,158,54,0.68)');
      grad.addColorStop(0.66, 'rgba(214,70,14,0.3)');
      grad.addColorStop(1, 'rgba(140,20,4,0)');
    } else {
      grad.addColorStop(0, 'rgba(255,198,120,0.88)');
      grad.addColorStop(0.32, 'rgba(255,118,30,0.62)');
      grad.addColorStop(0.66, 'rgba(190,52,10,0.26)');
      grad.addColorStop(1, 'rgba(120,16,4,0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  });
}

function buildOxygenSprite(): HTMLCanvasElement {
  return createSprite(64, 64, (ctx) => {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(130,175,255,1)');
    grad.addColorStop(1, 'rgba(80,120,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  });
}

function buildEmberSprite(): HTMLCanvasElement {
  return createSprite(48, 48, (ctx) => {
    const grad = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
    grad.addColorStop(0, 'rgba(255,246,208,1)');
    grad.addColorStop(0.28, 'rgba(255,176,66,0.92)');
    grad.addColorStop(0.62, 'rgba(255,96,22,0.36)');
    grad.addColorStop(1, 'rgba(255,60,10,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 48, 48);
  });
}

export function BurningPageOverlay({
  snapshot,
  roundedClassName,
  seed,
  originX = 0.96,
  originY = 0.96,
  durationMs = 2150,
  delayMs = 0,
  opaqueCharredBackdrop = false,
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
    const isDark = snapshot.isDark;
    const total = simW * simH;

    // For whole-book destruction, consumed pixels become opaque charcoal ash instead of
    // alpha holes. Even if the underlying DOM ever failed to hide, no original page can
    // show through the fire.
    const charBytes = opaqueCharredBackdrop ? new Uint8ClampedArray(total * 4) : null;
    if (charBytes) {
      for (let i = 0; i < total; i += 1) {
        const p4 = i << 2;
        if (srcBytes[p4 + 3] === 0) continue;
        const grain = (Math.imul(i ^ (i >>> 5), 2246822519) >>> 28) & 7;
        const ash = 22 + grain;
        charBytes[p4] = ash + 6;
        charBytes[p4 + 1] = ash + 3;
        charBytes[p4 + 2] = ash + 9;
        charBytes[p4 + 3] = 255;
      }
    }

    // Immediately show the untouched snapshot while the burn field builds over a few frames
    pCtx.drawImage(snapshot.canvas, 0, 0);

    const rng = mulberry32(Math.floor(Math.abs(seed) * 16381) + 7);
    const solidMask = buildSolidSilhouetteMask(srcBytes, 12);
    const fieldBuilder = createPaperBurnFieldBuilder(simW, simH, seed, originX, originY, solidMask);
    let field: PaperBurnField | null = null;
    let burnTime: Float32Array | null = null;
    let fiberNoise: Float32Array | null = null;
    let fuelNoise: Float32Array | null = null;
    let gradX: Float32Array | null = null;
    let gradY: Float32Array | null = null;
    let jitter: Float32Array | null = null;
    let rowMinBT: Float32Array | null = null;
    let rowMaxBT: Float32Array | null = null;
    let rowMinJit: Float32Array | null = null;
    let rowMaxJit: Float32Array | null = null;

    // Pre-rendered soft sprites: massively cheaper than per-frame radial gradients
    const smokeSprites = buildSmokeSprites(isDark);
    const flameSpriteHot = buildFlameSprite(true);
    const flameSpriteWarm = buildFlameSprite(false);
    const oxygenSprite = buildOxygenSprite();
    const emberSprite = buildEmberSprite();

    // Precompute cell coordinates for fast front sampling (stride 2)
    const activeFront: number[] = [];
    const scorchFront: number[] = [];
    const particles: BurnAtmosphereParticle[] = [];

    let startTime = 0;
    const tailMs = 1150; // Allow smoke plumes, embers & ash flakes to drift clear naturally
    let lastFrame = performance.now();
    let rafId: number | null = null;
    let finished = false;
    let paperCleared = false;
    let cssW = 1;
    let cssH = 1;
    let dpr = 1;
    let smokeAccum = 0;
    let emberAccum = 0;
    let ashAccum = 0;

    const measureFx = () => {
      const width = Math.max(1, root.clientWidth);
      const height = Math.max(1, root.clientHeight);
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      const tw = Math.round(width * nextDpr);
      const th = Math.round(height * nextDpr);
      cssW = width;
      cssH = height;
      dpr = nextDpr;
      if (fxCanvas.width !== tw || fxCanvas.height !== th) {
        fxCanvas.width = tw;
        fxCanvas.height = th;
      }
      fCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    measureFx();
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(measureFx);
      resizeObserver.observe(root);
    }

    const prepareField = (ready: PaperBurnField) => {
      field = ready;
      burnTime = ready.burnTime;
      gradX = ready.gradX;
      gradY = ready.gradY;
      fiberNoise = ready.fiberNoise;
      fuelNoise = ready.fuelNoise;
      jitter = new Float32Array(total);
      rowMinBT = new Float32Array(simH);
      rowMaxBT = new Float32Array(simH);
      rowMinJit = new Float32Array(simH);
      rowMaxJit = new Float32Array(simH);
      for (let y = 0; y < simH; y += 1) {
        const rowStart = y * simW;
        const rowEnd = rowStart + simW;
        let minBT = Infinity;
        let maxBT = -Infinity;
        let minJit = Infinity;
        let maxJit = -Infinity;
        for (let i = rowStart; i < rowEnd; i += 1) {
          const j = (ready.fiberNoise[i] - 0.5) * 0.032 + (ready.fuelNoise[i] - 0.5) * 0.044;
          jitter[i] = j;
          const bt = burnTime[i];
          if (bt < minBT) minBT = bt;
          if (bt > maxBT) maxBT = bt;
          if (j < minJit) minJit = j;
          if (j > maxJit) maxJit = j;
        }
        rowMinBT[y] = minBT;
        rowMaxBT[y] = maxBT;
        rowMinJit[y] = minJit;
        rowMaxJit[y] = maxJit;
      }
    };

    const tick = (now: number) => {
      if (finished) return;

      // Build the ignition field incrementally across frames so the animation never blocks
      if (!field) {
        const ready = fieldBuilder.step(4);
        if (!ready) {
          rafId = window.requestAnimationFrame(tick);
          return;
        }
        prepareField(ready);
        startTime = performance.now() + delayMs;
        lastFrame = performance.now();
      }

      const dt = Math.min(Math.max((now - lastFrame) / 1000, 0.001), 0.05);
      lastFrame = now;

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
      if (charBytes) {
        // Let the charred husk crumble away during the final ember phase instead of
        // lingering as a solid dark rectangle after the flames pass.
        paperCanvas.style.opacity = String(Math.max(0, 1 - Math.max(0, normT - 0.72) / 0.28));
      }

      if (normT >= 1) {
        if (!paperCleared) {
          if (charBytes) {
            outBytes.set(charBytes);
            pCtx.putImageData(outImage, 0, 0);
          } else {
            pCtx.clearRect(0, 0, simW, simH);
          }
          paperCleared = true;
        }
      } else if (burnTime && jitter && fiberNoise && fuelNoise && rowMinBT && rowMaxBT && rowMinJit && rowMaxJit) {
        const btArr = burnTime;
        const jitArr = jitter;
        const fiberArr = fiberNoise;
        const fuelArr = fuelNoise;
        const minBTArr = rowMinBT;
        const maxBTArr = rowMaxBT;
        const minJitArr = rowMinJit;
        const maxJitArr = rowMaxJit;
        // Animated flicker wave sweeping across the paper
        const flickerBase = 0.86 + 0.14 * Math.sin(timeSec * 13.7 + seed);

        for (let y = 0; y < simH; y += 1) {
          const rowStart = y * simW;
          const rowEnd = rowStart + simW;

          // Whole-row fast paths for pixels far ahead of / far behind the flame front
          if (frontT - minBTArr[y] + maxJitArr[y] < -0.22) {
            const byteStart = rowStart << 2;
            outBytes.set(srcBytes.subarray(byteStart, rowEnd << 2), byteStart);
            continue;
          }
          if (frontT - maxBTArr[y] + minJitArr[y] > 0.095) {
            if (charBytes) {
              outBytes.set(charBytes.subarray(rowStart << 2, rowEnd << 2), rowStart << 2);
            } else {
              outBytes.fill(0, rowStart << 2, rowEnd << 2);
            }
            continue;
          }

          for (let i = rowStart; i < rowEnd; i += 1) {
            const p4 = i << 2;
            const sa = srcBytes[p4 + 3];
            if (sa === 0) {
              // Transparent gap between captured UI elements: nothing to burn
              outBytes[p4 + 3] = 0;
              continue;
            }

            const d = frontT - btArr[i] + jitArr[i];

            // Far ahead of combustion: untouched page pixel
            if (d < -0.22) {
              outBytes[p4] = srcBytes[p4];
              outBytes[p4 + 1] = srcBytes[p4 + 1];
              outBytes[p4 + 2] = srcBytes[p4 + 2];
              outBytes[p4 + 3] = sa;
              continue;
            }

            // Far behind combustion: completely consumed, reveal charred ash (or live next page)
            if (d > 0.095) {
              if (charBytes) {
                outBytes[p4] = charBytes[p4];
                outBytes[p4 + 1] = charBytes[p4 + 1];
                outBytes[p4 + 2] = charBytes[p4 + 2];
                outBytes[p4 + 3] = 255;
              } else {
                outBytes[p4 + 3] = 0;
              }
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
              outBytes[p4 + 2] = 10;
              outBytes[p4 + 3] = Math.round(sAlpha * sa);
              continue;
            }

            const sr = srcBytes[p4];
            const sg = srcBytes[p4 + 1];
            const sb = srcBytes[p4 + 2];

            // Incandescent active combustion rim (white-gold -> molten orange -> cherry ember)
            if (d >= -0.018) {
              // Collect real combustion edge coordinates for volumetric flames & embers
              if ((i & 3) === 0 && sa > 128) activeFront.push(i);

              const rimU = (d + 0.018) / 0.03; // 0 = char boundary, 1 = outer burning ash edge
              const crackle =
                0.55 +
                0.45 *
                  Math.sin(
                    timeSec * 22 +
                      (i % simW) * 0.37 +
                      Math.floor(i / simW) * 0.29 +
                      fiberArr[i] * 9,
                  );
              const temp = Math.min(
                1,
                (0.35 + 0.65 * Math.sin(rimU * Math.PI)) * crackle * flickerBase * (0.45 + 0.55 * flameEnv),
              );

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
              const edgeAlpha =
                rimU > 0.76 ? Math.max(0, 1 - (rimU - 0.76) / 0.24) * (0.45 + 0.55 * fiberArr[i]) : 1;
              outBytes[p4] = er;
              outBytes[p4 + 1] = eg;
              outBytes[p4 + 2] = eb;
              outBytes[p4 + 3] = Math.round(Math.min(1, edgeAlpha) * sa);
              continue;
            }

            // Porous matte carbonized charcoal crust with glowing micro-fissures
            if (d >= -0.072) {
              if ((i & 7) === 0 && d > -0.048 && sa > 128) scorchFront.push(i);

              const charU = (d + 0.072) / 0.054; // 0 = toasted brown edge, 1 = hot ember edge
              const fiber = fiberArr[i];
              const fuel = fuelArr[i];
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
              outBytes[p4 + 3] = sa;
              continue;
            }

            // Wide pyrolysis / dehydration scorch zone (cream/dark -> ochre -> sepia -> roasted umber)
            if ((i & 15) === 0 && d > -0.14 && sa > 128) scorchFront.push(i);
            const fiber = fiberArr[i];
            const fuel = fuelArr[i];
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
            outBytes[p4 + 3] = sa;
          }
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
              vx: (rng() - 0.5) * 44 - (gradX ? gradX[idx] * 18 : 0),
              vy: -(48 + rng() * 88) - (gradY ? Math.max(0, -gradY[idx]) * 18 : 0),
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
      fCtx.save();
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (p.kind !== 'smoke') continue;
        const lifeT = p.age / p.life;
        // Soft fade-in then long billowing fade-out
        const env = lifeT < 0.16 ? lifeT / 0.16 : Math.pow(Math.max(0, 1 - (lifeT - 0.16) / 0.84), 1.45);
        const alpha = p.alpha * env;
        if (alpha <= 0.004 || p.radius <= 1) continue;
        const sprite = smokeSprites[Math.min(2, Math.floor(p.shade * 3))];
        fCtx.globalAlpha = Math.min(1, alpha);
        fCtx.drawImage(sprite, p.x - p.radius, p.y - p.radius, p.radius * 2, p.radius * 2);
      }
      fCtx.restore();

      // ─── 5. DRAW TRANSLUCENT ADDITIVE FLAME WISPS ON REAL FRONT ───
      if (activeFront.length > 0 && flameEnv > 0.04) {
        fCtx.save();
        fCtx.globalCompositeOperation = 'lighter';

        const maxWisps = Math.min(30, Math.max(8, Math.round(activeFront.length * 0.22)));
        const step = Math.max(1, Math.floor(activeFront.length / maxWisps));
        for (let k = 0; k < activeFront.length; k += step) {
          const idx = activeFront[k];
          const px = (idx % simW) * sx;
          const py = Math.floor(idx / simW) * sy;
          const f1 = Math.sin(timeSec * 16.5 + k * 2.1 + seed * 3);
          const f2 = Math.cos(timeSec * 25.3 - idx * 0.13);
          const intensity = (0.58 + 0.28 * f1 + 0.18 * f2) * flameEnv;
          if (intensity <= 0.03) continue;
          const wispH = (22 + ((k * 13) % 24) + f1 * 9) * (0.65 + 0.35 * flameEnv);
          const wispW = 9 + ((k * 7) % 9);
          // Slight natural updraft tilt to the left with organic sway
          const leanX = -6 + Math.sin(timeSec * 9.2 + k * 1.4 + seed) * 10;
          const heatShift = Math.max(0, Math.min(1, 0.5 + 0.5 * f2));

          const cx = px + leanX * 0.35;
          const cy = py - wispH * 0.42;
          const halfW = wispW * 0.88;
          const halfH = wispH * 0.72;
          fCtx.globalAlpha = Math.min(1, intensity * 0.95);
          fCtx.drawImage(
            heatShift > 0.55 ? flameSpriteHot : flameSpriteWarm,
            cx - halfW,
            cy - halfH,
            halfW * 2,
            halfH * 2,
          );

          // Subtle hot blue-amber oxygen boundary right at the paper edge
          if (heatShift > 0.35) {
            const blueAlpha = 0.16 * intensity * heatShift;
            if (blueAlpha > 0.004) {
              const blueR = wispW * 0.62;
              fCtx.globalAlpha = Math.min(1, blueAlpha);
              fCtx.drawImage(oxygenSprite, px - blueR, py - blueR, blueR * 2, blueR * 2);
            }
          }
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
        if (h <= 0.01) continue;
        const rad = p.size * (0.45 + 0.55 * h);
        const haloRadius = rad * 2.8;
        fCtx.globalAlpha = Math.min(1, 0.92 * h);
        fCtx.drawImage(emberSprite, p.x - haloRadius, p.y - haloRadius, haloRadius * 2, haloRadius * 2);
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
      resizeObserver?.disconnect();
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
