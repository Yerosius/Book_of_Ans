import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceCandleCycle,
  computeBurnDurationSec,
  computeCandleProjection,
  createCandleCycle,
  MAX_INIT_HEIGHT_RATIO,
  MIN_INIT_HEIGHT_RATIO,
  sampleCandleFlame,
  sampleInitialCandleHeight,
} from './candlePhysics';

test('sampleInitialCandleHeight stays bounded and scales burn duration proportionally', () => {
  const low = sampleInitialCandleHeight(() => 0);
  const mid = sampleInitialCandleHeight(() => 0.5);
  const high = sampleInitialCandleHeight(() => 1);

  assert.equal(low, MIN_INIT_HEIGHT_RATIO);
  assert.equal(high, MAX_INIT_HEIGHT_RATIO);
  assert.ok(mid > low && mid < high);

  const durLow = computeBurnDurationSec(low, 100);
  const durHigh = computeBurnDurationSec(high, 100);
  assert.ok(durLow < durHigh);
  assert.equal(durHigh, 100);
});

test('candle burns shorter over time and decreases light elevation angle', () => {
  const fresh = computeCandleProjection({
    elapsedSec: 0,
    burnDurationSec: 90,
    timeSec: 10,
    initialHeightRatio: 1,
    reducedMotion: true,
  });
  const halfBurned = computeCandleProjection({
    elapsedSec: 45,
    burnDurationSec: 90,
    timeSec: 10,
    initialHeightRatio: 1,
    reducedMotion: true,
  });
  const stub = computeCandleProjection({
    elapsedSec: 90,
    burnDurationSec: 90,
    timeSec: 10,
    initialHeightRatio: 1,
    reducedMotion: true,
  });

  assert.equal(fresh.burnProgress, 0);
  assert.equal(fresh.heightRatio, 1);
  assert.equal(stub.burnProgress, 1);
  assert.ok(halfBurned.heightRatio < fresh.heightRatio);
  assert.ok(stub.heightRatio < halfBurned.heightRatio);
  assert.ok(stub.elevationDeg < halfBurned.elevationDeg);
  assert.ok(halfBurned.elevationDeg < fresh.elevationDeg);
});

test('shorter initial or burned candle casts longer grazing-angle book shadow and tightens light reach', () => {
  const tallFresh = computeCandleProjection({
    elapsedSec: 0,
    burnDurationSec: 90,
    timeSec: 5,
    initialHeightRatio: 0.98,
    reducedMotion: true,
  });
  const shortFresh = computeCandleProjection({
    elapsedSec: 0,
    burnDurationSec: 55,
    timeSec: 5,
    initialHeightRatio: 0.56,
    reducedMotion: true,
  });
  const stub = computeCandleProjection({
    elapsedSec: 90,
    burnDurationSec: 90,
    timeSec: 5,
    initialHeightRatio: 0.98,
    reducedMotion: true,
  });

  assert.ok(shortFresh.elevationDeg < tallFresh.elevationDeg);
  assert.ok(shortFresh.shadowLengthPx > tallFresh.shadowLengthPx);
  assert.ok(stub.shadowLengthPx > tallFresh.shadowLengthPx * 2.5);
  assert.ok(stub.shadowDx > tallFresh.shadowDx);
  assert.ok(stub.shadowDy > tallFresh.shadowDy);
  assert.ok(stub.lightReachScale < tallFresh.lightReachScale);
  assert.ok(stub.shadowScale > tallFresh.shadowScale);
});

test('advanceCandleCycle auto-resets exhausted candle with newly sampled random height', () => {
  let seq = 0;
  const values = [0.1, 0.9];
  const mockRng = () => values[seq++ % values.length];

  const first = createCandleCycle(1000, mockRng, 100, 0);
  assert.equal(first.cycleIndex, 0);
  assert.ok(first.initialHeightRatio < 0.65);

  const mid = advanceCandleCycle(first, 1000 + first.burnDurationSec * 500, mockRng, 100);
  assert.equal(mid.cycleIndex, 0);
  assert.equal(mid.startedAtMs, first.startedAtMs);

  const resetAtMs = 1000 + first.burnDurationSec * 1000 + 50;
  const next = advanceCandleCycle(first, resetAtMs, mockRng, 100);
  assert.equal(next.cycleIndex, 1);
  assert.equal(next.startedAtMs, resetAtMs);
  assert.ok(next.initialHeightRatio > 0.9);
  assert.ok(next.burnDurationSec > first.burnDurationSec);
});

test('sampleCandleFlame produces organic draft sway for off-screen light and freezes safely under reducedMotion', () => {
  const samples = [0.2, 0.9, 1.8, 3.1, 4.7, 6.4].map((t) => sampleCandleFlame(t, 0.7, false));
  const sways = samples.map((s) => s.swayDeg);
  const draftXs = samples.map((s) => s.draftOffsetX);
  assert.ok(Math.max(...sways) - Math.min(...sways) > 4);
  assert.ok(Math.max(...draftXs) - Math.min(...draftXs) > 10);

  for (const s of samples) {
    assert.ok(s.scaleX >= 0.85 && s.scaleX <= 1.15);
    assert.ok(s.scaleY >= 0.8 && s.scaleY <= 1.25);
    assert.ok(s.intensity >= 0.7 && s.intensity <= 1.25);
  }

  const staticFlame = sampleCandleFlame(3.14, 0.5, true);
  assert.equal(staticFlame.swayDeg, 0);
  assert.equal(staticFlame.jitterX, 0);
  assert.equal(staticFlame.jitterY, 0);
  assert.equal(staticFlame.draftOffsetX, 0);
  assert.equal(staticFlame.draftOffsetY, 0);
});
