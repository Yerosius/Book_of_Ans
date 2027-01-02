import { useEffect, useRef, useState } from 'react';
import {
  captureTargetsToCanvas,
  type CapturedPageSnapshot,
} from '../utils/capturePageCanvas';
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

interface AshFlake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot: number;
  vrot: number;
  tilt: number;
  vtilt: number;
  age: number;
  life: number;
  alpha: number;
}

interface SmokeWisp {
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

const SWEEP_DURATION_MS = 1350;

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

/**
 * Physical WebGL paper-combustion shader for the 本回终 charred sheet:
 * - While simmering (uSweep < 0), renders realistic domain-warped fBM glowing charcoal fissures,
 *   incandescent ember rim, and advected volumetric flame wisps along the lower perimeter.
 * - While sweeping (uSweep >= 0), drives an authentic pyrolysis -> charcoal crust -> glowing
 *   fissure -> molten combustion rim -> dissolving ash front upward across the captured
 *   "本回终 + 起止时间" sheet, leaving crisp transparent void behind it to reveal X周目.
 */
const FRAG_SRC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;

uniform sampler2D uAshTex;
uniform float uHasTex;
uniform float uSweep;
uniform float uTime;
uniform float uSeed;
uniform float uSimmer;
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

float fbm4(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}

vec3 blackbodyRamp(float temp) {
  vec3 low = vec3(0.11, 0.035, 0.02);
  vec3 mid = vec3(0.92, 0.25, 0.03);
  vec3 hi  = vec3(1.0, 0.72, 0.22);
  vec3 hot = vec3(1.0, 0.97, 0.84);
  if (temp > 0.74) return mix(hi, hot, (temp - 0.74) / 0.26);
  if (temp > 0.40) return mix(mid, hi, (temp - 0.40) / 0.34);
  return mix(low, mid, temp / 0.40);
}

void main() {
  vec2 pUv = vUv * uAspect * 8.5 + uSeed;

  // Domain-warped organic turbulence for authentic flame peninsulas & charcoal pores
  vec2 warp = vec2(
    fbm3(pUv * 0.65 + vec2(1.7, 3.1)),
    fbm3(pUv * 0.65 + vec2(7.3, 2.4))
  );
  float macro = fbm4(pUv * 0.72 + warp * 0.85);
  float meso = fbm3(pUv * 2.1 - warp * 0.45);
  float fine = fbm3(pUv * 5.2);
  float micro = vnoise(pUv * 15.0);

  // Anisotropic upward-advected turbulence representing buoyant hot flame drafts
  vec2 advUv = vec2(
    vUv.x * uAspect.x * 13.0 + uSeed,
    vUv.y * uAspect.y * 5.5 + uTime * 2.15
  );
  vec2 flameWarp = vec2(
    fbm3(advUv * 0.85 + vec2(0.0, uTime * 0.9)),
    fbm3(advUv * 0.85 + vec2(4.2, -uTime * 0.6))
  );
  float flameWisp = fbm4(advUv * 1.35 + flameWarp * 1.15);

  // Arrival time bt across the screen: creeps inward from bottom & corners during sweep
  float dx = vUv.x - 0.5;
  float cornerLead = (dx * dx) * 0.18 + sin(vUv.x * 6.28318 + uSeed) * 0.015;
  float waveLead = (macro - 0.5) * 0.22 + (meso - 0.5) * 0.11 + (fine - 0.5) * 0.045;
  float bt = (1.0 - vUv.y) * 0.92 - cornerLead * 0.45 + 0.06 + waveLead;

  float flicker = 0.86 + 0.14 * sin(uTime * 12.5 + uSeed * 1.3);

  // Effective signed combustion depth d:
  // - During simmer (uSweep < 0): perimeter smoldering band along bottom & lower corners
  // - During sweep (uSweep >= 0): advancing upward flame front consuming the entire 本回终 sheet
  float dSimmer = (0.045 - bt) * uSimmer - 0.24 * (1.0 - uSimmer);
  float d = (uSweep >= 0.0) ? (uSweep - bt) : dSimmer;

  // Add fine flame-tongue modulation near the active rim
  float dBurn = d + (flameWisp - 0.52) * 0.065;

  // 1. Sample underlying charred parchment & 本回终 sheet
  vec4 ashTex = uHasTex > 0.5 ? texture2D(uAshTex, vUv) : vec4(0.0);
  float distFromCenter = length((vUv - vec2(0.5, 0.47)) * vec2(1.0, 0.86));
  vec3 baseAsh = mix(vec3(0.125, 0.092, 0.072), vec3(0.045, 0.032, 0.025), smoothstep(0.0, 0.85, distFromCenter));
  baseAsh += (fine - 0.5) * 0.016 + (micro - 0.5) * 0.008;
  vec3 sheetRgb = mix(baseAsh, ashTex.rgb, ashTex.a);
  float sheetA = 1.0;

  // Volumetric buoyant fire glow licking upward just ahead/above the active ember rim
  float wispZone = smoothstep(-0.045, -0.005, dBurn) * (1.0 - smoothstep(0.01, 0.16, dBurn));
  float wispMask = smoothstep(0.46, 0.86, flameWisp) * wispZone;

  // Far ahead of the combustion front: untouched charred parchment / 本回终 + soft warm updraft
  if (dBurn < -0.23) {
    vec3 col = sheetRgb;
    if (wispMask > 0.01 && uSimmer > 0.05) {
      vec3 glowCol = blackbodyRamp(clamp(0.42 + 0.52 * flameWisp, 0.0, 1.0));
      col += glowCol * wispMask * 0.55 * flicker;
    }
    gl_FragColor = vec4(col * sheetA, sheetA);
    return;
  }

  // Far behind the active front: consumed! Dissolve crumbly carbon holes -> transparent reveal of X周目
  if (dBurn > 0.095) {
    float dissolve = smoothstep(0.095, 0.28 + 0.18 * fine, dBurn);
    float ashAlpha = (1.0 - dissolve) * 0.78;
    // Trailing floating ember licks inside fresh dissolve zone
    float trailFlame = smoothstep(0.56, 0.88, flameWisp) * (1.0 - dissolve) * flicker;
    if (ashAlpha < 0.008 && trailFlame < 0.02) {
      gl_FragColor = vec4(0.0);
      return;
    }
    float coalTone = 0.045 + 0.03 * fine + 0.018 * micro;
    vec3 ashCol = vec3(coalTone + 0.012, coalTone + 0.006, coalTone + 0.008);
    ashCol += blackbodyRamp(0.58 * flameWisp + 0.25) * trailFlame * 0.7;
    float outA = max(ashAlpha, trailFlame * 0.55);
    gl_FragColor = vec4(ashCol * outA, outA);
    return;
  }

  // Overhanging curled drop shadow / trailing ash lip just behind the glowing ember rim
  if (dBurn > 0.014) {
    float st = (dBurn - 0.014) / 0.081;
    float emberEcho = pow(max(0.0, 1.0 - st * 2.8), 2.0) * 0.45 * flicker;
    float coal = 0.065 + 0.035 * fine + 0.018 * micro;
    vec3 col = vec3(coal + emberEcho * 0.9, coal * 0.85 + emberEcho * 0.28, coal * 0.92 + emberEcho * 0.05);
    // Volumetric flame wisps licking upward from the trailing rim
    col += blackbodyRamp(clamp(0.45 + 0.5 * flameWisp, 0.0, 1.0)) * smoothstep(0.52, 0.86, flameWisp) * (1.0 - st) * 0.65;
    float a = mix(0.95, 0.65, st);
    gl_FragColor = vec4(col * a, a);
    return;
  }

  // Incandescent active combustion rim (white-gold -> molten orange -> cherry ember)
  if (dBurn >= -0.022) {
    float rimU = (dBurn + 0.022) / 0.036;
    float crackle = 0.62 + 0.38 * sin(uTime * 19.0 + pUv.x * 2.1 + pUv.y * 1.6 + fine * 7.5);
    float temp = clamp((0.38 + 0.62 * sin(rimU * 3.14159)) * crackle * flicker * (0.7 + 0.3 * flameWisp), 0.0, 1.0);
    vec3 col = blackbodyRamp(temp);
    float edgeAlpha = rimU > 0.68
      ? clamp((1.0 - (rimU - 0.68) / 0.32) * (0.45 + 0.55 * fine), 0.0, 1.0)
      : 1.0;
    gl_FragColor = vec4(col * edgeAlpha, edgeAlpha);
    return;
  }

  // Porous matte charcoal crust with glowing incandescent micro-fissures
  if (dBurn >= -0.078) {
    float charU = (dBurn + 0.078) / 0.056;
    float pore = 0.65 + 0.35 * (0.55 * fine + 0.45 * micro);
    float coalBase = (0.055 + (1.0 - charU) * 0.09) * pore;

    float vein = 1.0 - abs(sin((fine * 6.2 + meso * 4.8) * 3.14159));
    float fissure = smoothstep(0.92, 0.99, vein) * smoothstep(0.35, 0.92, charU);
    float rimGlow = pow(charU, 2.2) * (0.45 + 0.55 * flicker);

    vec3 coal = vec3(
      coalBase + rimGlow * 0.58 + (1.0 - charU) * 0.07,
      coalBase * 0.84 + rimGlow * 0.16 + (1.0 - charU) * 0.025,
      coalBase * 0.72 + rimGlow * 0.03
    );
    vec3 fissureCol = vec3(1.0, 0.38 + 0.34 * charU, 0.07);
    vec3 col = clamp(mix(coal, fissureCol, fissure * 0.86), 0.0, 1.0);
    col += blackbodyRamp(clamp(0.4 + 0.55 * flameWisp, 0.0, 1.0)) * wispMask * 0.55;
    gl_FragColor = vec4(col, 1.0);
    return;
  }

  // Pyrolysis / Maillard searing scorch zone sweeping right ahead of the char crust
  float pyU = clamp((dBurn + 0.23) / 0.152, 0.0, 1.0);
  float mottle = clamp(pyU * (0.7 + 0.5 * meso) + (fine - 0.5) * 0.22, 0.0, 1.0);
  float heatWash = pow(pyU, 1.8) * 0.38 * flicker;
  vec3 scorchCol = mix(sheetRgb, vec3(0.24, 0.11, 0.045), mottle * 0.82);
  scorchCol += vec3(0.42, 0.12, 0.02) * heatWash;
  scorchCol += blackbodyRamp(clamp(0.35 + 0.55 * flameWisp, 0.0, 1.0)) * wispMask * 0.65;
  gl_FragColor = vec4(scorchCol, 1.0);
}
`;

interface GlSweepState {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  vbo: WebGLBuffer;
  ashTex: WebGLTexture | null;
  uAshTex: WebGLUniformLocation | null;
  uHasTex: WebGLUniformLocation | null;
  uSweep: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uSeed: WebGLUniformLocation | null;
  uSimmer: WebGLUniformLocation | null;
  uAspect: WebGLUniformLocation | null;
  dispose: () => void;
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function initGlSweep(canvas: HTMLCanvasElement): GlSweepState | null {
  const gl = canvas.getContext('webgl', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
  });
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
  if (!vbo) {
    gl.deleteProgram(program);
    return null;
  }

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const state: GlSweepState = {
    gl,
    program,
    vbo,
    ashTex: null,
    uAshTex: gl.getUniformLocation(program, 'uAshTex'),
    uHasTex: gl.getUniformLocation(program, 'uHasTex'),
    uSweep: gl.getUniformLocation(program, 'uSweep'),
    uTime: gl.getUniformLocation(program, 'uTime'),
    uSeed: gl.getUniformLocation(program, 'uSeed'),
    uSimmer: gl.getUniformLocation(program, 'uSimmer'),
    uAspect: gl.getUniformLocation(program, 'uAspect'),
    dispose() {
      if (state.ashTex) gl.deleteTexture(state.ashTex);
      gl.deleteBuffer(vbo);
      gl.deleteProgram(program);
    },
  };

  return state;
}

function createSprite(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) paint(ctx);
  return canvas;
}

function buildEmberSprite(): HTMLCanvasElement {
  return createSprite(32, 32, (ctx) => {
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,248,214,1)');
    grad.addColorStop(0.26, 'rgba(255,176,68,0.92)');
    grad.addColorStop(0.62, 'rgba(248,88,18,0.34)');
    grad.addColorStop(1, 'rgba(255,54,8,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
  });
}

function buildSmokeSprite(): HTMLCanvasElement {
  return createSprite(96, 96, (ctx) => {
    const grad = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    grad.addColorStop(0, 'rgba(84,70,60,0.68)');
    grad.addColorStop(0.42, 'rgba(58,48,42,0.34)');
    grad.addColorStop(0.78, 'rgba(38,32,28,0.1)');
    grad.addColorStop(1, 'rgba(22,18,16,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 96, 96);
  });
}

/**
 * Full-viewport ritual overlay for factory reset:
 * 1. GPU WebGL burn consumes the live desk + book into a warm charred ash sheet.
 * 2. During "本回终", the charred ash sheet continuously simmers along the lower perimeter
 *    with physical WebGL fBM ember fissures, upward-advected heat filaments, drifting sparks,
 *    and smoke while keeping the centered "本回终 + 起止时间" crisp and readable.
 * 3. As "本回终" finishes, the physical WebGL combustion front sweeps upward across the
 *    captured "本回终" sheet itself — scorching, charring, fissuring, and dissolving it into
 *    falling ash — to cleanly reveal the current theme backdrop and "X周目" beneath.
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
  const [isSweepingSnapshot, setIsSweepingSnapshot] = useState(false);

  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement>(null);
  const endingContentRef = useRef<HTMLDivElement>(null);
  const glStateRef = useRef<GlSweepState | null>(null);
  const sweepStartRef = useRef<number | null>(null);
  const prevStageRef = useRef<ResetInterludeStage>('ending');
  const phaseRef = useRef<ResetSequencePhase>(phase);
  phaseRef.current = phase;

  useEffect(() => {
    setFadingOut(phase === 'rebirth');
  }, [phase]);

  // Reset stage flags whenever a new reset sequence begins
  useEffect(() => {
    if (phase === 'idle' || phase === 'burning') {
      setAshVisible(true);
      setShowStartingText(false);
      setIsSweepingSnapshot(false);
      sweepStartRef.current = null;
      prevStageRef.current = 'ending';
      return;
    }

    if (interludeStage === 'ending') {
      setAshVisible(true);
      setShowStartingText(false);
      setIsSweepingSnapshot(false);
      sweepStartRef.current = null;
      prevStageRef.current = 'ending';
      return;
    }

    if (interludeStage === 'starting' && prevStageRef.current !== 'starting') {
      prevStageRef.current = 'starting';
      if (reducedMotion) {
        setAshVisible(false);
        setShowStartingText(true);
        return;
      }

      // Synchronously capture the rendered "本回终 + 起止时间" block into the WebGL ash texture
      // so the real physical flame front chars and consumes the actual typography as it sweeps up!
      const glState = glStateRef.current;
      const endingEl = endingContentRef.current;
      if (glState && endingEl) {
        const vw = Math.max(1, window.innerWidth);
        const vh = Math.max(1, window.innerHeight);
        const maxTexW = 960;
        const scale = Math.min(1, maxTexW / vw);
        const tw = Math.max(1, Math.round(vw * scale));
        const th = Math.max(1, Math.round(vh * scale));
        const texCanvas = document.createElement('canvas');
        texCanvas.width = tw;
        texCanvas.height = th;
        const tCtx = texCanvas.getContext('2d');
        if (tCtx) {
          tCtx.clearRect(0, 0, tw, th);
          const shot = captureTargetsToCanvas([{ element: endingEl }], 760);
          if (shot) {
            tCtx.drawImage(
              shot.canvas,
              shot.bounds.left * scale,
              shot.bounds.top * scale,
              shot.bounds.width * scale,
              shot.bounds.height * scale,
            );
          }
          const { gl } = glState;
          if (!glState.ashTex) {
            glState.ashTex = gl.createTexture();
          }
          if (glState.ashTex) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, glState.ashTex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texCanvas);
            gl.uniform1i(glState.uAshTex, 0);
            gl.uniform1f(glState.uHasTex, 1.0);
          }
        }
      }

      setIsSweepingSnapshot(true);
      sweepStartRef.current = performance.now();
      const timer = window.setTimeout(() => {
        setShowStartingText(true);
      }, Math.round(SWEEP_DURATION_MS * 0.56));
      return () => window.clearTimeout(timer);
    }
  }, [interludeStage, phase, reducedMotion]);

  // Real-time 60fps WebGL fBM perimeter burn + physical upward sweep + crisp sparks/ash flakes
  useEffect(() => {
    if (phase === 'idle' || reducedMotion || !ashVisible) return;
    const glCanvas = glCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!glCanvas || !fxCanvas) return;
    const fCtx = fxCanvas.getContext('2d');
    if (!fCtx) return;

    const glState = initGlSweep(glCanvas);
    glStateRef.current = glState;

    const emberSprite = buildEmberSprite();
    const smokeSprite = buildSmokeSprite();

    let w = Math.max(1, window.innerWidth);
    let h = Math.max(1, window.innerHeight);
    let fxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let glDpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      w = Math.max(1, window.innerWidth);
      h = Math.max(1, window.innerHeight);
      fxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      glDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      fxCanvas.width = Math.round(w * fxDpr);
      fxCanvas.height = Math.round(h * fxDpr);
      fCtx.setTransform(fxDpr, 0, 0, fxDpr, 0, 0);
      if (glState) {
        const gw = Math.round(w * glDpr);
        const gh = Math.round(h * glDpr);
        glCanvas.width = gw;
        glCanvas.height = gh;
        glState.gl.viewport(0, 0, gw, gh);
      }
    };
    resize();
    window.addEventListener('resize', resize);

    const embers: EmberParticle[] = [];
    const ashes: AshFlake[] = [];
    const smokes: SmokeWisp[] = [];
    let emberAccum = 0;
    let ashAccum = 0;
    let smokeAccum = 0;
    let simmerAlpha = phaseRef.current === 'interlude' ? 1 : 0;
    const startNow = performance.now();
    let lastNow = startNow;
    let rafId: number | null = null;
    let stopped = false;

    const tick = (now: number) => {
      if (stopped) return;
      const dt = Math.min(Math.max((now - lastNow) / 1000, 0.001), 0.05);
      lastNow = now;
      const t = Math.min(Math.max((now - startNow) * 0.001, 0), 10000);

      const targetSimmer = phaseRef.current === 'interlude' ? 1 : 0.25;
      simmerAlpha += (targetSimmer - simmerAlpha) * Math.min(1, dt * 4.2);

      const sweepStart = sweepStartRef.current;
      const isSweeping = sweepStart !== null;
      const sweepT = isSweeping ? Math.min(1, (now - sweepStart) / SWEEP_DURATION_MS) : 0;
      const easedSweep =
        sweepT < 0.5 ? 2 * sweepT * sweepT : 1 - Math.pow(-2 * sweepT + 2, 2) / 2;
      const uSweepVal = isSweeping ? -0.02 + easedSweep * 1.42 : -1.0;

      // 1. Render real-time GPU fBM physical combustion layer
      if (glState) {
        const { gl } = glState;
        const minSide = Math.max(1, Math.min(w, h));
        gl.uniform1f(glState.uSweep, uSweepVal);
        gl.uniform1f(glState.uTime, t);
        gl.uniform1f(glState.uSeed, (burnSeed % 31) + 1.7);
        gl.uniform1f(glState.uSimmer, simmerAlpha);
        gl.uniform2f(glState.uAspect, w / minSide, h / minSide);
        if (!isSweeping) {
          gl.uniform1f(glState.uHasTex, 0.0);
        }
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      // 2. Crisp rising sparks, fluttering charred ash flakes, and faint curl smoke (no cartoon flames!)
      fCtx.clearRect(0, 0, w, h);

      const frontLineY = isSweeping ? h * (1.0 - easedSweep * 1.08) : h;

      if (phaseRef.current === 'interlude' && (!isSweeping || sweepT < 0.96)) {
        const emberRate = isSweeping ? 95 : 26 * simmerAlpha;
        emberAccum += dt * emberRate;
        while (emberAccum >= 1 && embers.length < 96) {
          emberAccum -= 1;
          const sy = isSweeping
            ? Math.max(-10, Math.min(h + 10, frontLineY + (Math.random() - 0.5) * 44))
            : h - Math.random() * 18;
          embers.push({
            x: Math.random() * w,
            y: sy,
            vx: (Math.random() - 0.5) * 38,
            vy: -(52 + Math.random() * 96),
            size: 0.9 + Math.random() * 1.8,
            age: 0,
            life: 0.55 + Math.random() * 0.95,
            phase: Math.random() * Math.PI * 2,
          });
        }

        const ashRate = isSweeping ? 32 : 5 * simmerAlpha;
        ashAccum += dt * ashRate;
        while (ashAccum >= 1 && ashes.length < 36) {
          ashAccum -= 1;
          const sy = isSweeping
            ? Math.max(-10, Math.min(h + 10, frontLineY + (Math.random() - 0.4) * 36))
            : h - Math.random() * 12;
          ashes.push({
            x: Math.random() * w,
            y: sy,
            vx: (Math.random() - 0.5) * 28,
            vy: -(24 + Math.random() * 42),
            w: 3.5 + Math.random() * 5.2,
            h: 2.0 + Math.random() * 3.2,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 4.8,
            tilt: Math.random() * Math.PI,
            vtilt: (Math.random() - 0.5) * 6.8,
            age: 0,
            life: 0.68 + Math.random() * 0.72,
            alpha: 0.54 + Math.random() * 0.28,
          });
        }

        const smokeRate = isSweeping ? 22 : 7 * simmerAlpha;
        smokeAccum += dt * smokeRate;
        while (smokeAccum >= 1 && smokes.length < 24) {
          smokeAccum -= 1;
          smokes.push({
            x: Math.random() * w,
            y: isSweeping ? frontLineY + 12 : h + 10,
            vx: (Math.random() - 0.5) * 16,
            vy: -(26 + Math.random() * 34),
            radius: 24 + Math.random() * 22,
            maxRadius: 90 + Math.random() * 68,
            age: 0,
            life: 1.2 + Math.random() * 0.9,
            alpha: isSweeping ? 0.2 : 0.14,
          });
        }
      }

      // Draw faint rising smoke wisps
      fCtx.save();
      for (let i = smokes.length - 1; i >= 0; i -= 1) {
        const p = smokes[i];
        p.age += dt;
        if (p.age >= p.life) {
          smokes[i] = smokes[smokes.length - 1];
          smokes.pop();
          continue;
        }
        const lt = p.age / p.life;
        p.x += (p.vx + Math.sin(t * 0.9 + i) * 11) * dt;
        p.y += p.vy * dt;
        p.radius += (p.maxRadius - p.radius) * Math.min(1, dt * 2.2);
        const env = lt < 0.2 ? lt / 0.2 : Math.pow(Math.max(0, 1 - (lt - 0.2) / 0.8), 1.45);
        fCtx.globalAlpha = p.alpha * env;
        fCtx.drawImage(smokeSprite, p.x - p.radius, p.y - p.radius, p.radius * 2, p.radius * 2);
      }
      fCtx.restore();

      // Draw tumbling charred ash flakes
      for (let i = ashes.length - 1; i >= 0; i -= 1) {
        const p = ashes[i];
        p.age += dt;
        if (p.age >= p.life) {
          ashes[i] = ashes[ashes.length - 1];
          ashes.pop();
          continue;
        }
        const lt = p.age / p.life;
        p.x += (p.vx + Math.sin(t * 5.2 + i * 1.7) * 24) * dt;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        p.tilt += p.vtilt * dt;
        const fade = Math.pow(Math.max(0, 1 - lt), 1.3);
        const squashY = Math.max(0.18, Math.abs(Math.cos(p.tilt)));

        fCtx.save();
        fCtx.translate(p.x, p.y);
        fCtx.rotate(p.rot);
        fCtx.scale(1, squashY);
        fCtx.fillStyle = `rgba(24, 18, 15, ${(p.alpha * fade).toFixed(3)})`;
        fCtx.beginPath();
        fCtx.moveTo(-p.w * 0.5, -p.h * 0.4);
        fCtx.lineTo(p.w * 0.45, -p.h * 0.52);
        fCtx.lineTo(p.w * 0.56, p.h * 0.32);
        fCtx.lineTo(-p.w * 0.38, p.h * 0.48);
        fCtx.closePath();
        fCtx.fill();
        fCtx.restore();
      }

      // Draw crisp pinpoint embers
      fCtx.save();
      fCtx.globalCompositeOperation = 'lighter';
      for (let i = embers.length - 1; i >= 0; i -= 1) {
        const p = embers[i];
        p.age += dt;
        if (p.age >= p.life) {
          embers[i] = embers[embers.length - 1];
          embers.pop();
          continue;
        }
        const lt = p.age / p.life;
        p.x += (p.vx + Math.sin(t * 11.5 + p.phase) * 24) * dt;
        p.y += p.vy * dt;
        const heat = Math.max(0, 1 - Math.pow(lt, 1.35));
        const r = p.size * (0.48 + 0.52 * heat) * 2.6;
        fCtx.globalAlpha = Math.min(1, 0.94 * heat);
        fCtx.drawImage(emberSprite, p.x - r, p.y - r, r * 2, r * 2);
      }
      fCtx.restore();

      if (isSweeping && sweepT >= 1 && embers.length === 0 && ashes.length === 0 && smokes.length === 0) {
        stopped = true;
        setAshVisible(false);
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      stopped = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      glState?.dispose();
      glStateRef.current = null;
    };
  }, [ashVisible, burnSeed, phase, reducedMotion]);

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
      {/* Layer 1 (base): calm clean current theme backdrop + X周目 once the flame front sweeps clear */}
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

      {/* Layer 2 (GPU WebGL smoldering ash + 本回终): burns away physically into Layer 1 */}
      {ashVisible && !reducedMotion ? (
        <canvas
          ref={glCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
        />
      ) : null}

      {/* Live DOM text for 本回终 during simmering (rasterized seamlessly into uAshTex on sweep) */}
      {ashVisible && phase === 'interlude' && !isSweepingSnapshot ? (
        <div
          ref={endingContentRef}
          className="relative z-[6] flex flex-col items-center px-6 py-4 text-center"
        >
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

      {/* Full-viewport live desk + book burning layer */}
      {phase === 'burning' && snapshot && !reducedMotion ? (
        <div className="pointer-events-none absolute inset-0 z-[7]">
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
        </div>
      ) : null}

      {/* Layer 3 (topmost FX): drifting sparks, ash flakes & subtle smoke */}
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
