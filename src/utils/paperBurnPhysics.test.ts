import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSolidSilhouetteMask,
  createPaperBurnField,
  createPaperBurnFieldBuilder,
  mapIgnitionProgress,
  sampleCurlWind,
  stepBurnAtmosphere,
  type SmokePuff,
} from './paperBurnPhysics';

test('createPaperBurnField ignites at bottom-right and completes normalized propagation across entire grid', () => {
  const field = createPaperBurnField(48, 60, 42.5, 0.96, 0.96);
  const startIdx = Math.round(0.96 * 59) * 48 + Math.round(0.96 * 47);
  const farCornerIdx = 0;

  assert.equal(field.burnTime[startIdx], 0);
  assert.ok(field.burnTime[farCornerIdx] > 0.7, 'Top-left corner should ignite near the end');
  assert.ok(field.burnTime.every((v) => v >= 0 && v <= 1 && Number.isFinite(v)));
});

test('createPaperBurnField generates distinct combustion trajectories for different seeds', () => {
  const a = createPaperBurnField(40, 50, 1.23);
  const b = createPaperBurnField(40, 50, 99.87);

  let diffSum = 0;
  for (let i = 0; i < a.burnTime.length; i += 1) {
    diffSum += Math.abs(a.burnTime[i] - b.burnTime[i]);
  }
  const avgDiff = diffSum / a.burnTime.length;
  assert.ok(avgDiff > 0.02, `Expected unique burn paths per seed, got avgDiff=${avgDiff}`);
});

test('buildSolidSilhouetteMask and masked createPaperBurnField snap ignition onto solid silhouette pixels', () => {
  const w = 32;
  const h = 32;
  const rgba = new Uint8ClampedArray(w * h * 4);
  // Paint an off-center book block + protruding tab + small detached dock island
  for (let y = 6; y < 22; y += 1) {
    for (let x = 6; x < 24; x += 1) {
      rgba[(y * w + x) * 4 + 3] = 255;
    }
  }
  for (let y = 25; y < 28; y += 1) {
    for (let x = 11; x < 19; x += 1) {
      rgba[(y * w + x) * 4 + 3] = 255;
    }
  }

  const mask = buildSolidSilhouetteMask(rgba, 12);
  assert.ok(mask !== null);
  assert.equal(mask[0], 0);
  assert.equal(mask[10 * w + 10], 1);

  // Origin placed intentionally in transparent void (0, 0) snaps onto closest solid corner (6, 6)
  const field = createPaperBurnField(w, h, 19, 0, 0, mask);
  assert.equal(field.burnTime[6 * w + 6], 0);

  // Detached bottom dock island is reachable and finite within [0, 1]
  const dockTime = field.burnTime[26 * w + 15];
  assert.ok(Number.isFinite(dockTime) && dockTime > 0 && dockTime <= 1);
});

test('mapIgnitionProgress is monotonic and stays bounded [0, 1]', () => {
  let prev = 0;
  for (let i = 0; i <= 20; i += 1) {
    const val = mapIgnitionProgress(i / 20);
    assert.ok(val >= prev && val <= 1);
    prev = val;
  }
  assert.equal(mapIgnitionProgress(0), 0);
  assert.equal(mapIgnitionProgress(1), 1);
});

test('curl-noise smoke advection lifts puffs upward and expands them over time', () => {
  const wind = sampleCurlWind(120, 180, 1.2, 77);
  assert.ok(Number.isFinite(wind.ux) && Number.isFinite(wind.uy));

  const smoke: SmokePuff = {
    kind: 'smoke',
    x: 150,
    y: 220,
    vx: 0,
    vy: -20,
    radius: 8,
    maxRadius: 42,
    age: 0,
    life: 1.5,
    alpha: 0.2,
    shade: 0.5,
    rot: 0,
    vrot: 0.2,
    seed: 1,
  };
  const particles = [smoke];
  for (let i = 0; i < 20; i += 1) {
    stepBurnAtmosphere(particles, 0.03, i * 0.03, 77);
  }
  assert.ok(smoke.y < 205, 'Buoyant smoke should rise upward');
  assert.ok(smoke.radius > 14, 'Smoke puff should expand as it mixes with air');
});

test('createPaperBurnFieldBuilder yields identical fields to the synchronous builder across time-sliced steps', () => {
  // 300x200 = 60k cells > 40k triggers the coarse-grid + bilinear upsample path.
  const width = 300;
  const height = 200;
  const seed = 42.5;
  const reference = createPaperBurnField(width, height, seed, 0.96, 0.96);

  const builder = createPaperBurnFieldBuilder(width, height, seed, 0.96, 0.96);
  let slices = 0;
  let field = builder.step(0.05);
  while (!field) {
    slices += 1;
    field = builder.step(0.05);
    assert.ok(slices < 2000, 'Time-sliced builder should eventually finish');
  }
  assert.ok(slices >= 1, 'A tiny budget should split the build across frames');
  assert.equal(field.width, width);
  assert.equal(field.height, height);
  assert.equal(field.seed, reference.seed);
  assert.deepEqual(field.burnTime, reference.burnTime);
  assert.deepEqual(field.fuelNoise, reference.fuelNoise);
  assert.deepEqual(field.fiberNoise, reference.fiberNoise);
  assert.deepEqual(field.gradX, reference.gradX);
  assert.deepEqual(field.gradY, reference.gradY);
});

test('createPaperBurnFieldBuilder returns the exact same field on repeated step calls after completion', () => {
  const builder = createPaperBurnFieldBuilder(96, 72, 7.25);
  let field = builder.step(Infinity);
  while (!field) field = builder.step(Infinity);
  assert.equal(builder.step(16), field);
  assert.equal(builder.step(Infinity), field);
  assert.ok(field.burnTime.every((v) => v >= 0 && v <= 1 && Number.isFinite(v)));
});
