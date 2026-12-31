export const MIN_PREVIEW_ZOOM = 1;
export const MAX_PREVIEW_ZOOM = 4;
export const PREVIEW_ZOOM_STEP = 0.5;
export const DOUBLE_TAP_ZOOM = 2;

export interface PanOffset {
  x: number;
  y: number;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return MIN_PREVIEW_ZOOM;
  return Math.min(MAX_PREVIEW_ZOOM, Math.max(MIN_PREVIEW_ZOOM, Math.round(zoom * 100) / 100));
}

export function stepZoom(current: number, direction: 1 | -1): number {
  const safeCurrent = clampZoom(current);
  const next = safeCurrent + direction * PREVIEW_ZOOM_STEP;
  return clampZoom(next);
}

export function formatZoomPercent(zoom: number): string {
  return `${Math.round(clampZoom(zoom) * 100)}%`;
}

/**
 * Clamp pan translation so zoomed artwork always remains reachable inside the viewport
 * and snaps cleanly to (0, 0) along any axis where the scaled image fits.
 */
export function clampPanOffset(
  offset: PanOffset,
  zoom: number,
  baseWidth: number,
  baseHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): PanOffset {
  const safeZoom = clampZoom(zoom);
  if (safeZoom <= MIN_PREVIEW_ZOOM + 0.001) {
    return { x: 0, y: 0 };
  }

  const maxX = Math.max(0, (baseWidth * safeZoom - viewportWidth) / 2);
  const maxY = Math.max(0, (baseHeight * safeZoom - viewportHeight) / 2);

  const clampAxis = (val: number, max: number) => {
    if (!Number.isFinite(val) || max <= 0) return 0;
    return Math.min(max, Math.max(-max, val));
  };

  return {
    x: clampAxis(offset.x, maxX),
    y: clampAxis(offset.y, maxY),
  };
}

/**
 * Compute new pan offset after zooming around a point expressed relative to the viewport center.
 */
export function zoomPanAroundPoint(
  currentPan: PanOffset,
  currentZoom: number,
  nextZoom: number,
  focalOffsetFromCenter: PanOffset,
  baseWidth: number,
  baseHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): PanOffset {
  const safeCurrent = clampZoom(currentZoom);
  const safeNext = clampZoom(nextZoom);
  if (safeNext <= MIN_PREVIEW_ZOOM + 0.001) {
    return { x: 0, y: 0 };
  }

  const ratio = safeNext / safeCurrent;
  const rawX = focalOffsetFromCenter.x - (focalOffsetFromCenter.x - currentPan.x) * ratio;
  const rawY = focalOffsetFromCenter.y - (focalOffsetFromCenter.y - currentPan.y) * ratio;

  return clampPanOffset(
    { x: rawX, y: rawY },
    safeNext,
    baseWidth,
    baseHeight,
    viewportWidth,
    viewportHeight,
  );
}
