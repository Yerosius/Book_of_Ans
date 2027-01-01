import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildVirtualListMetrics,
  computeScrollTargetForIndex,
  computeVirtualListLayout,
  sliceVirtualListLayout,
} from './virtualList';

test('computeVirtualListLayout slices visible window cleanly with overscan and spacer padding', () => {
  const keys = Array.from({ length: 1000 }, (_, i) => `row-${i}`);
  const measured = new Map<string, number>();

  const layout = computeVirtualListLayout({
    itemCount: keys.length,
    getItemKey: (i) => keys[i],
    measuredHeights: measured,
    estimatedItemHeight: 50,
    gap: 2,
    scrollTop: 520,
    viewportHeight: 300,
    overscanPx: 100,
  });

  // Total = 1000 * 50 + 999 * 2 = 51998
  assert.equal(layout.totalHeight, 51998);
  assert.ok(layout.startIndex > 0 && layout.startIndex < 10);
  assert.ok(layout.endIndex >= 15 && layout.endIndex <= 22);
  assert.equal(
    layout.paddingTop +
      layout.heights
        .slice(layout.startIndex, layout.endIndex + 1)
        .reduce((acc, h, idx, arr) => acc + h + (idx < arr.length - 1 ? 2 : 0), 0) +
      layout.paddingBottom,
    layout.totalHeight,
  );
});

test('computeVirtualListLayout respects variable measured heights for expanded accordion items', () => {
  const keys = ['a', 'b', 'c', 'd', 'e'];
  const measured = new Map<string, number>([
    ['a', 60],
    ['b', 220], // Expanded resolved group
    ['c', 60],
  ]);

  const layout = computeVirtualListLayout({
    itemCount: keys.length,
    getItemKey: (i) => keys[i],
    measuredHeights: measured,
    estimatedItemHeight: 50,
    gap: 2,
    scrollTop: 290,
    viewportHeight: 100,
    overscanPx: 0,
  });

  // Offsets: a=0..60, b=62..282, c=284..344, d=346..396, e=398..448
  assert.equal(layout.offsets[0], 0);
  assert.equal(layout.offsets[1], 62);
  assert.equal(layout.offsets[2], 284);
  assert.equal(layout.offsets[3], 346);
  assert.equal(layout.startIndex, 2);
  assert.equal(layout.endIndex, 3);
  assert.equal(layout.paddingTop, 284);
});

test('computeVirtualListLayout handles empty lists cleanly', () => {
  const layout = computeVirtualListLayout({
    itemCount: 0,
    getItemKey: () => '',
    measuredHeights: new Map(),
    estimatedItemHeight: 50,
    scrollTop: 0,
    viewportHeight: 400,
  });
  assert.equal(layout.totalHeight, 0);
  assert.equal(layout.endIndex, -1);
});

test('computeScrollTargetForIndex brings above, below, and visible items into view accurately', () => {
  const offsets = [0, 52, 104, 156, 208];
  const heights = [50, 50, 50, 50, 50];

  // Already visible (item 2: 104..154 inside 50..200) -> null
  assert.equal(
    computeScrollTargetForIndex({
      index: 2,
      offsets,
      heights,
      currentScrollTop: 50,
      viewportHeight: 150,
      block: 'nearest',
    }),
    null,
  );

  // Item above viewport (item 0: 0..50 while scrollTop=80) -> 0
  assert.equal(
    computeScrollTargetForIndex({
      index: 0,
      offsets,
      heights,
      currentScrollTop: 80,
      viewportHeight: 150,
      block: 'nearest',
    }),
    0,
  );

  // Item below viewport (item 4: 208..258 while scrollTop=0, vh=150) -> 258 - 150 = 108
  assert.equal(
    computeScrollTargetForIndex({
      index: 4,
      offsets,
      heights,
      currentScrollTop: 0,
      viewportHeight: 150,
      block: 'nearest',
    }),
    108,
  );
});

test('buildVirtualListMetrics + sliceVirtualListLayout equal computeVirtualListLayout output', () => {
  const keys = Array.from({ length: 800 }, (_, i) => `row-${i}`);
  const measured = new Map<string, number>();
  for (let i = 0; i < keys.length; i += 7) {
    measured.set(keys[i], 90); // simulate expanded accordion rows
  }

  for (const scrollTop of [0, 1300, 2800, 30000, 120000]) {
    const metrics = buildVirtualListMetrics({
      itemCount: keys.length,
      getItemKey: (i) => keys[i],
      measuredHeights: measured,
      estimatedItemHeight: 50,
      gap: 2,
    });
    const sliced = sliceVirtualListLayout(metrics, {
      scrollTop,
      viewportHeight: 300,
      overscanPx: 320,
    });
    const reference = computeVirtualListLayout({
      itemCount: keys.length,
      getItemKey: (i) => keys[i],
      measuredHeights: measured,
      estimatedItemHeight: 50,
      gap: 2,
      scrollTop,
      viewportHeight: 300,
      overscanPx: 320,
    });
    assert.deepEqual(sliced, reference);
    // Metrics table itself is scroll-independent and cacheable
    assert.equal(metrics.itemCount, keys.length);
    assert.equal(metrics.heights.length, keys.length);
    assert.equal(metrics.offsets.length, keys.length);
  }
});

test('sliceVirtualListLayout clamps to bounds and returns empty layout for zero items', () => {
  const metrics = buildVirtualListMetrics({
    itemCount: 5,
    getItemKey: (i) => `k${i}`,
    measuredHeights: new Map(),
    estimatedItemHeight: 40,
    gap: 4,
  });
  // Total = 5*40 + 4*4 = 216
  assert.equal(metrics.totalHeight, 216);

  const clamped = sliceVirtualListLayout(metrics, { scrollTop: 999999, viewportHeight: 200 });
  assert.equal(clamped.startIndex, 4);
  assert.equal(clamped.endIndex, 4);
  assert.ok(clamped.paddingTop > 0);
  assert.equal(clamped.paddingBottom, 0);

  const above = sliceVirtualListLayout(metrics, { scrollTop: -500, viewportHeight: 200 });
  assert.equal(above.startIndex, 0);

  const emptyMetrics = buildVirtualListMetrics({
    itemCount: 0,
    getItemKey: () => 'k',
    measuredHeights: new Map(),
    estimatedItemHeight: 40,
  });
  const emptyLayout = sliceVirtualListLayout(emptyMetrics, { scrollTop: 0, viewportHeight: 100 });
  assert.equal(emptyLayout.endIndex, -1);
  assert.equal(emptyLayout.totalHeight, 0);
});
