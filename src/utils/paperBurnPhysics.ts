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
  private indices: Int32Array;
  private values: Float32Array;
  private count = 0;
  private capacity: number;
  lastIndex = -1;
  lastValue = 0;

  constructor(initialCapacity: number) {
    this.capacity = Math.max(16, initialCapacity);
    this.indices = new Int32Array(this.capacity);
    this.values = new Float32Array(this.capacity);
  }

  get size(): number {
    return this.count;
  }

  private grow(): void {
    this.capacity = Math.ceil(this.capacity * 1.6);
    const nextIndices = new Int32Array(this.capacity);
    const nextValues = new Float32Array(this.capacity);
    nextIndices.set(this.indices);
    nextValues.set(this.values);
    this.indices = nextIndices;
    this.values = nextValues;
  }

  push(index: number, value: number): void {
    if (this.count === this.capacity) this.grow();
    let i = this.count;
    this.count += 1;
    const indices = this.indices;
    const values = this.values;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (values[parent] <= value) break;
      indices[i] = indices[parent];
      values[i] = values[parent];
      i = parent;
    }
    indices[i] = index;
    values[i] = value;
  }

  /** Pops the minimum cell into `lastIndex` / `lastValue` without allocating. */
  pop(): boolean {
    if (this.count === 0) return false;
    this.lastIndex = this.indices[0];
    this.lastValue = this.values[0];
    this.count -= 1;
    if (this.count > 0) {
      const indices = this.indices;
      const values = this.values;
      const lastIndex = indices[this.count];
      const lastValue = values[this.count];
      let i = 0;
      const len = this.count;
      while (true) {
        const left = (i << 1) + 1;
        if (left >= len) break;
        const right = left + 1;
        let smallest = left;
        if (right < len && values[right] < values[left]) smallest = right;
        if (values[smallest] >= lastValue) break;
        indices[i] = indices[smallest];
        values[i] = values[smallest];
        i = smallest;
      }
      indices[i] = lastIndex;
      values[i] = lastValue;
    }
    return true;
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
 * Extracts a binary silhouette mask (`1` = solid visible paper/tab/dock pixel,
 * `0` = transparent background void) from RGBA pixel data. Returns `null` when
 * the snapshot is either completely solid or completely empty so rectangular
 * captures pay zero extra mask overhead.
 */
export function buildSolidSilhouetteMask(
  rgba: Uint8ClampedArray,
  alphaThreshold: number = 12,
): Uint8Array | null {
  const pixelCount = Math.floor(rgba.length / 4);
  if (pixelCount <= 0) return null;
  const mask = new Uint8Array(pixelCount);
  let solidCount = 0;
  for (let i = 0; i < pixelCount; i += 1) {
    if (rgba[(i << 2) + 3] >= alphaThreshold) {
      mask[i] = 1;
      solidCount += 1;
    }
  }
  if (solidCount === 0 || solidCount === pixelCount) {
    return null;
  }
  return mask;
}

/**
 * Generates a unique 2D anisotropic ignition-time field propagating from
 * the given normalized ignition corner (default bottom-right: 0.96, 0.96).
 *
 * Large grids are solved on a coarse lattice (2× reduced) and bilinearly
 * upsampled: the flame front only needs smooth low/mid-frequency structure,
 * while fine fiber jitter is applied per-pixel in the renderer. This cuts the
 * build cost by ~4×, and builders can be advanced frame-by-frame with
 * `step(budgetMs)` so the burn animation stays at 60fps from the first frame.
 */
export interface PaperBurnFieldBuilder {
  /** Processes up to `budgetMs` milliseconds of work; returns the field once ready. */
  step(budgetMs?: number): PaperBurnField | null;
}

class IncrementalBurnFieldBuilder implements PaperBurnFieldBuilder {
  private readonly intSeed: number;
  private readonly total: number;
  private readonly stepSize: number;
  private readonly cw: number;
  private readonly ch: number;
  private readonly coarseTotal: number;

  private readonly coarseBurnTime: Float32Array;
  private readonly coarseFuel: Float32Array;
  private readonly coarseFiber: Float32Array;
  private readonly speed: Float32Array;
  private readonly visited: Uint8Array;
  private readonly coarseMask: Uint8Array | null;
  private readonly coarsePerimeter: Uint8Array | null;
  private readonly coarseGradX: Float32Array;
  private readonly coarseGradY: Float32Array;
  private readonly heap: MinHeap;

  private burnTime!: Float32Array;
  private fuelNoise!: Float32Array;
  private fiberNoise!: Float32Array;
  private gradX!: Float32Array;
  private gradY!: Float32Array;

  private readonly neighborOffsets = new Int32Array(8);
  private readonly neighborCosts = new Float64Array(8);
  private readonly neighborUpBias = new Float32Array(8);

  private phase: 0 | 1 | 2 | 3 | 4 = 0;
  private noiseY = 0;
  private gradRowY = 1;
  private upsampleY = 0;
  private maxTime = 0;
  private field: PaperBurnField | null = null;

  constructor(
    private readonly width: number,
    private readonly height: number,
    seed: number,
    private readonly originX: number,
    private readonly originY: number,
    solidMask?: Uint8Array | null,
  ) {
    this.intSeed = Math.floor(Math.abs(seed) * 9973) + 13;
    this.total = width * height;
    this.stepSize =
      this.total <= 16000 ? 1 : Math.max(2, Math.ceil(Math.sqrt(this.total / 14000)));
    this.cw = Math.ceil(width / this.stepSize);
    this.ch = Math.ceil(height / this.stepSize);
    this.coarseTotal = this.cw * this.ch;

    this.coarseBurnTime = new Float32Array(this.coarseTotal);
    this.coarseFuel = new Float32Array(this.coarseTotal);
    this.coarseFiber = new Float32Array(this.coarseTotal);
    this.speed = new Float32Array(this.coarseTotal);
    this.visited = new Uint8Array(this.coarseTotal);
    this.coarseGradX = new Float32Array(this.coarseTotal);
    this.coarseGradY = new Float32Array(this.coarseTotal);
    this.coarseBurnTime.fill(Infinity);
    this.heap = new MinHeap(Math.max(64, this.coarseTotal));

    if (solidMask && solidMask.length === this.total) {
      const cMask = new Uint8Array(this.coarseTotal);
      let anySolid = false;
      let allSolid = true;
      if (this.stepSize === 1) {
        for (let i = 0; i < this.coarseTotal; i += 1) {
          const val = solidMask[i] ? 1 : 0;
          cMask[i] = val;
          if (val) anySolid = true;
          else allSolid = false;
        }
      } else {
        for (let cy = 0; cy < this.ch; cy += 1) {
          const py0 = cy * this.stepSize;
          const py1 = Math.min(height, py0 + this.stepSize);
          for (let cx = 0; cx < this.cw; cx += 1) {
            const px0 = cx * this.stepSize;
            const px1 = Math.min(width, px0 + this.stepSize);
            let solid = 0;
            for (let py = py0; py < py1 && !solid; py += 1) {
              const rowOff = py * width;
              for (let px = px0; px < px1; px += 1) {
                if (solidMask[rowOff + px]) {
                  solid = 1;
                  break;
                }
              }
            }
            cMask[cy * this.cw + cx] = solid;
            if (solid) anySolid = true;
            else allSolid = false;
          }
        }
      }

      if (anySolid && !allSolid) {
        const cPerim = new Uint8Array(this.coarseTotal);
        for (let cy = 0; cy < this.ch; cy += 1) {
          for (let cx = 0; cx < this.cw; cx += 1) {
            const idx = cy * this.cw + cx;
            if (!cMask[idx]) continue;
            if (
              cx === 0 ||
              cx === this.cw - 1 ||
              cy === 0 ||
              cy === this.ch - 1 ||
              !cMask[idx - 1] ||
              !cMask[idx + 1] ||
              !cMask[idx - this.cw] ||
              !cMask[idx + this.cw]
            ) {
              cPerim[idx] = 1;
            }
          }
        }
        this.coarseMask = cMask;
        this.coarsePerimeter = cPerim;
      } else {
        this.coarseMask = null;
        this.coarsePerimeter = null;
      }
    } else {
      this.coarseMask = null;
      this.coarsePerimeter = null;
    }
  }

  private computeNoiseRow(y: number): void {
    const { cw, height, width, stepSize, intSeed, coarseFuel, coarseFiber, speed, coarseMask, coarsePerimeter } = this;
    const ny = (y * stepSize) / height;
    for (let x = 0; x < cw; x += 1) {
      const nx = (x * stepSize) / width;
      const idx = y * cw + x;

      // Coarse flame tongues & damp resistance zones
      const macro = fbm2D(nx * 3.8 + 1.3, ny * 4.1 + 2.7, intSeed, 4);
      // Domain-warped ridge turbulence for jagged realistic peninsulas
      const warpX = fbm2D(nx * 6.5, ny * 6.5, intSeed + 71, 3) * 0.45;
      const warpY = fbm2D(nx * 6.5 + 4.1, ny * 6.5 + 1.9, intSeed + 193, 3) * 0.45;
      const meso = fbm2D(nx * 9.5 + warpX, ny * 9.5 + warpY, intSeed + 317, 3);
      // Fine anisotropic cotton paper fibers (slightly wider horizontally)
      const fiber = fbm2D(nx * 24.0, ny * 38.0, intSeed + 613, 2);

      // Edge draft effect: paper burns slightly faster along exposed margins & silhouette contours
      const edgeDist = Math.min(nx, 1 - nx, ny, 1 - ny);
      let edgeBoost = edgeDist < 0.08 ? 1 + (0.08 - edgeDist) * 4.2 : 1;

      const fuel = 0.56 * macro + 0.44 * meso;
      coarseFuel[idx] = fuel;
      coarseFiber[idx] = fiber;

      if (coarseMask && !coarseMask[idx]) {
        // Transparent background gaps remain slowly conductive so detached islands
        // (side bookmark tabs, portrait bottom dock) catch fire seamlessly without stalling
        speed[idx] = 0.22;
        continue;
      }

      if (coarsePerimeter && coarsePerimeter[idx]) {
        edgeBoost = Math.max(edgeBoost, 1.65);
      }

      // High contrast speed creates authentic fingers, coves, and occasional isolated islands
      const rawSpeed = 0.24 + Math.pow(fuel, 1.55) * 1.45 + (fiber - 0.5) * 0.26;
      speed[idx] = Math.max(0.18, rawSpeed) * edgeBoost;
    }
  }

  private initIgnition(): void {
    const { cw, ch, coarseBurnTime, heap, originX, originY, coarseMask } = this;
    let startX = Math.max(0, Math.min(cw - 1, Math.round(originX * (cw - 1))));
    let startY = Math.max(0, Math.min(ch - 1, Math.round(originY * (ch - 1))));
    let startIdx = startY * cw + startX;

    if (coarseMask && !coarseMask[startIdx]) {
      let bestDistSq = Infinity;
      let bestX = startX;
      let bestY = startY;
      for (let cy = 0; cy < ch; cy += 1) {
        const dy = cy - startY;
        const dy2 = dy * dy;
        if (dy2 > bestDistSq) continue;
        const rowOff = cy * cw;
        for (let cx = 0; cx < cw; cx += 1) {
          if (!coarseMask[rowOff + cx]) continue;
          const dx = cx - startX;
          const distSq = dx * dx + dy2;
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            bestX = cx;
            bestY = cy;
          }
        }
      }
      startX = bestX;
      startY = bestY;
      startIdx = startY * cw + startX;
    }

    coarseBurnTime[startIdx] = 0;
    heap.push(startIdx, 0);

    // Subtle secondary hot-spot slightly offset from corner for a fuller ignited ember arc
    const sx2 = Math.max(0, Math.min(cw - 1, startX - Math.round(cw * 0.03)));
    const sy2 = Math.max(0, Math.min(ch - 1, startY - Math.round(ch * 0.015)));
    const idx2 = sy2 * cw + sx2;
    if (idx2 !== startIdx && (!coarseMask || coarseMask[idx2])) {
      coarseBurnTime[idx2] = 0.45;
      heap.push(idx2, 0.45);
    }
  }

  private normalizeCoarse(): void {
    const invMax = this.maxTime > 0 ? 1 / this.maxTime : 1;
    const burnTime = this.coarseBurnTime;
    for (let i = 0; i < this.coarseTotal; i += 1) {
      burnTime[i] = Math.min(1, Math.max(0, burnTime[i] * invMax));
    }
  }

  private computeGradRow(y: number): void {
    const { cw, coarseBurnTime, coarseGradX, coarseGradY } = this;
    for (let x = 1; x < cw - 1; x += 1) {
      const idx = y * cw + x;
      const gx = coarseBurnTime[idx + 1] - coarseBurnTime[idx - 1];
      const gy = coarseBurnTime[idx + cw] - coarseBurnTime[idx - cw];
      const mag = Math.hypot(gx, gy) || 1;
      coarseGradX[idx] = gx / mag;
      coarseGradY[idx] = gy / mag;
    }
  }

  private upsampleRow(y: number): void {
    const {
      width,
      stepSize,
      cw,
      ch,
      coarseBurnTime,
      coarseFuel,
      coarseFiber,
      coarseGradX,
      coarseGradY,
      burnTime,
      fuelNoise,
      fiberNoise,
      gradX,
      gradY,
    } = this;
    const fy = y / stepSize;
    const y0 = Math.min(ch - 1, Math.floor(fy));
    const y1 = Math.min(ch - 1, y0 + 1);
    const ty = fy - y0;
    const wy0 = 1 - ty;
    const wy1 = ty;
    const row0 = y0 * cw;
    const row1 = y1 * cw;
    const outRow = y * width;
    for (let x = 0; x < width; x += 1) {
      const fx = x / stepSize;
      const x0 = Math.min(cw - 1, Math.floor(fx));
      const x1 = Math.min(cw - 1, x0 + 1);
      const tx = fx - x0;
      const w00 = (1 - tx) * wy0;
      const w10 = tx * wy0;
      const w01 = (1 - tx) * wy1;
      const w11 = tx * wy1;
      const i00 = row0 + x0;
      const i10 = row0 + x1;
      const i01 = row1 + x0;
      const i11 = row1 + x1;
      const out = outRow + x;
      burnTime[out] =
        coarseBurnTime[i00] * w00 +
        coarseBurnTime[i10] * w10 +
        coarseBurnTime[i01] * w01 +
        coarseBurnTime[i11] * w11;
      fuelNoise[out] =
        coarseFuel[i00] * w00 + coarseFuel[i10] * w10 + coarseFuel[i01] * w01 + coarseFuel[i11] * w11;
      fiberNoise[out] =
        coarseFiber[i00] * w00 +
        coarseFiber[i10] * w10 +
        coarseFiber[i01] * w01 +
        coarseFiber[i11] * w11;
      gradX[out] =
        coarseGradX[i00] * w00 + coarseGradX[i10] * w10 + coarseGradX[i01] * w01 + coarseGradX[i11] * w11;
      gradY[out] =
        coarseGradY[i00] * w00 + coarseGradY[i10] * w10 + coarseGradY[i01] * w01 + coarseGradY[i11] * w11;
    }
  }

  private finalize(): PaperBurnField {
    this.field = {
      width: this.width,
      height: this.height,
      burnTime: this.burnTime,
      fuelNoise: this.fuelNoise,
      fiberNoise: this.fiberNoise,
      gradX: this.gradX,
      gradY: this.gradY,
      originX: this.originX,
      originY: this.originY,
      seed: this.intSeed,
    };
    this.phase = 4;
    return this.field;
  }

  step(budgetMs: number = Infinity): PaperBurnField | null {
    if (this.field) return this.field;
    const unlimited = budgetMs === Infinity;
    const deadline = unlimited ? Infinity : performance.now() + budgetMs;
    const overBudget = () => !unlimited && performance.now() >= deadline;

    // Phase 0: heterogeneous fuel density, fibers and regional burn speeds
    while (this.phase === 0) {
      this.computeNoiseRow(this.noiseY);
      this.noiseY += 1;
      if (this.noiseY >= this.ch) {
        this.initIgnition();
        this.phase = 1;
        break;
      }
      if (overBudget()) return null;
    }

    // Phase 1: Dijkstra / fast-marching ignition arrival times on the coarse lattice
    if (this.phase === 1 && this.heap.size > 0) {
      const { heap, visited, cw, ch, speed, coarseBurnTime, neighborOffsets, neighborCosts, neighborUpBias } = this;
      let pops = 0;
      while (heap.pop()) {
        const currIdx = heap.lastIndex;
        const currT = heap.lastValue;
        pops += 1;
        if (visited[currIdx]) {
          if ((pops & 1023) === 0 && overBudget()) return null;
          continue;
        }
        visited[currIdx] = 1;
        if (currT > this.maxTime) this.maxTime = currT;

        const cx = currIdx % cw;
        const cy = (currIdx - cx) / cw;

        // Cache the 8 neighbor metadata once per popped cell
        let neighborCount = 0;
        for (let k = 0; k < NEIGHBORS.length; k += 1) {
          const [dx, dy, dist] = NEIGHBORS[k];
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= cw || ny < 0 || ny >= ch) continue;
          neighborOffsets[neighborCount] = currIdx + dy * cw + dx;
          neighborCosts[neighborCount] = dist;
          neighborUpBias[neighborCount] = dy < 0 ? 0.78 : dy > 0 ? 1.18 : 0.96;
          neighborCount += 1;
        }

        const currSpeed = speed[currIdx];
        for (let k = 0; k < neighborCount; k += 1) {
          const nIdx = neighborOffsets[k];
          if (visited[nIdx]) continue;
          const avgSpeed = 0.5 * (currSpeed + speed[nIdx]);
          const nextT = currT + (neighborCosts[k] * neighborUpBias[k]) / avgSpeed;
          if (nextT < coarseBurnTime[nIdx]) {
            coarseBurnTime[nIdx] = nextT;
            heap.push(nIdx, nextT);
          }
        }
        if ((pops & 1023) === 0 && overBudget()) return null;
      }
    }
    if (this.phase === 1) {
      this.normalizeCoarse();
      this.phase = 2;
      this.gradRowY = 1;
    }

    // Phase 2: local travel gradient for shadow offset & flame orientation
    if (this.phase === 2) {
      while (this.gradRowY < this.ch - 1) {
        this.computeGradRow(this.gradRowY);
        this.gradRowY += 1;
        if (overBudget()) return null;
      }
      if (this.stepSize === 1) {
        this.burnTime = this.coarseBurnTime;
        this.fuelNoise = this.coarseFuel;
        this.fiberNoise = this.coarseFiber;
        this.gradX = this.coarseGradX;
        this.gradY = this.coarseGradY;
        return this.finalize();
      }
      this.burnTime = new Float32Array(this.total);
      this.fuelNoise = new Float32Array(this.total);
      this.fiberNoise = new Float32Array(this.total);
      this.gradX = new Float32Array(this.total);
      this.gradY = new Float32Array(this.total);
      this.phase = 3;
      this.upsampleY = 0;
    }

    // Phase 3: bilinear upsample of all fields to full resolution
    if (this.phase === 3) {
      while (this.upsampleY < this.height) {
        this.upsampleRow(this.upsampleY);
        this.upsampleY += 1;
        if ((this.upsampleY & 7) === 0 && overBudget()) return null;
      }
      return this.finalize();
    }

    return this.field;
  }
}

export function createPaperBurnFieldBuilder(
  width: number,
  height: number,
  seed: number,
  originX: number = 0.96,
  originY: number = 0.96,
  solidMask?: Uint8Array | null,
): PaperBurnFieldBuilder {
  return new IncrementalBurnFieldBuilder(width, height, seed, originX, originY, solidMask);
}

export function createPaperBurnField(
  width: number,
  height: number,
  seed: number,
  originX: number = 0.96,
  originY: number = 0.96,
  solidMask?: Uint8Array | null,
): PaperBurnField {
  const builder = new IncrementalBurnFieldBuilder(width, height, seed, originX, originY, solidMask);
  const field = builder.step(Infinity);
  if (field) return field;
  // Defensive: an unlimited step always completes, but keep draining if interrupted
  let next = builder.step(Number.MAX_SAFE_INTEGER);
  while (!next) {
    next = builder.step(Number.MAX_SAFE_INTEGER);
  }
  return next;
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
