import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';

interface TooltipState {
  text: string;
  tone: 'default' | 'success';
  target: HTMLElement;
  trigger: 'hover' | 'focus' | 'touch';
}

const HOVER_DELAY_MS = 150;
const TOUCH_LONG_PRESS_MS = 320;
const TOUCH_LINGER_MS = 1300;
const VIEWPORT_MARGIN = 10;
const OFFSET_Y = 9;
const ARROW_EDGE_PAD = 12;

/**
 * Only display explicit, concise `data-tooltip` copy so verbose `aria-label`
 * descriptions stay intact for screen readers and never flood mobile tooltips.
 */
function resolveTooltipText(el: HTMLElement): string | null {
  const explicit = el.getAttribute('data-tooltip')?.trim();
  return explicit || null;
}

function resolveTooltipTone(el: HTMLElement): TooltipState['tone'] {
  return el.getAttribute('data-tooltip-tone') === 'success' ? 'success' : 'default';
}

function findTooltipTarget(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof Element)) return null;
  const el = node.closest<HTMLElement>('[data-tooltip]');
  if (!el) return null;
  const text = resolveTooltipText(el);
  return text ? el : null;
}

function supportsPopoverApi(el: HTMLElement | null): el is HTMLElement & {
  showPopover: () => void;
  hidePopover: () => void;
} {
  return Boolean(
    el &&
      typeof (el as HTMLElement & { showPopover?: unknown }).showPopover === 'function' &&
      typeof (el as HTMLElement & { hidePopover?: unknown }).hidePopover === 'function',
  );
}

export function ArchivalTooltipHost() {
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [coords, setCoords] = useState<{
    left: number;
    top: number;
    arrowX: number;
    placement: 'top' | 'bottom';
  }>({
    left: -9999,
    top: -9999,
    arrowX: 0,
    placement: 'top',
  });
  const tipRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const touchOriginRef = useRef<{ x: number; y: number; target: HTMLElement } | null>(null);
  const activeTargetRef = useRef<HTMLElement | null>(null);
  const hoveredTargetRef = useRef<HTMLElement | null>(null);
  const observerRef = useRef<MutationObserver | null>(null);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const hideTooltip = useCallback(() => {
    clearTimers();
    activeTargetRef.current = null;
    setTooltip(null);
  }, [clearTimers]);

  const showForElement = useCallback(
    (el: HTMLElement, trigger: TooltipState['trigger']) => {
      const text = resolveTooltipText(el);
      if (!text) return;
      const tone = resolveTooltipTone(el);
      clearTimers();
      activeTargetRef.current = el;
      setTooltip({ text, tone, target: el, trigger });
    },
    [clearTimers],
  );

  useEffect(() => {
    const observeHoveredTarget = (el: HTMLElement | null) => {
      hoveredTargetRef.current = el;
      observerRef.current?.disconnect();
      if (!el) return;
      if (!observerRef.current) {
        observerRef.current = new MutationObserver(() => {
          const target = hoveredTargetRef.current;
          if (!target || !target.isConnected) return;
          const nextText = resolveTooltipText(target);
          if (!nextText) {
            hideTooltip();
            return;
          }
          const nextTone = resolveTooltipTone(target);
          if (activeTargetRef.current === target || nextTone === 'success') {
            showForElement(target, 'hover');
          }
        });
      }
      observerRef.current.observe(el, {
        attributes: true,
        attributeFilter: ['data-tooltip', 'data-tooltip-tone'],
      });
    };

    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const el = findTooltipTarget(event.target);
      if (!el) return;
      observeHoveredTarget(el);
      if (activeTargetRef.current === el) return;
      clearTimers();
      openTimerRef.current = window.setTimeout(() => {
        if (!el.isConnected) return;
        showForElement(el, 'hover');
      }, HOVER_DELAY_MS);
    };

    const onPointerOut = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const current = activeTargetRef.current;
      const leaving =
        event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tooltip]') : null;
      if (leaving && event.relatedTarget instanceof Node && leaving.contains(event.relatedTarget)) {
        return;
      }
      if (current && event.relatedTarget instanceof Node && current.contains(event.relatedTarget)) {
        return;
      }
      observeHoveredTarget(null);
      hideTooltip();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') {
        const el = findTooltipTarget(event.target);
        if (el) {
          observeHoveredTarget(el);
        }
        hideTooltip();
        return;
      }
      const el = findTooltipTarget(event.target);
      if (!el) {
        hideTooltip();
        return;
      }
      clearTimers();
      touchOriginRef.current = { x: event.clientX, y: event.clientY, target: el };
      openTimerRef.current = window.setTimeout(() => {
        if (!el.isConnected) return;
        showForElement(el, 'touch');
      }, TOUCH_LONG_PRESS_MS);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || !touchOriginRef.current) return;
      const dx = event.clientX - touchOriginRef.current.x;
      const dy = event.clientY - touchOriginRef.current.y;
      if (Math.hypot(dx, dy) > 10) {
        touchOriginRef.current = null;
        if (openTimerRef.current !== null) {
          window.clearTimeout(openTimerRef.current);
          openTimerRef.current = null;
        }
        hideTooltip();
      }
    };

    const onPointerUpOrCancel = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return;
      touchOriginRef.current = null;
      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
      if (activeTargetRef.current) {
        hideTimerRef.current = window.setTimeout(() => {
          hideTooltip();
        }, TOUCH_LINGER_MS);
      }
    };

    const onFocusIn = (event: FocusEvent) => {
      const el = findTooltipTarget(event.target);
      if (!el) return;
      let isFocusVisible = false;
      try {
        isFocusVisible = el.matches(':focus-visible');
      } catch {
        isFocusVisible = false;
      }
      if (!isFocusVisible) return;
      clearTimers();
      openTimerRef.current = window.setTimeout(() => {
        if (!el.isConnected || document.activeElement !== el) return;
        showForElement(el, 'focus');
      }, 60);
    };

    const onFocusOut = () => {
      hideTooltip();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        hideTooltip();
      }
    };

    const onScrollOrResize = () => {
      hideTooltip();
    };

    document.addEventListener('pointerover', onPointerOver, true);
    document.addEventListener('pointerout', onPointerOut, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointermove', onPointerMove, true);
    document.addEventListener('pointerup', onPointerUpOrCancel, true);
    document.addEventListener('pointercancel', onPointerUpOrCancel, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);

    return () => {
      clearTimers();
      observerRef.current?.disconnect();
      hoveredTargetRef.current = null;
      document.removeEventListener('pointerover', onPointerOver, true);
      document.removeEventListener('pointerout', onPointerOut, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('pointerup', onPointerUpOrCancel, true);
      document.removeEventListener('pointercancel', onPointerUpOrCancel, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [clearTimers, hideTooltip, showForElement]);

  useEffect(() => {
    if (!tooltip) return;
    const target = tooltip.target;
    if (!target.isConnected) {
      hideTooltip();
      return;
    }
    const disconnectObserver = new MutationObserver(() => {
      if (!target.isConnected) {
        hideTooltip();
      }
    });
    disconnectObserver.observe(document.body, { childList: true, subtree: true });
    return () => {
      disconnectObserver.disconnect();
    };
  }, [tooltip, hideTooltip]);

  // Promote into browser Top Layer above native <dialog>.showModal() when Popover API is supported
  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!tip) return;
    if (tooltip) {
      if (supportsPopoverApi(tip)) {
        try {
          if (tip.matches(':popover-open')) {
            tip.hidePopover();
          }
          tip.showPopover();
        } catch {
          // Fallback to fixed z-index layer
        }
      }
      const targetRect = tooltip.target.getBoundingClientRect();
      const tipRect = tip.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      const verticalGap = tooltip.trigger === 'touch' ? 14 : OFFSET_Y;
      const preferTop = targetRect.top >= tipRect.height + verticalGap + VIEWPORT_MARGIN;
      const placement: 'top' | 'bottom' =
        preferTop || targetRect.bottom + tipRect.height + verticalGap + VIEWPORT_MARGIN > vh
          ? 'top'
          : 'bottom';

      const rawTop =
        placement === 'top'
          ? targetRect.top - tipRect.height - verticalGap
          : targetRect.bottom + verticalGap;
      const top = Math.min(
        Math.max(VIEWPORT_MARGIN, rawTop),
        Math.max(VIEWPORT_MARGIN, vh - tipRect.height - VIEWPORT_MARGIN),
      );

      const centerX = targetRect.left + targetRect.width / 2;
      const rawLeft = centerX - tipRect.width / 2;
      const left = Math.min(
        Math.max(VIEWPORT_MARGIN, rawLeft),
        Math.max(VIEWPORT_MARGIN, vw - tipRect.width - VIEWPORT_MARGIN),
      );

      const maxArrowX = Math.max(ARROW_EDGE_PAD, tipRect.width - ARROW_EDGE_PAD);
      const arrowX = Math.min(Math.max(ARROW_EDGE_PAD, centerX - left), maxArrowX);

      setCoords({
        left: Math.round(left),
        top: Math.round(top),
        arrowX: Math.round(arrowX),
        placement,
      });
    } else if (supportsPopoverApi(tip)) {
      try {
        if (tip.matches(':popover-open')) {
          tip.hidePopover();
        }
      } catch {
        // Ignore already-hidden errors
      }
    }
  }, [tooltip]);

  return (
    <div
      ref={tipRef}
      popover="manual"
      role="tooltip"
      data-testid="archival-tooltip"
      data-placement={coords.placement}
      data-tone={tooltip?.tone ?? 'default'}
      data-visible={tooltip ? 'true' : 'false'}
      aria-hidden={!tooltip}
      style={
        {
          left: `${coords.left}px`,
          top: `${coords.top}px`,
          margin: 0,
          '--tooltip-arrow-x': `${coords.arrowX}px`,
        } as React.CSSProperties
      }
      className="archival-tooltip pointer-events-none fixed z-[100] inline-flex max-w-[min(180px,calc(100vw-20px))] items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-center text-[11px] font-medium leading-tight tracking-[0.08em]"
    >
      {tooltip?.tone === 'success' ? (
        <Check
          className="h-3 w-3 shrink-0 stroke-[2.7] text-[#2f7a44] dark:text-[#78be8a]"
          aria-hidden="true"
        />
      ) : null}
      <span>{tooltip?.text ?? ''}</span>
    </div>
  );
}
