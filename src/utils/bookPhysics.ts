import type { BookThemeId, SpreadKind } from '../types/oracle';
import { BOOK_THEME_MAP } from './themes';

export const BOOK_MIN_PAGE = 7;
export const BOOK_MAX_PAGE = 354;
export const SPREAD_VIRTUAL_PAGES: Record<Exclude<SpreadKind, 'answer'>, number> = {
  index: 6,
  history: 355,
  about: 356,
};

export const DEFAULT_VIRTUAL_PAGE = 180;
const TOTAL_SPAN_MIN = 1;
const TOTAL_SPAN_MAX = 357;

export interface BookGeometry {
  normalizedRatio: number;
  leftStackPx: number;
  rightStackPx: number;
  leftShadowAlpha: number;
  rightShadowAlpha: number;
  gutterShiftPct: number;
}

export interface FlipPlan {
  direction: 'forward' | 'backward';
  leafCount: number;
  durationMs: number;
  staggerMs: number;
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Returns a real page position (1..357) used for computing physical paper stack thickness
 * and forward/backward turn animations across both answer pages and inner utility spreads.
 */
export function resolveVirtualPage(
  spreadKind: SpreadKind,
  pageNumber: number | null | undefined,
): number {
  if (spreadKind !== 'answer') {
    return SPREAD_VIRTUAL_PAGES[spreadKind];
  }
  if (typeof pageNumber === 'number' && Number.isFinite(pageNumber) && pageNumber > 0) {
    return clampNumber(Math.round(pageNumber), TOTAL_SPAN_MIN, TOTAL_SPAN_MAX);
  }
  return DEFAULT_VIRTUAL_PAGE;
}

/**
 * Computes live left/right paper block thickness and subtle gutter curvature from page position.
 */
export function computeBookGeometry(virtualPage: number): BookGeometry {
  const clampedPage = clampNumber(virtualPage, TOTAL_SPAN_MIN, TOTAL_SPAN_MAX);
  const rawRatio = (clampedPage - TOTAL_SPAN_MIN) / (TOTAL_SPAN_MAX - TOTAL_SPAN_MIN);
  const normalizedRatio = clampNumber(rawRatio, 0.04, 0.96);

  const minStack = 3;
  const maxStack = 24;
  const leftStackPx = Math.round(minStack + normalizedRatio * (maxStack - minStack));
  const rightStackPx = Math.round(minStack + (1 - normalizedRatio) * (maxStack - minStack));

  const leftShadowAlpha = Number((0.12 + normalizedRatio * 0.14).toFixed(3));
  const rightShadowAlpha = Number((0.12 + (1 - normalizedRatio) * 0.14).toFixed(3));

  const gutterShiftPct = Number(((0.5 - normalizedRatio) * 1.8).toFixed(2));

  return {
    normalizedRatio: Number(normalizedRatio.toFixed(4)),
    leftStackPx,
    rightStackPx,
    leftShadowAlpha,
    rightShadowAlpha,
    gutterShiftPct,
  };
}

export function isAnswerBookPage(page: number | null | undefined): page is number {
  return (
    typeof page === 'number' &&
    Number.isFinite(page) &&
    page >= BOOK_MIN_PAGE &&
    page <= BOOK_MAX_PAGE
  );
}

/**
 * Computes exact reading progress percentage across the actual answer book pages
 * (BOOK_MIN_PAGE..BOOK_MAX_PAGE => 0..100). Returns null for virtual utility spreads
 * (index=6, history=355, about=356) so they never masquerade as 0% or 99%/100%.
 */
export function computeReadingProgressPercent(page: number | null | undefined): number | null {
  if (!isAnswerBookPage(page)) return null;
  return Math.round(((page - BOOK_MIN_PAGE) / (BOOK_MAX_PAGE - BOOK_MIN_PAGE)) * 100);
}

export const COVER_ANIM_MS = 720;
export const LEAF_ANIM_MS = 540;

export function computeFlipPlan(
  fromPage: number,
  toPage: number,
  isFromCover: boolean = false,
): FlipPlan {
  const delta = toPage - fromPage;
  const distance = Math.abs(delta);
  const direction: FlipPlan['direction'] = delta >= 0 ? 'forward' : 'backward';

  let leafCount = 2;
  if (distance >= 220) {
    leafCount = 5;
  } else if (distance >= 130) {
    leafCount = 4;
  } else if (distance >= 55) {
    leafCount = 3;
  }

  if (isFromCover) {
    const coverLeaves = Math.min(4, Math.max(2, leafCount));
    const staggerMs = 65;
    return {
      direction: 'forward',
      leafCount: coverLeaves,
      durationMs: COVER_ANIM_MS,
      staggerMs,
    };
  }

  const staggerMs = leafCount >= 4 ? 80 : 100;
  const durationMs = LEAF_ANIM_MS + (leafCount - 1) * staggerMs + 60;

  return {
    direction,
    leafCount,
    durationMs,
    staggerMs,
  };
}

export function computeIntermediatePages(
  fromPage: number,
  toPage: number,
  leafCount: number,
): number[] {
  const start = clampNumber(Math.round(fromPage), TOTAL_SPAN_MIN, TOTAL_SPAN_MAX);
  const end = clampNumber(Math.round(toPage), TOTAL_SPAN_MIN, TOTAL_SPAN_MAX);
  const safeCount = Math.max(1, leafCount);
  const pages: number[] = [];

  for (let i = 1; i <= safeCount; i += 1) {
    const t = i / (safeCount + 1);
    const val = Math.round(start + (end - start) * t);
    pages.push(clampNumber(val, TOTAL_SPAN_MIN, TOTAL_SPAN_MAX));
  }
  return pages;
}

export function buildPageStackShadow(
  side: 'left' | 'right',
  thicknessPx: number,
  isDark: boolean = false,
  themeId?: BookThemeId,
): string {
  const sign = side === 'left' ? -1 : 1;
  const layers: string[] = [];
  const steps = Math.max(3, Math.min(7, Math.round(thicknessPx / 3.2)));
  const resolvedTheme = themeId
    ? BOOK_THEME_MAP[themeId]
    : BOOK_THEME_MAP[isDark ? 'midnight' : 'ivory'];
  const [evenColor, oddColor] = resolvedTheme.stackColors;

  for (let i = 1; i <= steps; i += 1) {
    const offset = Math.round((i / steps) * thicknessPx);
    const yOffset = Math.round(i * 0.65);
    const color = i % 2 === 0 ? evenColor : oddColor;
    layers.push(`${sign * offset}px ${yOffset}px 0 ${color}`);
  }
  layers.push(`${sign * (thicknessPx + 6)}px 12px 26px rgba(10, 6, 3, 0.56)`);
  return layers.join(', ');
}
