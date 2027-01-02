import { useEffect, useRef } from 'react';
import type { CapturedPageSnapshot } from '../utils/capturePageCanvas';
import {
  buildSolidSilhouetteMask,
  createPaperBurnFieldBuilder,
  mapIgnitionProgress,
  mulberry32,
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
  /** Crumble whole-book ash transparently behind the flame rim instead of revealing a live page */
  opaqueCharredBackdrop?: boolean;
  /** Fired once flames, smoke, and embers have completely dissipated */
  onComplete: () => void;
}

const MAX_SMOKE = 84;
const MAX_EMBERS = 54;
const MAX_ASH = 26;
const FRONT_BUCKETS = 64;

interface FrontAnchor {
  nx: number;
  ny: number;
  bt: number;
  jit: number;
  gx: number;
  gy: number;
}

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
    const baseR = isDark ? Math.round(138 + shade * 42) : Math.round(76 + shade * 48);
    const baseG = isDark ? Math.round(130 + shade * 38) : Math.round(70 + shade * 44);
    const baseB = isDark ? Math.round(126 + shade * 36) : Math.round(66 + shade * 40);
    sprites.push(
      createSprite(96, 96, (ctx) => {
        const grad = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
        grad.addColorStop(0, `rgba(${baseR},${baseG},${baseB},0.92)`);
        grad.addColorStop(0.38, `rgba(${baseR},${baseG},${baseB},0.52)`);
        grad.addColorStop(0.72, `rgba(${baseR},${baseG},${baseB},0.16)`);
        grad.addColorStop(1, `rgba(${baseR},${baseG},${baseB},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 96, 96);
      }),
    );
  }
  return sprites;
}

/** Organic teardrop flame tongue sprite (tip points up, wide luminous base) */
function buildFlameTongueSprite(hot: boolean): HTMLCanvasElement {
  return createSprite(72, 128, (ctx) => {
    ctx.save();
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
      grad.addColorStop(0.56, 'rgba(232,92,18,0.4)');
      grad.addColorStop(0.84, 'rgba(156,30,6,0.12)');
      grad.addColorStop(1, 'rgba(90,12,2,0)');
    } else {
      grad.addColorStop(0, 'rgba(255,214,132,0.88)');
      grad.addColorStop(0.28, 'rgba(255,134,36,0.68)');
      grad.addColorStop(0.62, 'rgba(202,56,12,0.3)');
      grad.addColorStop(1, 'rgba(108,16,4,0)');
    }
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  });
}

function buildGlowSprite(): HTMLCanvasElement {
  return createSprite(96, 96, (ctx) => {
    const grad = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    grad.addColorStop(0, 'rgba(255,168,68,0.46)');
    grad.addColorStop(0.45, 'rgba(220,86,20,0.2)');
    grad.addColorStop(1, 'rgba(120,24,4,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 96, 96);
  });
}

function buildEmberSprite(): HTMLCanvasElement {
  return createSprite(40, 40, (ctx) => {
    const grad = ctx.createRadialGradient(20, 20, 0, 20, 20, 20);
    grad.addColorStop(0, 'rgba(255,248,214,1)');
    grad.addColorStop(0.26, 'rgba(255,180,72,0.92)');
    grad.addColorStop(0.6, 'rgba(255,94,20,0.36)');
    grad.addColorStop(1, 'rgba(255,54,8,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 40, 40);
  });
}

/** Fast divergence-free analytical curl flow (~20× faster than multi-octave value noise per particle) */
function fastStepAtmosphere(
  particles: BurnAtmosphereParticle[],
  dt: number,
  timeSec: number,
  seed: number,
): void {
  const s = seed * 0.17;
  const dragSmoke = Math.exp(-1.7 * dt);
  const dragEmber = Math.exp(-1.2 * dt);
  const dragAsh = Math.exp(-2.3 * dt);
  const radLerp = Math.min(1, dt * 5);

  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.life) {
      particles[i] = particles[particles.length - 1];
      particles.pop();
      continue;
    }

    const lifeT = p.age / p.life;
    const ax = p.x * 0.014 + s;
    const ay = p.y * 0.014 - timeSec * 0.55;
    const ux = Math.cos(ay * 1.9 + ax * 0.7) * 0.65 + Math.sin(ay * 3.1 - ax * 1.4 + s) * 0.35;
    const uy = -Math.cos(ax * 1.6 - ay * 0.8) * 0.5 + Math.sin(ax * 2.9 + ay * 1.1) * 0.25;

    if (p.kind === 'smoke') {
      p.vx = p.vx * dragSmoke + (ux * 48 - 14) * dt;
      p.vy = p.vy * dragSmoke + (-52 + uy * 24) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      const grow = Math.pow(lifeT, 0.62);
      p.radius += (p.maxRadius * (0.28 + 0.72 * grow) - p.radius) * radLerp;
    } else if (p.kind === 'ember') {
      const popX = Math.sin(timeSec * 16 + p.popPhase) * 26;
      p.vx = p.vx * dragEmber + (ux * 78 + popX) * dt;
      p.vy = p.vy * dragEmber + (-118 + uy * 34) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.heat = Math.max(0, 1 - Math.pow(lifeT, 1.35));
    } else {
      const flutter = Math.sin(timeSec * 5.2 + p.seed * 7.1) * 32;
      p.vx = p.vx * dragAsh + (ux * 46 + flutter) * dt;
      p.vy = p.vy * dragAsh + (-38 + uy * 22 + 12 * lifeT) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      p.tilt += p.vtilt * dt;
    }
  }
}

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;

uniform sampler2D uPageTex;
uniform sampler2D uFieldTex;
uniform float uFrontT;
uniform float uTime;
uniform float uFlameEnv;
uniform float uSeed;
uniform float uIsDark;
uniform float uOpaqueChar;
uniform float uNormT;
uniform vec2 uAspect;

float hash21(vec2 p) {
  p = mod(p, 289.0);
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p *= 2.07;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec4 page = texture2D(uPageTex, vUv);
  if (page.a < 0.01) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec3 fld = texture2D(uFieldTex, vUv).rgb;
  float bt = fld.r;
  float fuel = fld.g;
  float fiber = fld.b;

  // High-resolution procedural turbulence in UV space eliminates all blocky upscaling
  vec2 pUv = vUv * uAspect * 18.0 + uSeed;
  float fine = fbm3(pUv * 1.45);
  float micro = vnoise(pUv * 5.2);
  float jitter = (fiber - 0.5) * 0.032 + (fuel - 0.5) * 0.044 + (fine - 0.5) * 0.026 + (micro - 0.5) * 0.008;

  float d = uFrontT - bt + jitter;

  // Far ahead of the flame front: untouched crisp page pixels
  if (d < -0.23) {
    gl_FragColor = vec4(page.rgb * page.a, page.a);
    return;
  }

  float flicker = 0.86 + 0.14 * sin(uTime * 13.7 + uSeed);

  // Far behind the active rim: consumed!
  if (d > 0.095) {
    if (uOpaqueChar > 0.5) {
      // Soft crumbly charcoal husk dissolving smoothly into the warm walnut desk
      float dissolve = smoothstep(0.095, 0.34 + 0.22 * fine, d);
      float globalFade = 1.0 - smoothstep(0.72, 0.99, uNormT);
      float ashAlpha = (1.0 - dissolve) * globalFade * page.a * 0.88;
      if (ashAlpha < 0.006) {
        gl_FragColor = vec4(0.0);
        return;
      }
      float ashGrain = 0.075 + 0.045 * fine + 0.025 * micro;
      vec3 ashCol = vec3(ashGrain + 0.015, ashGrain + 0.008, ashGrain + 0.022);
      gl_FragColor = vec4(ashCol * ashAlpha, ashAlpha);
      return;
    }
    gl_FragColor = vec4(0.0);
    return;
  }

  // Overhanging curled drop shadow / trailing ash lip just behind the ember rim
  if (d > 0.014) {
    float st = (d - 0.014) / 0.081;
    if (uOpaqueChar > 0.5) {
      float globalFade = 1.0 - smoothstep(0.72, 0.99, uNormT);
      float emberEcho = pow(max(0.0, 1.0 - st * 3.0), 2.0) * 0.42 * uFlameEnv * flicker;
      float coal = 0.075 + 0.04 * fine + 0.02 * micro;
      vec3 col = vec3(coal + emberEcho * 0.85, coal * 0.88 + emberEcho * 0.28, coal * 0.96 + emberEcho * 0.06);
      float a = mix(0.96, 0.88, st) * globalFade * page.a;
      gl_FragColor = vec4(col * a, a);
      return;
    }
    float sAlpha = pow(max(0.0, 1.0 - st), 2.0) * mix(0.32, 0.5, uIsDark) * page.a;
    float warm = max(0.0, 1.0 - st * 2.8) * 0.28 * uFlameEnv;
    vec3 shadowCol = vec3(0.11 + warm * 0.55, 0.055 + warm * 0.16, 0.04);
    gl_FragColor = vec4(shadowCol * sAlpha, sAlpha);
    return;
  }

  vec3 src = page.rgb;

  // Incandescent active combustion rim (white-gold -> molten orange -> cherry ember)
  if (d >= -0.020) {
    float rimU = (d + 0.020) / 0.034;
    float crackle = 0.62 + 0.38 * sin(uTime * 21.0 + pUv.x * 1.9 + pUv.y * 1.5 + fiber * 8.0);
    float temp = clamp((0.36 + 0.64 * sin(rimU * 3.14159)) * crackle * flicker * (0.48 + 0.52 * uFlameEnv), 0.0, 1.0);

    vec3 low = vec3(0.10, 0.04, 0.025);
    vec3 mid = vec3(0.92, 0.26, 0.035);
    vec3 hi  = vec3(1.0, 0.72, 0.22);
    vec3 hot = vec3(1.0, 0.97, 0.82);

    vec3 col;
    if (temp > 0.74) {
      col = mix(hi, hot, (temp - 0.74) / 0.26);
    } else if (temp > 0.40) {
      col = mix(mid, hi, (temp - 0.40) / 0.34);
    } else {
      col = mix(low, mid, temp / 0.40);
    }

    float edgeAlpha = rimU > 0.70
      ? clamp((1.0 - (rimU - 0.70) / 0.30) * (0.45 + 0.55 * fine), 0.0, 1.0)
      : 1.0;
    float a = edgeAlpha * page.a;
    gl_FragColor = vec4(col * a, a);
    return;
  }

  // Porous matte charcoal crust with smooth glowing micro-fissures (zero pixelated speckles)
  if (d >= -0.074) {
    float charU = (d + 0.074) / 0.054;
    float pore = 0.66 + 0.34 * (0.55 * fine + 0.45 * micro);
    float coalBase = (0.065 + (1.0 - charU) * 0.11) * pore;

    float vein = 1.0 - abs(sin((fine * 6.5 + fiber * 5.0) * 3.14159));
    float fissure = smoothstep(0.935, 0.992, vein) * smoothstep(0.45, 0.92, charU) * uFlameEnv;
    float rimGlow = pow(charU, 2.3) * (0.42 + 0.58 * flicker) * uFlameEnv;

    vec3 coal = vec3(
      coalBase + rimGlow * 0.56 + (1.0 - charU) * 0.08,
      coalBase * 0.84 + rimGlow * 0.16 + (1.0 - charU) * 0.03,
      coalBase * 0.72 + rimGlow * 0.03
    );
    vec3 fissureCol = vec3(1.0, 0.36 + 0.34 * charU, 0.07);
    vec3 col = clamp(mix(coal, fissureCol, fissure * 0.82), 0.0, 1.0);
    gl_FragColor = vec4(col * page.a, page.a);
    return;
  }

  // Wide pyrolysis / Maillard browning scorch zone
  float pyU = clamp((d + 0.23) / 0.156, 0.0, 1.0);
  float mottle = clamp(pyU * (0.72 + 0.54 * fuel) + (fine - 0.5) * 0.22, 0.0, 1.0);
  float heatWash = pow(pyU, 1.9) * 0.36 * uFlameEnv * flicker;

  vec3 col;
  if (uIsDark > 0.5) {
    float burnDark = 1.0 - pow(mottle, 1.4) * 0.78;
    float amber = sin(min(1.0, mottle * 1.15) * 3.14159);
    col = vec3(
      src.r * burnDark + amber * 0.44 + heatWash * 0.42,
      src.g * burnDark + amber * 0.18 + heatWash * 0.14,
      src.b * burnDark + amber * 0.03
    );
  } else {
    vec3 scorchTarget = mix(vec3(0.66, 0.42, 0.16), vec3(0.16, 0.09, 0.045), mottle);
    float blend = pow(mottle, 1.12);
    col = mix(src, scorchTarget, blend) + vec3(heatWash * 0.3, heatWash * 0.11, 0.0);
  }
  col = clamp(col, 0.0, 1.0);
  gl_FragColor = vec4(col * page.a, page.a);
}
`;

interface GlBurnState {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  vbo: WebGLBuffer;
  pageTex: WebGLTexture;
  fieldTex: WebGLTexture | null;
  uFrontT: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uFlameEnv: WebGLUniformLocation | null;
  uSeed: WebGLUniformLocation | null;
  uIsDark: WebGLUniformLocation | null;
  uOpaqueChar: WebGLUniformLocation | null;
  uNormT: WebGLUniformLocation | null;
  uAspect: WebGLUniformLocation | null;
  dispose: () => void;
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function initWebGLBurn(
  canvas: HTMLCanvasElement,
  pageCanvas: HTMLCanvasElement,
): GlBurnState | null {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });
  } catch {
    return null;
  }
  if (!gl) return null;

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const vbo = gl.createBuffer();
  const pageTex = gl.createTexture();
  if (!vbo || !pageTex) {
    if (vbo) gl.deleteBuffer(vbo);
    if (pageTex) gl.deleteTexture(pageTex);
    gl.deleteProgram(program);
    return null;
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, pageTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pageCanvas);
  gl.uniform1i(gl.getUniformLocation(program, 'uPageTex'), 0);
  gl.uniform1i(gl.getUniformLocation(program, 'uFieldTex'), 1);

  const state: GlBurnState = {
    gl,
    program,
    vbo,
    pageTex,
    fieldTex: null,
    uFrontT: gl.getUniformLocation(program, 'uFrontT'),
    uTime: gl.getUniformLocation(program, 'uTime'),
    uFlameEnv: gl.getUniformLocation(program, 'uFlameEnv'),
    uSeed: gl.getUniformLocation(program, 'uSeed'),
    uIsDark: gl.getUniformLocation(program, 'uIsDark'),
    uOpaqueChar: gl.getUniformLocation(program, 'uOpaqueChar'),
    uNormT: gl.getUniformLocation(program, 'uNormT'),
    uAspect: gl.getUniformLocation(program, 'uAspect'),
    dispose() {
      if (state.fieldTex) gl?.deleteTexture(state.fieldTex);
      gl?.deleteTexture(pageTex);
      gl?.deleteBuffer(vbo);
      gl?.deleteProgram(program);
    },
  };

  // Draw the untouched page immediately before the burn field completes
  gl.uniform1f(state.uFrontT, -1.0);
  gl.uniform1f(state.uTime, 0);
  gl.uniform1f(state.uFlameEnv, 0);
  gl.uniform1f(state.uSeed, 0);
  gl.uniform1f(state.uIsDark, 0);
  gl.uniform1f(state.uOpaqueChar, 0);
  gl.uniform1f(state.uNormT, 0);
  gl.uniform2f(state.uAspect, 1, 1);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  return state;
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

    const fCtx = fxCanvas.getContext('2d');
    if (!fCtx) {
      onCompleteRef.current();
      return;
    }

    const simW = snapshot.width;
    const simH = snapshot.height;
    const isDark = snapshot.isDark;
    const total = simW * simH;

    // Try full-DPR WebGL fragment shader first (silky 60fps+, razor sharp edges)
    let cssW = Math.max(1, root.clientWidth);
    let cssH = Math.max(1, root.clientHeight);
    let fxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let paperDpr = Math.min(window.devicePixelRatio || 1, 2);

    paperCanvas.width = Math.max(1, Math.round(cssW * paperDpr));
    paperCanvas.height = Math.max(1, Math.round(cssH * paperDpr));

    const glState = initWebGLBurn(paperCanvas, snapshot.canvas);
    let pCtx: CanvasRenderingContext2D | null = null;
    let outImage: ImageData | null = null;
    let outBytes: Uint8ClampedArray | null = null;
    let fallbackBurnTime: Float32Array | null = null;
    let fallbackJitter: Float32Array | null = null;
    let fallbackFiber: Float32Array | null = null;
    let fallbackFuel: Float32Array | null = null;

    if (!glState) {
      // Fallback to crisp 2D canvas if WebGL is unavailable
      paperCanvas.width = simW;
      paperCanvas.height = simH;
      pCtx = paperCanvas.getContext('2d', { willReadFrequently: false });
      if (!pCtx) {
        onCompleteRef.current();
        return;
      }
      outImage = pCtx.createImageData(simW, simH);
      outBytes = outImage.data;
      pCtx.drawImage(snapshot.canvas, 0, 0);
    }

    const measureCanvases = () => {
      const width = Math.max(1, root.clientWidth);
      const height = Math.max(1, root.clientHeight);
      cssW = width;
      cssH = height;
      fxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      paperDpr = Math.min(window.devicePixelRatio || 1, 2);

      const ftw = Math.round(width * fxDpr);
      const fth = Math.round(height * fxDpr);
      if (fxCanvas.width !== ftw || fxCanvas.height !== fth) {
        fxCanvas.width = ftw;
        fxCanvas.height = fth;
      }
      fCtx.setTransform(fxDpr, 0, 0, fxDpr, 0, 0);

      if (glState) {
        const ptw = Math.round(width * paperDpr);
        const pth = Math.round(height * paperDpr);
        if (paperCanvas.width !== ptw || paperCanvas.height !== pth) {
          paperCanvas.width = ptw;
          paperCanvas.height = pth;
        }
        glState.gl.viewport(0, 0, ptw, pth);
      }
    };

    measureCanvases();
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(measureCanvases);
      resizeObserver.observe(root);
    }

    // For WebGL, sample the burn-time field at a compact resolution (≤240px wide/tall)
    // and rely on GPU bilinear filtering + UV-space fBM shader noise for crisp edges.
    // This eliminates multi-second startup stalls on full-viewport snapshots.
    const MAX_GL_FIELD_DIM = 240;
    const useCompactField = Boolean(glState) && Math.max(simW, simH) > MAX_GL_FIELD_DIM;
    const fieldScale = useCompactField ? MAX_GL_FIELD_DIM / Math.max(simW, simH) : 1;
    const fieldW = useCompactField ? Math.max(48, Math.round(simW * fieldScale)) : simW;
    const fieldH = useCompactField ? Math.max(48, Math.round(simH * fieldScale)) : simH;
    const fieldTotal = fieldW * fieldH;

    let fieldSrcBytes: Uint8ClampedArray;
    let fallbackSrcBytes: Uint8ClampedArray | null = null;
    if (useCompactField) {
      const miniCanvas = document.createElement('canvas');
      miniCanvas.width = fieldW;
      miniCanvas.height = fieldH;
      const miniCtx = miniCanvas.getContext('2d');
      if (!miniCtx) {
        onCompleteRef.current();
        return;
      }
      miniCtx.drawImage(snapshot.canvas, 0, 0, fieldW, fieldH);
      fieldSrcBytes = miniCtx.getImageData(0, 0, fieldW, fieldH).data;
    } else {
      const srcCtx = snapshot.canvas.getContext('2d');
      if (!srcCtx) {
        onCompleteRef.current();
        return;
      }
      fieldSrcBytes = srcCtx.getImageData(0, 0, simW, simH).data;
      fallbackSrcBytes = fieldSrcBytes;
    }
    const srcBytes = fallbackSrcBytes ?? fieldSrcBytes;

    const rng = mulberry32(Math.floor(Math.abs(seed) * 16381) + 7);
    const solidMask = buildSolidSilhouetteMask(fieldSrcBytes, 12);
    const fieldBuilder = createPaperBurnFieldBuilder(fieldW, fieldH, seed, originX, originY, solidMask);

    // Pre-rendered soft sprites: zero per-frame gradient allocations
    const smokeSprites = buildSmokeSprites(isDark);
    const flameHot = buildFlameTongueSprite(true);
    const flameWarm = buildFlameTongueSprite(false);
    const glowSprite = buildGlowSprite();
    const emberSprite = buildEmberSprite();

    // Sparse bucketed front anchors populated ONCE when field finishes (O(1) lookup per frame)
    const buckets: FrontAnchor[][] = Array.from({ length: FRONT_BUCKETS }, () => []);
    const activeAnchors: FrontAnchor[] = [];
    const scorchAnchors: FrontAnchor[] = [];
    const particles: BurnAtmosphereParticle[] = [];

    let fieldReady = false;
    let startTime = 0;
    const tailMs = 1050;
    let lastFrame = performance.now();
    let rafId: number | null = null;
    let finished = false;
    let paperCleared = false;
    let smokeAccum = 0;
    let emberAccum = 0;
    let ashAccum = 0;

    const prepareField = (ready: PaperBurnField) => {
      fieldReady = true;
      const btArr = ready.burnTime;
      const fuelArr = ready.fuelNoise;
      const fiberArr = ready.fiberNoise;
      const gxArr = ready.gradX;
      const gyArr = ready.gradY;

      // Upload compact burnTime/fuel/fiber once to GPU texture (bilinearly upsampled in shader)
      if (glState) {
        const gl = glState.gl;
        const fieldBytes = new Uint8Array(fieldTotal * 4);
        for (let i = 0; i < fieldTotal; i += 1) {
          const p4 = i << 2;
          fieldBytes[p4] = Math.min(255, Math.max(0, Math.round(btArr[i] * 255)));
          fieldBytes[p4 + 1] = Math.min(255, Math.max(0, Math.round(fuelArr[i] * 255)));
          fieldBytes[p4 + 2] = Math.min(255, Math.max(0, Math.round(fiberArr[i] * 255)));
          fieldBytes[p4 + 3] = 255;
        }
        const fieldTex = gl.createTexture();
        if (fieldTex) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, fieldTex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            fieldW,
            fieldH,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            fieldBytes,
          );
          glState.fieldTex = fieldTex;
        }
      } else {
        fallbackBurnTime = btArr;
        fallbackFiber = fiberArr;
        fallbackFuel = fuelArr;
        fallbackJitter = new Float32Array(total);
        for (let i = 0; i < total; i += 1) {
          fallbackJitter[i] = (fiberArr[i] - 0.5) * 0.032 + (fuelArr[i] - 0.5) * 0.044;
        }
      }

      // Build sparse O(1)-queryable anchor buckets for flames, smoke & embers
      const stride = Math.max(2, Math.round(Math.sqrt(fieldTotal / 2200)));
      for (let y = 0; y < fieldH; y += stride) {
        const ny = (y + 0.5) / fieldH;
        const rowOff = y * fieldW;
        for (let x = 0; x < fieldW; x += stride) {
          const i = rowOff + x;
          if (fieldSrcBytes[(i << 2) + 3] < 128) continue;
          const bt = btArr[i];
          const jit = (fiberArr[i] - 0.5) * 0.032 + (fuelArr[i] - 0.5) * 0.044;
          const eff = Math.min(0.9999, Math.max(0, bt - jit));
          const bIdx = Math.min(FRONT_BUCKETS - 1, Math.max(0, Math.floor(eff * FRONT_BUCKETS)));
          buckets[bIdx].push({
            nx: (x + 0.5) / fieldW,
            ny,
            bt,
            jit,
            gx: gxArr[i],
            gy: gyArr[i],
          });
        }
      }
    };

    const renderFallback2D = (frontT: number, timeSec: number, flameEnv: number, normT: number) => {
      if (!pCtx || !outImage || !outBytes || !fallbackBurnTime || !fallbackJitter || !fallbackFiber || !fallbackFuel) {
        return;
      }
      const flickerBase = 0.86 + 0.14 * Math.sin(timeSec * 13.7 + seed);
      const globalFade = opaqueCharredBackdrop ? Math.max(0, 1 - Math.max(0, normT - 0.72) / 0.28) : 1;

      for (let i = 0; i < total; i += 1) {
        const p4 = i << 2;
        const sa = srcBytes[p4 + 3];
        if (sa === 0) {
          outBytes[p4 + 3] = 0;
          continue;
        }
        const d = frontT - fallbackBurnTime[i] + fallbackJitter[i];
        if (d < -0.22) {
          outBytes[p4] = srcBytes[p4];
          outBytes[p4 + 1] = srcBytes[p4 + 1];
          outBytes[p4 + 2] = srcBytes[p4 + 2];
          outBytes[p4 + 3] = sa;
        } else if (d > 0.095) {
          if (opaqueCharredBackdrop && d < 0.28) {
            const dissolve = (d - 0.095) / 0.185;
            outBytes[p4] = 24;
            outBytes[p4 + 1] = 20;
            outBytes[p4 + 2] = 22;
            outBytes[p4 + 3] = Math.round((1 - dissolve) * globalFade * sa * 0.75);
          } else {
            outBytes[p4 + 3] = 0;
          }
        } else if (d > 0.012) {
          const st = (d - 0.012) / 0.083;
          outBytes[p4] = 30;
          outBytes[p4 + 1] = 16;
          outBytes[p4 + 2] = 12;
          outBytes[p4 + 3] = Math.round((1 - st) * (1 - st) * (opaqueCharredBackdrop ? globalFade * 0.8 : 0.45) * sa);
        } else if (d >= -0.018) {
          const rimU = (d + 0.018) / 0.03;
          const temp = Math.min(1, (0.38 + 0.62 * Math.sin(rimU * Math.PI)) * flickerBase * (0.45 + 0.55 * flameEnv));
          outBytes[p4] = Math.min(255, Math.round(215 + 40 * temp));
          outBytes[p4 + 1] = Math.min(255, Math.round(52 + 185 * temp));
          outBytes[p4 + 2] = Math.min(255, Math.round(12 + 150 * temp * temp));
          outBytes[p4 + 3] = Math.round((rimU > 0.75 ? Math.max(0, 1 - (rimU - 0.75) / 0.25) : 1) * sa);
        } else if (d >= -0.072) {
          const charU = (d + 0.072) / 0.054;
          const coal = Math.round(18 + (1 - charU) * 26);
          outBytes[p4] = Math.min(255, Math.round(coal + charU * charU * 120 * flameEnv));
          outBytes[p4 + 1] = Math.min(255, Math.round(coal * 0.85 + charU * charU * 34 * flameEnv));
          outBytes[p4 + 2] = Math.round(coal * 0.75);
          outBytes[p4 + 3] = sa;
        } else {
          const pyU = (d + 0.22) / 0.148;
          const blend = Math.min(1, pyU * (0.75 + 0.5 * fallbackFuel[i]));
          outBytes[p4] = Math.round(srcBytes[p4] * (1 - blend) + 96 * blend);
          outBytes[p4 + 1] = Math.round(srcBytes[p4 + 1] * (1 - blend) + 46 * blend);
          outBytes[p4 + 2] = Math.round(srcBytes[p4 + 2] * (1 - blend) + 18 * blend);
          outBytes[p4 + 3] = sa;
        }
      }
      pCtx.putImageData(outImage, 0, 0);
    };

    const tick = (now: number) => {
      if (finished) return;

      // Compact GL field computes in ~2-5ms; keep snapshot crisp on fxCanvas if a frame yields
      if (!fieldReady) {
        const ready = fieldBuilder.step(14);
        if (!ready) {
          fCtx.clearRect(0, 0, cssW, cssH);
          fCtx.drawImage(snapshot.canvas, 0, 0, cssW, cssH);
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
      const frontT = mapIgnitionProgress(normT) * 1.24 - 0.02;
      const flameEnv =
        normT < 0.08
          ? normT / 0.08
          : normT > 0.86
            ? Math.max(0, (1 - normT) / 0.14)
            : 1;

      // ─── 1. GPU-ACCELERATED FULL-DPR PAPER COMBUSTION PASS ───
      if (normT >= 1) {
        if (!paperCleared) {
          if (glState) {
            const gl = glState.gl;
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          } else {
            pCtx?.clearRect(0, 0, simW, simH);
          }
          paperCleared = true;
        }
      } else if (glState && glState.fieldTex) {
        const gl = glState.gl;
        gl.uniform1f(glState.uFrontT, frontT);
        gl.uniform1f(glState.uTime, timeSec);
        gl.uniform1f(glState.uFlameEnv, flameEnv);
        gl.uniform1f(glState.uSeed, (seed % 31) + 1.7);
        gl.uniform1f(glState.uIsDark, isDark ? 1.0 : 0.0);
        gl.uniform1f(glState.uOpaqueChar, opaqueCharredBackdrop ? 1.0 : 0.0);
        gl.uniform1f(glState.uNormT, normT);
        const minSide = Math.max(1, Math.min(cssW, cssH));
        gl.uniform2f(glState.uAspect, cssW / minSide, cssH / minSide);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        renderFallback2D(frontT, timeSec, flameEnv, normT);
      }

      // ─── 2. O(1) BUCKET LOOKUP FOR ACTIVE FLAME & SMOKE ANCHORS ───
      activeAnchors.length = 0;
      scorchAnchors.length = 0;
      const bMin = Math.max(0, Math.floor((frontT - 0.028) * FRONT_BUCKETS));
      const bMax = Math.min(FRONT_BUCKETS - 1, Math.ceil((frontT + 0.14) * FRONT_BUCKETS));
      for (let b = bMin; b <= bMax; b += 1) {
        const list = buckets[b];
        for (let k = 0; k < list.length; k += 1) {
          const a = list[k];
          const d = frontT - a.bt + a.jit;
          if (d >= -0.024 && d <= 0.018) {
            activeAnchors.push(a);
          } else if (d >= -0.14 && d < -0.024) {
            scorchAnchors.push(a);
          }
        }
      }

      // ─── 3. SPAWN VOLUMETRIC SMOKE, EMBERS & ASH ───
      if (normT < 0.98) {
        const smokeSource = scorchAnchors.length > 0 ? scorchAnchors : activeAnchors;
        smokeAccum += dt * (smokeSource.length > 0 ? 44 : 0) * Math.max(0.28, flameEnv);
        while (smokeAccum >= 1 && particles.length < MAX_SMOKE + MAX_EMBERS + MAX_ASH) {
          smokeAccum -= 1;
          const a = smokeSource[Math.floor(rng() * smokeSource.length)];
          particles.push({
            kind: 'smoke',
            x: a.nx * cssW + (rng() - 0.5) * 10,
            y: a.ny * cssH + (rng() - 0.5) * 8,
            vx: (rng() - 0.5) * 18 - 5,
            vy: -(20 + rng() * 26),
            radius: 8 + rng() * 9,
            maxRadius: 36 + rng() * 42,
            age: 0,
            life: 0.85 + rng() * 0.78,
            alpha: (isDark ? 0.13 : 0.18) * (0.65 + rng() * 0.5),
            shade: rng(),
            rot: rng() * Math.PI * 2,
            vrot: (rng() - 0.5) * 1.2,
            seed: rng() * 100,
          });
        }

        if (activeAnchors.length > 0) {
          emberAccum += dt * 38 * flameEnv;
          while (emberAccum >= 1 && particles.length < MAX_SMOKE + MAX_EMBERS + MAX_ASH) {
            emberAccum -= 1;
            const a = activeAnchors[Math.floor(rng() * activeAnchors.length)];
            particles.push({
              kind: 'ember',
              x: a.nx * cssW + (rng() - 0.5) * 8,
              y: a.ny * cssH + (rng() - 0.5) * 6,
              vx: (rng() - 0.5) * 42 - a.gx * 16,
              vy: -(48 + rng() * 82) - Math.max(0, -a.gy) * 18,
              size: 1.0 + rng() * 1.9,
              age: 0,
              life: 0.35 + rng() * 0.62,
              heat: 1,
              popPhase: rng() * Math.PI * 2,
            });
          }

          ashAccum += dt * 14 * flameEnv;
          while (ashAccum >= 1 && particles.length < MAX_SMOKE + MAX_EMBERS + MAX_ASH) {
            ashAccum -= 1;
            const a = activeAnchors[Math.floor(rng() * activeAnchors.length)];
            particles.push({
              kind: 'ash',
              x: a.nx * cssW + (rng() - 0.5) * 10,
              y: a.ny * cssH + (rng() - 0.5) * 8,
              vx: (rng() - 0.5) * 26,
              vy: -(22 + rng() * 34),
              w: 3.5 + rng() * 5.0,
              h: 2.0 + rng() * 3.2,
              rot: rng() * Math.PI * 2,
              vrot: (rng() - 0.5) * 4.8,
              tilt: rng() * Math.PI,
              vtilt: (rng() - 0.5) * 7.0,
              age: 0,
              life: 0.62 + rng() * 0.68,
              alpha: 0.52 + rng() * 0.3,
              seed: rng() * 50,
            });
          }
        }
      }

      // ─── 4. FAST ANALYTICAL CURL-FLOW STEP ───
      fastStepAtmosphere(particles, dt, timeSec, seed);

      // ─── 5. DRAW SOFT SMOKE PLUMES ───
      fCtx.save();
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (p.kind !== 'smoke') continue;
        const lifeT = p.age / p.life;
        const env = lifeT < 0.16 ? lifeT / 0.16 : Math.pow(Math.max(0, 1 - (lifeT - 0.16) / 0.84), 1.45);
        const alpha = p.alpha * env;
        if (alpha <= 0.004 || p.radius <= 1) continue;
        const sprite = smokeSprites[Math.min(2, Math.floor(p.shade * 3))];
        fCtx.globalAlpha = Math.min(1, alpha);
        fCtx.drawImage(sprite, p.x - p.radius, p.y - p.radius, p.radius * 2, p.radius * 2);
      }
      fCtx.restore();

      // ─── 6. DRAW ORGANIC TEARDROP FLAME TONGUES & SOFT RIM GLOW ───
      if (activeAnchors.length > 0 && flameEnv > 0.04) {
        fCtx.save();
        fCtx.globalCompositeOperation = 'lighter';

        const maxWisps = Math.min(28, Math.max(8, Math.round(activeAnchors.length * 0.28)));
        const step = Math.max(1, Math.floor(activeAnchors.length / maxWisps));
        for (let k = 0; k < activeAnchors.length; k += step) {
          const a = activeAnchors[k];
          const px = a.nx * cssW;
          const py = a.ny * cssH;
          const f1 = Math.sin(timeSec * 15.8 + k * 2.1 + seed * 3);
          const f2 = Math.cos(timeSec * 23.1 - k * 1.3);
          const intensity = (0.52 + 0.26 * f1 + 0.18 * f2) * flameEnv;
          if (intensity <= 0.04) continue;

          // Soft ambient radiant wash hugging the glowing rim
          const glowR = 24 + (k % 5) * 6;
          fCtx.globalAlpha = Math.min(0.45, intensity * 0.36);
          fCtx.drawImage(glowSprite, px - glowR, py - glowR, glowR * 2, glowR * 2);

          // Swaying organic teardrop flame tongue
          const wispH = (26 + ((k * 13) % 28) + f1 * 10) * (0.68 + 0.32 * flameEnv);
          const wispW = 14 + ((k * 7) % 10);
          const tilt = -0.14 + Math.sin(timeSec * 8.4 + k * 1.5 + seed) * 0.24;

          fCtx.save();
          fCtx.translate(px, py + 4);
          fCtx.rotate(tilt);
          fCtx.globalAlpha = Math.min(1, intensity * 0.88);
          fCtx.drawImage(
            f2 > 0.1 ? flameHot : flameWarm,
            -wispW * 0.5,
            -wispH * 0.92,
            wispW,
            wispH,
          );
          fCtx.restore();
        }
        fCtx.restore();
      }

      // ─── 7. DRAW TUMBLING CHARRED ASH FLAKES ───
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

      // ─── 8. DRAW CRISP GLOWING EMBERS ───
      fCtx.save();
      fCtx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (p.kind !== 'ember') continue;
        const h = p.heat;
        if (h <= 0.01) continue;
        const rad = p.size * (0.48 + 0.52 * h);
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
      glState?.dispose();
    };
  }, [delayMs, durationMs, opaqueCharredBackdrop, originX, originY, seed, snapshot]);

  return (
    <div
      ref={rootRef}
      data-burn-ignore="true"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-30"
    >
      {/* Full-DPR GPU WebGL combustion buffer (or 2D fallback) */}
      <canvas
        ref={paperCanvasRef}
        className={`absolute inset-0 h-full w-full ${roundedClassName}`}
      />
      {/* Atmospheric smoke plumes, organic teardrop flames, embers & ash */}
      <canvas
        ref={fxCanvasRef}
        className={`absolute inset-0 h-full w-full ${roundedClassName}`}
      />
    </div>
  );
}
