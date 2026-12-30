import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPageStackShadow,
  computeBookGeometry,
  computeFlipPlan,
  computeIntermediatePages,
  computeReadingProgressPercent,
  COVER_ANIM_MS,
  isAnswerBookPage,
  resolveVirtualPage,
} from './bookPhysics';

test('computeBookGeometry shifts thickness proportionally from front to back', () => {
  const early = computeBookGeometry(7);
  const middle = computeBookGeometry(180);
  const late = computeBookGeometry(354);

  assert.ok(early.leftStackPx < early.rightStackPx);
  assert.ok(late.leftStackPx > late.rightStackPx);
  assert.ok(Math.abs(middle.leftStackPx - middle.rightStackPx) <= 2);
});

test('computeFlipPlan chooses direction and scales leaf count by page distance', () => {
  const shortForward = computeFlipPlan(10, 22);
  const longForward = computeFlipPlan(7, 354);
  const backward = computeFlipPlan(300, 45);

  assert.equal(shortForward.direction, 'forward');
  assert.equal(longForward.direction, 'forward');
  assert.equal(backward.direction, 'backward');
  assert.ok(longForward.leafCount > shortForward.leafCount);
  assert.ok(longForward.durationMs > shortForward.durationMs);

  const fromCover = computeFlipPlan(1, 310, true);
  assert.equal(fromCover.direction, 'forward');
  assert.equal(fromCover.durationMs, COVER_ANIM_MS);
});

test('computeIntermediatePages interpolates pages between start and end', () => {
  const forward = computeIntermediatePages(10, 210, 3);
  assert.equal(forward.length, 3);
  assert.ok(forward[0] > 10 && forward[0] < forward[1] && forward[1] < forward[2] && forward[2] < 210);

  const backward = computeIntermediatePages(300, 60, 2);
  assert.equal(backward.length, 2);
  assert.ok(backward[0] < 300 && backward[0] > backward[1] && backward[1] > 60);
});

test('resolveVirtualPage maps inner spreads and answer pages to expected positions', () => {
  assert.ok(resolveVirtualPage('index', null) < 7);
  assert.ok(resolveVirtualPage('history', null) > 354);
  assert.ok(resolveVirtualPage('about', null) > resolveVirtualPage('history', null));
  assert.equal(resolveVirtualPage('answer', 44), 44);
  assert.equal(resolveVirtualPage('answer', 0), 180);
});

test('buildPageStackShadow formats multi-layer shadows matching side sign', () => {
  const left = buildPageStackShadow('left', 16);
  const right = buildPageStackShadow('right', 16);
  assert.match(left, /^-\d+px/);
  assert.match(right, /^\d+px/);
});

test('computeReadingProgressPercent returns exact 0..100 for answer pages and null for utility spreads', () => {
  assert.equal(isAnswerBookPage(6), false);
  assert.equal(isAnswerBookPage(7), true);
  assert.equal(isAnswerBookPage(354), true);
  assert.equal(isAnswerBookPage(355), false);
  assert.equal(isAnswerBookPage(356), false);
  assert.equal(computeReadingProgressPercent(7), 0);
  assert.equal(computeReadingProgressPercent(354), 100);
  assert.equal(computeReadingProgressPercent(180), 50);
  assert.equal(computeReadingProgressPercent(6), null);
  assert.equal(computeReadingProgressPercent(355), null);
  assert.equal(computeReadingProgressPercent(356), null);
  assert.equal(computeReadingProgressPercent(null), null);
});
