import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRadialFeatherAlpha,
  getKeepsakeQuestionDisplay,
  getKeepsakeQuestionLabel,
  parsePlateScaleFactor,
} from './keepsakeCanvas';

test('getKeepsakeQuestionLabel and getKeepsakeQuestionDisplay enforce unified 静默之问 copy', () => {
  assert.equal(getKeepsakeQuestionLabel(), '所问');
  assert.equal(
    getKeepsakeQuestionDisplay({ isSilentQuestion: true, question: '心中默念之问' }),
    '静默之问',
  );
  assert.equal(
    getKeepsakeQuestionDisplay({ isSilentQuestion: false, question: '明天会放晴吗？' }),
    '明天会放晴吗？',
  );
});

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

test('computeTimelineLayout computes non-overlapping chronological entries and adapts export scale', async () => {
  const { computeTimelineLayout } = await import('./keepsakeCanvas');
  const { ORACLE_ANSWERS } = await import('../data/answers');
  const { createReadingRecord } = await import('./oracle');

  const r1 = {
    ...createReadingRecord(ORACLE_ANSWERS[0], '我该出发了吗？', false, 1700000000000),
    note: '清晨有风',
  };
  const r2 = createReadingRecord(ORACLE_ANSWERS[1], '我该出发了吗？', false, 1700005000000);

  const layout = computeTimelineLayout({
    question: '我该出发了吗？',
    series: [r1, r2],
    hideQuestion: false,
    measureQuestion: (t) => [t],
    measureAnswer: (t) => [t],
    measureNote: (t) => [t],
  });

  assert.equal(layout.width, 720);
  assert.equal(layout.scale, 3);
  assert.equal(layout.entries.length, 2);
  assert.equal(layout.entries[0].noteLines.length, 0);
  assert.ok(layout.entries[1].yTop >= layout.entries[0].yTop + layout.entries[0].height);
  assert.ok(layout.footerTopY > layout.entries[1].yTop);
  assert.equal(layout.qLines.length, 1);

  const withNoteLayout = computeTimelineLayout({
    question: '我该出发了吗？',
    series: [r1, r2],
    hideQuestion: false,
    showNote: true,
    measureQuestion: (t) => [t],
    measureAnswer: (t) => [t],
    measureNote: (t) => [t],
  });
  assert.equal(withNoteLayout.entries[0].noteLines.length, 1);
  assert.ok(withNoteLayout.entries[0].height > layout.entries[0].height);

  const hiddenQ = computeTimelineLayout({
    question: '我该出发了吗？',
    series: [r1, r2],
    hideQuestion: true,
    measureQuestion: (t) => [t],
    measureAnswer: (t) => [t],
    measureNote: (t) => [t],
  });
  assert.equal(hiddenQ.qLines.length, 0);

  // Many entries automatically step bitmap scale down from 3 to 2 to avoid massive PNG dimensions
  const many = Array.from({ length: 28 }, (_, idx) =>
    createReadingRecord(
      ORACLE_ANSWERS[idx % ORACLE_ANSWERS.length],
      '长序列测试',
      false,
      1700000000000 + idx * 1000,
    ),
  );
  const tall = computeTimelineLayout({
    question: '长序列测试',
    series: many,
    hideQuestion: false,
    measureQuestion: (t) => [t],
    measureAnswer: (t) => [t],
    measureNote: (t) => [t],
  });
  assert.ok(tall.height * 3 > 7600);
  assert.equal(tall.scale, 2);
});
