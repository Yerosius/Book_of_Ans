import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampPanOffset,
  clampZoom,
  formatZoomPercent,
  MAX_PREVIEW_ZOOM,
  MIN_PREVIEW_ZOOM,
  stepZoom,
  zoomPanAroundPoint,
} from './previewZoom';

test('clampZoom bounds invalid and extreme values cleanly', () => {
  assert.equal(clampZoom(0.2), MIN_PREVIEW_ZOOM);
  assert.equal(clampZoom(99), MAX_PREVIEW_ZOOM);
  assert.equal(clampZoom(Number.NaN), MIN_PREVIEW_ZOOM);
  assert.equal(clampZoom(1.756), 1.76);
});

test('stepZoom increments and decrements within allowed range', () => {
  assert.equal(stepZoom(1, -1), 1);
  assert.equal(stepZoom(1, 1), 1.5);
  assert.equal(stepZoom(3.5, 1), 4);
  assert.equal(stepZoom(4, 1), 4);
  assert.equal(stepZoom(2, -1), 1.5);
});

test('formatZoomPercent formats rounded percentages', () => {
  assert.equal(formatZoomPercent(1), '100%');
  assert.equal(formatZoomPercent(1.5), '150%');
  assert.equal(formatZoomPercent(2.334), '233%');
});

test('clampPanOffset resets to origin at 1x and bounds zoomed overflow', () => {
  assert.deepEqual(clampPanOffset({ x: 120, y: -80 }, 1, 600, 800, 1000, 800), { x: 0, y: 0 });
  // At 2x, 600x800 becomes 1200x1600 inside 1000x800 viewport -> maxX=100, maxY=400
  assert.deepEqual(clampPanOffset({ x: 250, y: -500 }, 2, 600, 800, 1000, 800), {
    x: 100,
    y: -400,
  });
  // Axis that still fits stays centered at 0
  assert.deepEqual(clampPanOffset({ x: 80, y: 50 }, 1.5, 500, 800, 1000, 800), {
    x: 0,
    y: 50,
  });
});

test('zoomPanAroundPoint anchors the focal point and resets cleanly to 1x', () => {
  // Zooming in 1x -> 2x around (50, 100) shifts pan opposite by (-50, -100), clamped
  const zoomed = zoomPanAroundPoint({ x: 0, y: 0 }, 1, 2, { x: 50, y: 100 }, 600, 800, 800, 700);
  assert.deepEqual(zoomed, { x: -50, y: -100 });

  // Returning to 1x resets pan completely
  assert.deepEqual(
    zoomPanAroundPoint(zoomed, 2, 1, { x: 50, y: 100 }, 600, 800, 800, 700),
    { x: 0, y: 0 },
  );
});
