/**
 * Real-time 2D physical paper-burning simulation engine.
 * Computes an anisotropic Eikonal/Dijkstra ignition-time field starting from
 * the bottom-right corner with seeded multi-octave fuel density & paper fiber
 * grain, plus curl-noise buoyancy physics for smoke plumes, embers, and ash.
 */

export interface PaperBurnField {
  width: number;
  height: number;
  /** Normalized ignition timestamp [0, 1] for each cell (0 = ignited first, 1 = last) */
  burnTime: Float32Array;
  /** Low/mid frequency fuel density variation [0, 1] for pyrolysis mottling */
  fuelNoise: Float32Array;
  /** High frequency anisotropic fiber texture [0, 1] for fibrous char & cracks */
  fiberNoise: Float32Array;
  /** Normalized gradient X (direction of fire travel, -1..1) */
  gradX: Float32Array;
  /** Normalized gradient Y (direction of fire travel, -1..1) */
  gradY: Float32Array;
  originX: number;
  originY: number;
  seed: number;
}

export interface SmokePuff {
  kind: 'smoke';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  maxRadius: number;
  age: number;
  life: number;
  alpha: number;
  shade: number;
  rot: number;
  vrot: number;
  seed: number;
}

export interface EmberParticle {
  kind: 'ember';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
  heat: number;
  popPhase: number;
}

export interface AshFlake {
  kind: 'ash';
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
  seed: number;
}

export type BurnAtmosphereParticle = SmokePuff | EmberParticle | AshFlake;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  const ab = a + (b - a) * fx;
  const cd = c + (d - c) * fx;
  return ab + (cd - ab) * fy;
}

export function fbm2D(x: number, y: number, seed: number, octaves: number = 4): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let norm = 0;

  for (let i = 0; i < octaves; i += 1) {
    value += amplitude * valueNoise2D(x * frequency, y * frequency, seed + i * 1013);
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return norm > 0 ? value / norm : 0;
}

/**
 * Divergence-free 2D curl-noise velocity vector for realistic swirling smoke and embers.
 */
export function sampleCurlWind(
  x: number,
  y: number,
  timeSec: number,
  seed: number,
): { ux: number; uy: number } {
  const eps = 0.04;
  const nx = x * 0.011;
  const ny = y * 0.011 - timeSec * 0.38;
  const s = seed * 31 + 17;

  const nY1 = fbm2D(nx, ny + eps, s, 2);
  const nY0 = fbm2D(nx, ny - eps, s, 2);
  const nX1 = fbm2D(nx + eps, ny, s, 2);
  const nX0 = fbm2D(nx - eps, ny, s, 2);

  // Rotate gradient 90° so div(u) = 0
  return {
    ux: (nY1 - nY0) / (2 * eps),
    uy: -(nX1 - nX0) / (2 * eps),
  };
}

/**
 * Maps elapsed normalized time [0, 1] to physically believable combustion progress [0, 1]:
 * gentle corner ignition -> accelerating self-sustaining sweep -> slight ember finish.
 */
export function mapIgnitionProgress(normTime: number): number {
  const t = Math.max(0, Math.min(1, normTime));
  if (t < 0.14) {
    const u = t / 0.14;
    return 0.08 * (u * u * (2.2 - 1.2 * u));
  }
  if (t < 0.85) {
    const u = (t - 0.14) / 0.71;
    // Slight acceleration mid-page as radiant heat builds
    const curved = u * u * (3 - 2 * u) * 0.38 + u * 0.62;
    return 0.08 + 0.84 * curved;
  }
  const u = (t - 0.85) / 0.15;
  return 0.92 + 0.08 * (1 - (1 - u) * (1 - u));
}

class MinHeap {
  private indices: number[] = [];
  private values: number[] = [];

  get size(): number {
    return this.indices.length;
  }

  push(index: number, value: number): void {
    const i = this.indices.length;
    this.indices.push(index);
    this.values.push(value);
    this.siftUp(i);
  }

  pop(): { index: number; value: number } | null {
    if (this.indices.length === 0) return null;
    const topIndex = this.indices[0];
    const topValue = this.values[0];
    const lastIndex = this.indices.pop()!;
    const lastValue = this.values.pop()!;
    if (this.indices.length > 0) {
      this.indices[0] = lastIndex;
      this.values[0] = lastValue;
      this.siftDown(0);
    }
    return { index: topIndex, value: topValue };
  }

  private siftUp(pos: number): void {
    let i = pos;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.values[parent] <= this.values[i]) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  private siftDown(pos: number): void {
    let i = pos;
    const len = this.values.length;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;
      if (left < len && this.values[left] < this.values[smallest]) smallest = left;
      if (right < len && this.values[right] < this.values[smallest]) smallest = right;
      if (smallest === i) break;
      this.swap(i, smallest);
      i = smallest;
    }
  }

  private swap(a: number, b: number): void {
    const ti = this.indices[a];
    this.indices[a] = this.indices[b];
    this.indices[b] = ti;
    const tv = this.values[a];
    this.values[a] = this.values[b];
    this.values[b] = tv;
  }
}

const NEIGHBORS: ReadonlyArray<readonly [number, number, number]> = [
  [-1, 0, 1],
  [1, 0, 1],
  [0, -1, 1],
  [0, 1, 1],
  [-1, -1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [1, 1, Math.SQRT2],
];

/**
 * Generates a unique 2D anisotropic ignition-time field propagating from
 * the given normalized ignition corner (default bottom-right: 0.96, 0.96).
 */
export function createPaperBurnField(
  width: number,
  height: number,
  seed: number,
  originX: number = 0.96,
  originY: number = 0.96,
): PaperBurnField {
  const intSeed = Math.floor(Math.abs(seed) * 9973) + 13;
  const total = width * height;
  const burnTime = new Float32Array(total);
  const fuelNoise = new Float32Array(total);
  const fiberNoise = new Float32Array(total);
  const speed = new Float32Array(total);
  const visited = new Uint8Array(total);

  burnTime.fill(Infinity);

  // Precompute heterogeneous paper fuel density, damp patches, and directional fibers
  for (let y = 0; y < height; y += 1) {
    const ny = y / height;
    for (let x = 0; x < width; x += 1) {
      const nx = x / width;
      const idx = y * width + x;

      // Coarse flame tongues & damp resistance zones
      const macro = fbm2D(nx * 3.8 + 1.3, ny * 4.1 + 2.7, intSeed, 4);
      // Domain-warped ridge turbulence for jagged realistic peninsulas
      const warpX = fbm2D(nx * 6.5, ny * 6.5, intSeed + 71, 3) * 0.45;
      const warpY = fbm2D(nx * 6.5 + 4.1, ny * 6.5 + 1.9, intSeed + 193, 3) * 0.45;
      const meso = fbm2D(nx * 9.5 + warpX, ny * 9.5 + warpY, intSeed + 317, 3);
      // Fine anisotropic cotton paper fibers (slightly wider horizontally)
      const fiber = fbm2D(nx * 24.0, ny * 38.0, intSeed + 613, 2);

      // Edge draft effect: paper burns slightly faster right along exposed margins
      const edgeDist = Math.min(nx, 1 - nx, ny, 1 - ny);
      const edgeBoost = edgeDist < 0.08 ? 1 + (0.08 - edgeDist) * 4.2 : 1;

      const fuel = 0.56 * macro + 0.44 * meso;
      fuelNoise[idx] = fuel;
      fiberNoise[idx] = fiber;

      // High contrast speed creates authentic fingers, coves, and occasional isolated islands
      const rawSpeed = 0.24 + Math.pow(fuel, 1.55) * 1.45 + (fiber - 0.5) * 0.26;
      speed[idx] = Math.max(0.18, rawSpeed) * edgeBoost;
    }
  }

  // Primary ignition seed at bottom-right corner
  const startX = Math.max(0, Math.min(width - 1, Math.round(originX * (width - 1))));
  const startY = Math.max(0, Math.min(height - 1, Math.round(originY * (height - 1))));
  const startIdx = startY * width + startX;

  const heap = new MinHeap();
  burnTime[startIdx] = 0;
  heap.push(startIdx, 0);

  // Subtle secondary hot-spot slightly offset from corner for a fuller ignited ember arc
  const sx2 = Math.max(0, Math.min(width - 1, startX - Math.round(width * 0.03)));
  const sy2 = Math.max(0, Math.min(height - 1, startY - Math.round(height * 0.015)));
  const idx2 = sy2 * width + sx2;
  if (idx2 !== startIdx) {
    burnTime[idx2] = 0.45;
    heap.push(idx2, 0.45);
  }

  let maxTime = 0;

  while (heap.size > 0) {
    const popped = heap.pop()!;
    const currIdx = popped.index;
    if (visited[currIdx]) continue;
    visited[currIdx] = 1;

    const currT = popped.value;
    if (currT > maxTime) maxTime = currT;

    const cx = currIdx % width;
    const cy = (currIdx - cx) / width;

    for (let k = 0; k < NEIGHBORS.length; k += 1) {
      const [dx, dy, dist] = NEIGHBORS[k];
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;

      const nIdx = ny * width + nx;
      if (visited[nIdx]) continue;

      // Buoyancy bias: flames travel upward faster than downward
      const upwardBias = dy < 0 ? 0.78 : dy > 0 ? 1.18 : 0.96;
      const avgSpeed = 0.5 * (speed[currIdx] + speed[nIdx]);
      const stepCost = (dist * upwardBias) / avgSpeed;
      const nextT = currT + stepCost;

      if (nextT < burnTime[nIdx]) {
        burnTime[nIdx] = nextT;
        heap.push(nIdx, nextT);
      }
    }
  }

  // Normalize arrival times strictly to [0, 1]
  const invMax = maxTime > 0 ? 1 / maxTime : 1;
  for (let i = 0; i < total; i += 1) {
    burnTime[i] = Math.min(1, Math.max(0, burnTime[i] * invMax));
  }

  // Compute local unit travel gradient for shadow offset & flame orientation
  const gradX = new Float32Array(total);
  const gradY = new Float32Array(total);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = y * width + x;
      const gx = burnTime[idx + 1] - burnTime[idx - 1];
      const gy = burnTime[idx + width] - burnTime[idx - width];
      const mag = Math.hypot(gx, gy) || 1;
      gradX[idx] = gx / mag;
      gradY[idx] = gy / mag;
    }
  }

  return {
    width,
    height,
    burnTime,
    fuelNoise,
    fiberNoise,
    gradX,
    gradY,
    originX,
    originY,
    seed: intSeed,
  };
}

/**
 * Steps volumetric smoke puffs, glowing embers, and fluttering ash flakes through
 * thermal buoyancy + incompressible curl-noise turbulence.
 */
export function stepBurnAtmosphere(
  particles: BurnAtmosphereParticle[],
  dt: number,
  timeSec: number,
  seed: number,
): void {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.life) {
      particles.splice(i, 1);
      continue;
    }

    const lifeT = p.age / p.life;
    const wind = sampleCurlWind(p.x, p.y, timeSec, seed);

    if (p.kind === 'smoke') {
      // Strong buoyant rise tempered by air drag and curl vortices
      const drag = Math.exp(-1.7 * dt);
      p.vx = p.vx * drag + (wind.ux * 52 - 14) * dt;
      p.vy = p.vy * drag + (-48 + wind.uy * 26) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      // Smoothly expand as plume entrains cool ambient air
      const grow = Math.pow(lifeT, 0.62);
      p.radius = p.radius + (p.maxRadius * (0.28 + 0.72 * grow) - p.radius) * Math.min(1, dt * 5);
    } else if (p.kind === 'ember') {
      // Lightweight glowing spark caught in upward convection draft
      const drag = Math.exp(-1.2 * dt);
      const popX = Math.sin(timeSec * 18 + p.popPhase) * 28;
      p.vx = p.vx * drag + (wind.ux * 88 + popX) * dt;
      p.vy = p.vy * drag + (-115 + wind.uy * 36) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.heat = Math.max(0, 1 - Math.pow(lifeT, 1.35));
    } else {
      // Tumbling paper ash flake with sinusoidal flutter & gentle draft
      const drag = Math.exp(-2.3 * dt);
      const flutter = Math.sin(timeSec * 5.2 + p.seed * 7.1) * 32;
      p.vx = p.vx * drag + (wind.ux * 48 + flutter) * dt;
      p.vy = p.vy * drag + (-38 + wind.uy * 22 + 12 * lifeT) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      p.tilt += p.vtilt * dt;
    }
  }
}
