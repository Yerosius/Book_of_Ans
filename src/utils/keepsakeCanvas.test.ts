import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRadialFeatherAlpha,
  parsePlateScaleFactor,
} from './keepsakeCanvas';

test('parsePlateScaleFactor extracts numeric Tailwind arbitrary scale safely', () => {
  assert.equal(parsePlateScaleFactor('scale-[1.48]'), 1.48);
  assert.equal(parsePlateScaleFactor('scale-[1.78] extra-class'), 1.78);
  assert.equal(parsePlateScaleFactor('invalid'), 1.38);
});

test('computeRadialFeatherAlpha stays opaque at core and tapers smoothly to zero at rim', () => {
  assert.equal(computeRadialFeatherAlpha(0), 1);
  assert.equal(computeRadialFeatherAlpha(0.46), 1);
  const mid = computeRadialFeatherAlpha(0.74);
  assert.ok(mid > 0.65 && mid < 0.72);
  const nearEdge = computeRadialFeatherAlpha(0.9);
  assert.ok(nearEdge > 0 && nearEdge < mid);
  assert.equal(computeRadialFeatherAlpha(0.98), 0);
  assert.equal(computeRadialFeatherAlpha(1.2), 0);
});
