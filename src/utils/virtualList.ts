export interface VirtualListLayout {
  startIndex: number;
  endIndex: number;
  totalHeight: number;
  paddingTop: number;
  paddingBottom: number;
  offsets: number[];
  heights: number[];
}

export interface ComputeVirtualLayoutInput {
  itemCount: number;
  getItemKey: (index: number) => string;
  measuredHeights: ReadonlyMap<string, number>;
  estimatedItemHeight: number;
  gap?: number;
  scrollTop: number;
  viewportHeight: number;
  overscanPx?: number;
}

export interface VirtualListMetrics {
  itemCount: number;
  offsets: number[];
  heights: number[];
  totalHeight: number;
}

export interface BuildVirtualListMetricsInput {
  itemCount: number;
  getItemKey: (index: number) => string;
  measuredHeights: ReadonlyMap<string, number>;
  estimatedItemHeight: number;
  gap?: number;
}

export interface SliceVirtualListLayoutInput {
  scrollTop: number;
  viewportHeight: number;
  overscanPx?: number;
}

/**
 * Builds the cumulative offsets/heights table for a variable-height virtual list.
 * This is O(n) and only depends on item count + measured heights, so callers can
 * memoize it and reuse it across scroll frames instead of rebuilding it on every
 * scroll event.
 */
export function buildVirtualListMetrics(
  input: BuildVirtualListMetricsInput,
): VirtualListMetrics {
  const { itemCount, getItemKey, measuredHeights, estimatedItemHeight, gap = 0 } = input;

  if (itemCount <= 0) {
    return { itemCount: 0, offsets: [], heights: [], totalHeight: 0 };
  }

  const safeEstimate = Math.max(16, estimatedItemHeight);
  const safeGap = Math.max(0, gap);
  const heights = new Array<number>(itemCount);
  const offsets = new Array<number>(itemCount);

  let cursor = 0;
  for (let i = 0; i < itemCount; i += 1) {
    offsets[i] = cursor;
    const measured = measuredHeights.get(getItemKey(i));
    const h =
      typeof measured === 'number' && Number.isFinite(measured) && measured > 0
        ? measured
        : safeEstimate;
    heights[i] = h;
    cursor += h + (i < itemCount - 1 ? safeGap : 0);
  }

  return { itemCount, offsets, heights, totalHeight: cursor };
}

/**
 * Slices the visible window for a given scroll position using the prebuilt
 * metrics table. Complexity is O(log n) per scroll frame and allocations are
 * limited to the small returned layout object.
 */
export function sliceVirtualListLayout(
  metrics: VirtualListMetrics,
  input: SliceVirtualListLayoutInput,
): VirtualListLayout {
  const { offsets, heights, totalHeight, itemCount } = metrics;
  const safeViewport = Math.max(1, input.viewportHeight);
  const overscanPx = input.overscanPx ?? 280;

  if (itemCount <= 0) {
    return {
      startIndex: 0,
      endIndex: -1,
      totalHeight: 0,
      paddingTop: 0,
      paddingBottom: 0,
      offsets: [],
      heights: [],
    };
  }

  const minVisibleY = Math.max(0, input.scrollTop - overscanPx);
  const maxVisibleY = Math.min(totalHeight, input.scrollTop + safeViewport + overscanPx);

  // Binary search for first item whose bottom exceeds minVisibleY
  let lo = 0;
  let hi = itemCount - 1;
  let startIndex = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const bottom = offsets[mid] + heights[mid];
    if (bottom >= minVisibleY) {
      startIndex = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  // Every item ends before minVisibleY (scrollTop overshot the content, e.g.
  // after filtering shrank the list) — clamp to the last item so the viewport
  // stays visually anchored at the list tail instead of rendering everything.
  if (lo >= itemCount) {
    startIndex = itemCount - 1;
  }

  // Binary search for last item whose top is <= maxVisibleY
  lo = startIndex;
  hi = itemCount - 1;
  let endIndex = startIndex;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (offsets[mid] <= maxVisibleY) {
      endIndex = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  const paddingTop = offsets[startIndex];
  const lastRenderedBottom = offsets[endIndex] + heights[endIndex];
  const paddingBottom = Math.max(0, totalHeight - lastRenderedBottom);

  return {
    startIndex,
    endIndex,
    totalHeight,
    paddingTop,
    paddingBottom,
    offsets,
    heights,
  };
}

/**
 * Computes visible slice indices and spacer padding for a variable-height
 * virtualized list using cached ResizeObserver item heights with safe fallbacks.
 */
export function computeVirtualListLayout(
  input: ComputeVirtualLayoutInput,
): VirtualListLayout {
  const metrics = buildVirtualListMetrics(input);
  return sliceVirtualListLayout(metrics, input);
}

/**
 * Computes a target scrollTop to bring item `index` into view without
 * relying on the item already being mounted in the DOM.
 */
export function computeScrollTargetForIndex(params: {
  index: number;
  offsets: readonly number[];
  heights: readonly number[];
  currentScrollTop: number;
  viewportHeight: number;
  block?: 'nearest' | 'center';
}): number | null {
  const {
    index,
    offsets,
    heights,
    currentScrollTop,
    viewportHeight,
    block = 'nearest',
  } = params;
  if (index < 0 || index >= offsets.length || viewportHeight <= 0) {
    return null;
  }

  const itemTop = offsets[index];
  const itemHeight = heights[index] ?? 0;
  const itemBottom = itemTop + itemHeight;
  const viewTop = currentScrollTop;
  const viewBottom = currentScrollTop + viewportHeight;

  if (block === 'center') {
    return Math.max(0, itemTop - (viewportHeight - itemHeight) / 2);
  }

  if (itemTop >= viewTop && itemBottom <= viewBottom) {
    return null; // Already completely visible
  }

  if (itemTop < viewTop) {
    return Math.max(0, itemTop);
  }

  return Math.max(0, itemBottom - viewportHeight);
}
