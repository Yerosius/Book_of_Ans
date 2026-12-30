import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectStaticPerformanceReason,
  evaluateFrameTimings,
  getPerformanceAutoNoticeMessage,
} from './performance';

test('detectStaticPerformanceReason prioritizes reduced-motion and catches low hardware signals', () => {
  assert.equal(
    detectStaticPerformanceReason({
      prefersReducedMotion: true,
      hardwareConcurrency: 16,
      deviceMemory: 16,
    }),
    'reduced-motion',
  );

  assert.equal(
    detectStaticPerformanceReason({
      prefersReducedMotion: false,
      hardwareConcurrency: 2,
      deviceMemory: 8,
    }),
    'low-hardware',
  );

  assert.equal(
    detectStaticPerformanceReason({
      prefersReducedMotion: false,
      hardwareConcurrency: 8,
      deviceMemory: 2,
    }),
    'low-hardware',
  );

  assert.equal(
    detectStaticPerformanceReason({
      prefersReducedMotion: false,
      saveData: true,
    }),
    'low-hardware',
  );

  // Undefined hints (e.g., Firefox/Safari omitting deviceMemory) must not false-positive
  assert.equal(
    detectStaticPerformanceReason({
      prefersReducedMotion: false,
      hardwareConcurrency: undefined,
      deviceMemory: undefined,
      saveData: false,
    }),
    null,
  );

  assert.equal(
    detectStaticPerformanceReason({
      prefersReducedMotion: false,
      hardwareConcurrency: 8,
      deviceMemory: 8,
      saveData: false,
    }),
    null,
  );
});

test('evaluateFrameTimings ignores GC spikes and 30Hz screens while catching sustained lag', () => {
  // Healthy 60Hz frames with one GC hiccup
  const healthy = [16.6, 16.7, 16.8, 16.5, 420, 16.7, 16.6, 16.9, 16.7, 16.6, 16.7, 16.8];
  assert.equal(evaluateFrameTimings(healthy).slow, false);

  // Normal 30Hz low-power display should NOT trigger false positive
  const thirtyHz = Array.from({ length: 14 }, () => 33.3);
  assert.equal(evaluateFrameTimings(thirtyHz).slow, false);

  // Sustained sluggish rendering (< 25 FPS) triggers performance mode
  const sluggish = [44, 48, 52, 41, 46, 39, 55, 43, 47, 45, 50, 42];
  const res = evaluateFrameTimings(sluggish);
  assert.equal(res.slow, true);
  assert.ok(res.medianMs >= 40);

  // Too few valid samples returns false safely
  assert.equal(evaluateFrameTimings([80, 90, 85]).slow, false);
});

test('getPerformanceAutoNoticeMessage distinguishes reduced-motion and weak hardware', () => {
  assert.equal(
    getPerformanceAutoNoticeMessage('reduced-motion'),
    '检测到系统已开启减弱动态效果，已自动开启性能模式',
  );
  assert.equal(
    getPerformanceAutoNoticeMessage('low-hardware'),
    '检测到设备性能较弱，已自动开启性能模式',
  );
  assert.equal(
    getPerformanceAutoNoticeMessage('low-fps'),
    '检测到设备性能较弱，已自动开启性能模式',
  );
});
