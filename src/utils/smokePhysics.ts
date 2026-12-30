export type SmokeParticleKind = 'puff' | 'ember' | 'glyph';

export interface SmokeParticle {
  id: number;
  kind: SmokeParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Initial puff/ember radius in CSS pixels */
  baseRadius: number;
  /** Current expanded radius in CSS pixels */
  radius: number;
  /** Diffusion growth rate (px / sqrt(s)) */
  diffusion: number;
  /** Normalized temperature (1 = hot ember, 0 = ambient air) */
  temperature: number;
  /** Cooling constant (1 / s) */
  coolingRate: number;
  /** Linear air drag coefficient (1 / s) */
  drag: number;
  /** Age in seconds */
  age: number;
  /** Maximum lifetime in seconds */
  lifetime: number;
  /** Rotation angle (radians) */
  angle: number;
  /** Angular velocity (rad / s) */
  spin: number;
  /** Current opacity 0..1 */
  alpha: number;
  /** Optional character for 'glyph' phase */
  char?: string;
}

export interface SmokeFieldParams {
  /** Base upward thermal buoyancy acceleration (px / s^2) */
  buoyancy: number;
  /** Gravity pulling heavy embers downward (px / s^2) */
  emberGravity: number;
  /** Strength of curl-noise vortex swirl (px / s^2) */
  turbulence: number;
  /** Spatial frequency of vortices (rad / px) */
  vortexScale: number;
  /** Ambient horizontal air draft (px / s^2) */
  baseWindX: number;
}

export const DEFAULT_SMOKE_FIELD: SmokeFieldParams = {
  buoyancy: 138,
  emberGravity: 54,
  turbulence: 112,
  vortexScale: 0.024,
  baseWindX: 11,
};

/**
 * Divergence-free 2D curl-like flow field derived from a smooth stream function
 * ψ(x, y, t) = sin(k*x + 0.7*t) * cos(k*y - 0.5*t) + 0.5*sin(1.7*k*x - 1.1*t) * sin(1.5*k*y + 0.9*t)
 * Returns swirling (ux, uy) velocities so adjacent smoke puffs form realistic billowing plumes.
 */
export function sampleCurlFlow(
  x: number,
  y: number,
  timeSec: number,
  scale: number = DEFAULT_SMOKE_FIELD.vortexScale,
): { ux: number; uy: number } {
  const kx = x * scale;
  const ky = y * scale;

  const dpsiDy =
    -Math.sin(kx + 0.7 * timeSec) * Math.sin(ky - 0.5 * timeSec) +
    0.75 * Math.sin(1.7 * kx - 1.1 * timeSec) * Math.cos(1.5 * ky + 0.9 * timeSec);

  const dpsiDx =
    Math.cos(kx + 0.7 * timeSec) * Math.cos(ky - 0.5 * timeSec) +
    0.85 * Math.cos(1.7 * kx - 1.1 * timeSec) * Math.sin(1.5 * ky + 0.9 * timeSec);

  return {
    ux: dpsiDy,
    uy: -dpsiDx,
  };
}

/**
 * Gentle time-varying indoor air draft caused by natural convection.
 */
export function sampleRoomDraftX(
  timeSec: number,
  baseWindX: number = DEFAULT_SMOKE_FIELD.baseWindX,
): number {
  return (
    baseWindX +
    Math.sin(timeSec * 0.85) * 9 +
    Math.cos(timeSec * 1.9 + 0.6) * 5
  );
}

/**
 * Spawns physically coupled rising smoke puffs, glowing embers, and one dissolving glyph
 * centered at exact deleted character coordinates (originX, originY).
 */
export function spawnCharacterSmoke(params: {
  char: string;
  originX: number;
  originY: number;
  nextId: () => number;
  randomFn?: () => number;
}): SmokeParticle[] {
  const { char, originX, originY, nextId, randomFn = Math.random } = params;
  const particles: SmokeParticle[] = [];
  const rand = (min: number, max: number) => min + randomFn() * (max - min);

  // 1) Dissolving hot-branded character core
  particles.push({
    id: nextId(),
    kind: 'glyph',
    char,
    x: originX,
    y: originY,
    vx: rand(-10, 10),
    vy: rand(-26, -14),
    baseRadius: 9,
    radius: 9,
    diffusion: 4,
    temperature: 1,
    coolingRate: 1.9,
    drag: 2.3,
    age: 0,
    lifetime: rand(0.68, 0.86),
    angle: 0,
    spin: rand(-0.45, 0.45),
    alpha: 0.96,
  });

  // 2) Billowing luminous golden smoke plume puffs
  const puffCount = char.trim() ? 13 : 5;
  for (let i = 0; i < puffCount; i += 1) {
    const theta = rand(0, Math.PI * 2);
    const spread = rand(1.5, 8.5);
    const baseRadius = rand(4.0, 8.5);
    particles.push({
      id: nextId(),
      kind: 'puff',
      x: originX + Math.cos(theta) * spread,
      y: originY + Math.sin(theta) * spread * 0.55 - 2,
      vx: Math.cos(theta) * rand(6, 20),
      vy: rand(-48, -18),
      baseRadius,
      radius: baseRadius,
      diffusion: rand(10, 18),
      temperature: rand(0.72, 1.0),
      coolingRate: rand(0.72, 1.18),
      drag: rand(1.8, 3.0),
      age: 0,
      lifetime: rand(1.0, 1.75),
      angle: rand(0, Math.PI * 2),
      spin: rand(-1.3, 1.3),
      alpha: rand(0.28, 0.48),
    });
  }

  // 3) Fine glowing ember flecks (affected by both gravity and thermal updraft)
  if (char.trim()) {
    const emberCount = 5;
    for (let i = 0; i < emberCount; i += 1) {
      const baseRadius = rand(0.9, 1.8);
      particles.push({
        id: nextId(),
        kind: 'ember',
        x: originX + rand(-6, 6),
        y: originY + rand(-4, 5),
        vx: rand(-26, 26),
        vy: rand(-52, -16),
        baseRadius,
        radius: baseRadius,
        diffusion: 0.4,
        temperature: 1.0,
        coolingRate: rand(1.4, 2.2),
        drag: rand(1.4, 2.2),
        age: 0,
        lifetime: rand(0.52, 0.98),
        angle: 0,
        spin: 0,
        alpha: 0.98,
      });
    }
  }

  return particles;
}

/**
 * Integrates one physics step using semi-implicit Euler integration.
 * Mutates nothing in-place; returns live particles strictly within their lifetime.
 */
export function stepSmokeParticles(
  particles: SmokeParticle[],
  dtSec: number,
  worldTimeSec: number,
  field: SmokeFieldParams = DEFAULT_SMOKE_FIELD,
): SmokeParticle[] {
  const dt = Math.min(Math.max(dtSec, 0.001), 0.05);
  const draftX = sampleRoomDraftX(worldTimeSec, field.baseWindX);
  const next: SmokeParticle[] = [];

  for (let i = 0; i < particles.length; i += 1) {
    const p = particles[i];
    const age = p.age + dt;
    if (age >= p.lifetime) continue;

    // Exponential Newtonian cooling
    const temperature = p.temperature * Math.exp(-p.coolingRate * dt);

    // Divergence-free curl vortex force
    const flow = sampleCurlFlow(p.x, p.y, worldTimeSec, field.vortexScale);
    const turbScale = p.kind === 'puff' ? 1.0 : p.kind === 'ember' ? 0.72 : 0.42;

    // Vertical forces: thermal buoyancy minus ember weight
    const gravity = p.kind === 'ember' ? field.emberGravity : p.kind === 'glyph' ? 14 : 0;
    const buoyancyScale = p.kind === 'puff' ? 1.0 : p.kind === 'glyph' ? 0.56 : 0.78;
    const ax =
      draftX * (p.kind === 'puff' ? 1.0 : 0.6) +
      flow.ux * field.turbulence * turbScale -
      p.vx * p.drag;
    const ay =
      gravity -
      temperature * field.buoyancy * buoyancyScale +
      flow.uy * field.turbulence * turbScale * 0.65 -
      p.vy * p.drag;

    // Semi-implicit Euler update (stable for high drag / stiff curl)
    const vx = p.vx + ax * dt;
    const vy = p.vy + ay * dt;
    const x = p.x + vx * dt;
    const y = p.y + vy * dt;

    // Fickian diffusion expansion: radius grows with sqrt(age)
    const radius = p.baseRadius + p.diffusion * Math.sqrt(age);
    const angle = p.angle + p.spin * dt;

    // Density dilution + smooth end-of-life decay
    const lifeRatio = age / p.lifetime;
    const dilution =
      p.kind === 'puff'
        ? Math.pow(p.baseRadius / Math.max(radius, p.baseRadius), 0.72)
        : 1;
    const alphaBase = p.kind === 'puff' ? 0.36 : 0.92;
    const alpha =
      alphaBase *
      dilution *
      Math.pow(Math.max(0, 1 - lifeRatio), p.kind === 'puff' ? 1.2 : 1.35);

    next.push({
      ...p,
      x,
      y,
      vx,
      vy,
      radius,
      temperature,
      age,
      angle,
      alpha,
    });
  }

  return next;
}

/**
 * Computes RGB color staying inside a luminous antique gold palette:
 * bright champagne-gold core -> warm burnished gold -> translucent amber-gold wisps.
 */
export function getSmokeParticleColor(p: SmokeParticle): {
  r: number;
  g: number;
  b: number;
} {
  const t = Math.min(Math.max(p.temperature, 0), 1);
  if (p.kind === 'ember') {
    // Rich molten gold (#e59d34) -> bright champagne spark (#fff3c2)
    return {
      r: Math.round(229 + 26 * t),
      g: Math.round(157 + 86 * t),
      b: Math.round(52 + 142 * t),
    };
  }
  if (p.kind === 'glyph') {
    // Burnished gold (#c99e4c) -> incandescent pale gold (#fff0bf)
    return {
      r: Math.round(201 + 54 * t),
      g: Math.round(158 + 82 * t),
      b: Math.round(76 + 115 * t),
    };
  }
  // Golden smoke puffs: soft translucent amber-gold (#b98d3c) -> luminous pale gold (#f6d98c)
  return {
    r: Math.round(185 + 61 * t),
    g: Math.round(141 + 76 * t),
    b: Math.round(60 + 80 * t),
  };
}
