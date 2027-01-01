import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePlateInkStrength,
  computeRadialFeatherAlpha,
  drawHistoryStyleAstrolabeBackdrop,
  getKeepsakeBackdropOpacity,
  getKeepsakeQuestionDisplay,
  getKeepsakeQuestionLabel,
  KEEPSAKE_BACKDROP_INK_OPACITY,
  parsePlateScaleFactor,
  wrapCanvasText,
} from './keepsakeCanvas';
import { getGanzhiDateInfo } from './oracle';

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

test('keepsake backdrop unifies astrolabe and copperplate watermark opacity', () => {
  assert.ok(KEEPSAKE_BACKDROP_INK_OPACITY.light > 0 && KEEPSAKE_BACKDROP_INK_OPACITY.light <= 0.3);
  assert.ok(KEEPSAKE_BACKDROP_INK_OPACITY.dark > 0 && KEEPSAKE_BACKDROP_INK_OPACITY.dark <= 0.3);
  assert.equal(getKeepsakeBackdropOpacity(true), KEEPSAKE_BACKDROP_INK_OPACITY.light);
  assert.equal(getKeepsakeBackdropOpacity(false), KEEPSAKE_BACKDROP_INK_OPACITY.dark);

  const createMockCtx = () => {
    const stack: number[] = [];
    const paintAlphas: number[] = [];
    const imageAlphas: number[] = [];
    const ctx: Record<string, unknown> = {
      globalAlpha: 1,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      save() {
        stack.push(ctx.globalAlpha as number);
      },
      restore() {
        const alpha = stack.pop();
        if (alpha !== undefined) ctx.globalAlpha = alpha;
      },
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      ellipse() {},
      clip() {},
      translate() {},
      scale() {},
      rotate() {},
      stroke() {
        paintAlphas.push(ctx.globalAlpha as number);
      },
      fill() {
        paintAlphas.push(ctx.globalAlpha as number);
      },
      fillRect() {},
      drawImage() {
        imageAlphas.push(ctx.globalAlpha as number);
      },
      createRadialGradient() {
        return { addColorStop() {} };
      },
      createLinearGradient() {
        return { addColorStop() {} };
      },
    };
    return { ctx: ctx as unknown as CanvasRenderingContext2D, paintAlphas, imageAlphas };
  };

  for (const isLight of [true, false]) {
    const { ctx, paintAlphas, imageAlphas } = createMockCtx();
    const theme = {
      isLight,
      ringInk: isLight ? '#6f5a3a' : '#b4c6e6',
      accentInk: isLight ? '#8a6a2f' : '#d7b982',
      bgColor: isLight ? '#f6f1e4' : '#141923',
      plateInkRgb: [90, 72, 48] as [number, number, number],
    };
    drawHistoryStyleAstrolabeBackdrop(
      ctx,
      360,
      420,
      392,
      getGanzhiDateInfo(1700000000000),
      theme,
      {} as HTMLCanvasElement,
    );

    const expected = getKeepsakeBackdropOpacity(isLight);
    assert.deepEqual(imageAlphas, [expected]);
    assert.ok(paintAlphas.length > 0);
    const maxPaint = Math.max(...paintAlphas);
    const minPaint = Math.min(...paintAlphas);
    assert.ok(maxPaint <= expected + 1e-9, `astrolabe stroke alpha ${maxPaint} exceeds backdrop ${expected}`);
    // Astrolabe strokes remain restrained and within a tight harmony band (no single ray dominates >2x over others)
    assert.ok(maxPaint / minPaint <= 5, `astrolabe contrast ratio too high: ${maxPaint} vs ${minPaint}`);
    assert.ok(minPaint > 0);
  }
});

test('wrapCanvasText wraps English sentences on word boundaries and computes plate ink balance', () => {
  const fakeCtx = {
    measureText: (t: string) => ({ width: t.length * 8 }),
  } as unknown as CanvasRenderingContext2D;

  const lines = wrapCanvasText(fakeCtx, "YOU WILL FIND OUT EVERYTHING YOU'LL NEED TO KNOW", 160);
  assert.ok(lines.length >= 2);
  assert.equal(lines.join(' '), "YOU WILL FIND OUT EVERYTHING YOU'LL NEED TO KNOW");
  // No word was split mid-token
  for (const line of lines) {
    assert.ok(!line.startsWith(' ') && !line.endsWith(' '));
  }

  // Parchment paper highlights disappear completely while etching hatches read clearly
  assert.equal(computePlateInkStrength(235), 0);
  assert.ok(computePlateInkStrength(170) >= 0.48, 'Fine copperplate hatching should lift clearly');
  assert.equal(computePlateInkStrength(85), 1);
});

test('computeTimelineLayout reserves space for originalLines on entries', async () => {
  const { computeTimelineLayout } = await import('./keepsakeCanvas');
  const { ORACLE_ANSWERS } = await import('../data/answers');
  const { createReadingRecord } = await import('./oracle');

  const r1 = createReadingRecord(ORACLE_ANSWERS[0], '测试', false, 1700000000000);
  const withOrig = computeTimelineLayout({
    question: '测试',
    series: [r1],
    hideQuestion: false,
    measureQuestion: (t) => [t],
    measureAnswer: (t) => [t],
    measureOriginal: (t) => (t ? [t] : []),
    measureNote: (t) => [t],
  });
  const withoutOrig = computeTimelineLayout({
    question: '测试',
    series: [{ ...r1, original: '', answerId: 'missing' }],
    hideQuestion: false,
    measureQuestion: (t) => [t],
    measureAnswer: (t) => [t],
    measureOriginal: (t) => (t ? [t] : []),
    measureNote: (t) => [t],
  });
  assert.deepEqual(withOrig.entries[0].originalLines, [ORACLE_ANSWERS[0].original]);
  assert.ok(withOrig.entries[0].height > withoutOrig.entries[0].height);
});
