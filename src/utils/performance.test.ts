import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectBatteryPerformanceReason,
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
    'power-save',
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

test('detectBatteryPerformanceReason triggers only when unplugged and at or below 20%', () => {
  assert.equal(detectBatteryPerformanceReason({ level: 0.2, charging: false }), 'low-battery');
  assert.equal(detectBatteryPerformanceReason({ level: 0.12, charging: false }), 'low-battery');
  assert.equal(detectBatteryPerformanceReason({ level: 0.21, charging: false }), null);
  assert.equal(detectBatteryPerformanceReason({ level: 0.15, charging: true }), null);
  assert.equal(detectBatteryPerformanceReason({ level: undefined, charging: false }), null);
  assert.equal(detectBatteryPerformanceReason(null), null);
});

test('getPerformanceAutoNoticeMessage distinguishes all reduced-motion triggers', () => {
  assert.equal(
    getPerformanceAutoNoticeMessage('reduced-motion'),
    '检测到系统已开启减弱动态效果，已自动开启精简动效',
  );
  assert.equal(
    getPerformanceAutoNoticeMessage('low-battery'),
    '检测到设备电量偏低（≤20%），已自动开启精简动效',
  );
  assert.equal(
    getPerformanceAutoNoticeMessage('power-save'),
    '检测到省电或省流量状态，已自动开启精简动效',
  );
  assert.equal(
    getPerformanceAutoNoticeMessage('low-hardware'),
    '检测到设备负载较高，已自动开启精简动效',
  );
  assert.equal(
    getPerformanceAutoNoticeMessage('low-fps'),
    '检测到设备负载较高，已自动开启精简动效',
  );
});
