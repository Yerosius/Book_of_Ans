import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  HelpCircle,
  Minus,
  PenLine,
  Plus,
  QrCode,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { BookThemeId, KeepsakeShareMode } from '../types/oracle';
import type { CalendarDateFormat } from '../utils/oracle';
import {
  clampPanOffset,
  clampZoom,
  DOUBLE_TAP_ZOOM,
  formatZoomPercent,
  MAX_PREVIEW_ZOOM,
  MIN_PREVIEW_ZOOM,
  stepZoom,
  zoomPanAroundPoint,
  type PanOffset,
} from '../utils/previewZoom';
import { BOOK_THEMES } from '../utils/themes';

interface KeepsakeFullscreenDialogProps {
  isOpen: boolean;
  sourceCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  renderTick: number;
  mode: KeepsakeShareMode;
  isCompactTimeline?: boolean;
  modeLabel?: string;
  themeLabel: string;
  selectedThemeId: BookThemeId;
  onSelectTheme: (themeId: BookThemeId) => void;
  showQr: boolean;
  onToggleQr: () => void;
  hideQuestion: boolean;
  onToggleQuestion: () => void;
  hideTime: boolean;
  timeFormat: CalendarDateFormat;
  onSelectTimeOption: (option: CalendarDateFormat | 'hidden') => void;
  showNote: boolean;
  onToggleNote: () => void;
  showStatus: boolean;
  onToggleStatus: () => void;
  seriesCount?: number;
  activeSeriesIndex?: number;
  onChangeSeriesIndex?: (index: number) => void;
  imageAlt: string;
  onDownload: () => void;
  onClose: () => void;
}

interface ViewportRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function KeepsakeFullscreenDialog({
  isOpen,
  sourceCanvasRef,
  renderTick,
  mode,
  isCompactTimeline = false,
  modeLabel,
  themeLabel,
  selectedThemeId,
  onSelectTheme,
  showQr,
  onToggleQr,
  hideQuestion,
  onToggleQuestion,
  hideTime,
  timeFormat,
  onSelectTimeOption,
  showNote,
  onToggleNote,
  showStatus,
  onToggleStatus,
  seriesCount = 0,
  activeSeriesIndex = 0,
  onChangeSeriesIndex,
  imageAlt,
  onDownload,
  onClose,
}: KeepsakeFullscreenDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement>(null);
  const minimapBoxRef = useRef<HTMLDivElement>(null);
  const dockControlsRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const [hasSnapshot, setHasSnapshot] = useState(false);
  const [canvasAspect, setCanvasAspect] = useState<number>(3 / 4);
  const [zoom, setZoom] = useState<number>(MIN_PREVIEW_ZOOM);
  const [pan, setPan] = useState<PanOffset>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isMinimapDragging, setIsMinimapDragging] = useState(false);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isTimeMenuOpen, setIsTimeMenuOpen] = useState(false);
  const timeMenuRef = useRef<HTMLDivElement>(null);
  const [viewportTick, setViewportTick] = useState(0);

  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  zoomRef.current = zoom;
  panRef.current = pan;

  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originPan: PanOffset;
    moved: boolean;
  } | null>(null);

  const minimapPointerRef = useRef<number | null>(null);

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    startDist: number;
    startZoom: number;
    startPan: PanOffset;
    startMid: { x: number; y: number };
  } | null>(null);

  const suppressNextBackdropClickRef = useRef(false);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);

  const getGeometry = useCallback(() => {
    const stage = stageRef.current;
    const previewCanvas = previewCanvasRef.current;
    const viewportW = stage?.clientWidth || window.innerWidth;
    const viewportH = stage?.clientHeight || window.innerHeight;
    const baseW = previewCanvas?.offsetWidth || viewportW;
    const baseH = previewCanvas?.offsetHeight || viewportH;
    return { viewportW, viewportH, baseW, baseH };
  }, []);

  const applyZoom = useCallback(
    (nextZoomRaw: number, focalClientPoint?: { x: number; y: number }) => {
      const nextZoom = clampZoom(nextZoomRaw);
      const stage = stageRef.current;
      const { viewportW, viewportH, baseW, baseH } = getGeometry();
      let focalOffset: PanOffset = { x: 0, y: 0 };
      if (focalClientPoint && stage) {
        const rect = stage.getBoundingClientRect();
        focalOffset = {
          x: focalClientPoint.x - (rect.left + rect.width / 2),
          y: focalClientPoint.y - (rect.top + rect.height / 2),
        };
      }
      const nextPan = zoomPanAroundPoint(
        panRef.current,
        zoomRef.current,
        nextZoom,
        focalOffset,
        baseW,
        baseH,
        viewportW,
        viewportH,
      );
      const prevZoom = zoomRef.current;
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      if (prevZoom <= MIN_PREVIEW_ZOOM + 0.001 && nextZoom > MIN_PREVIEW_ZOOM + 0.001 && stageRef.current) {
        stageRef.current.scrollTop = 0;
      }
      setZoom(nextZoom);
      setPan(nextPan);
    },
    [getGeometry],
  );

  const resetView = useCallback(() => {
    zoomRef.current = MIN_PREVIEW_ZOOM;
    panRef.current = { x: 0, y: 0 };
    setZoom(MIN_PREVIEW_ZOOM);
    setPan({ x: 0, y: 0 });
    if (stageRef.current) {
      stageRef.current.scrollTop = 0;
    }
  }, []);

  const panFromMinimapPoint = useCallback(
    (clientX: number, clientY: number) => {
      const box = minimapBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      if (isCompactTimeline && zoomRef.current <= MIN_PREVIEW_ZOOM + 0.001) {
        const stage = stageRef.current;
        const canvas = previewCanvasRef.current;
        if (stage && canvas) {
          const targetY = canvas.offsetTop + ny * canvas.offsetHeight - stage.clientHeight / 2;
          const maxScroll = Math.max(0, stage.scrollHeight - stage.clientHeight);
          stage.scrollTop = Math.max(0, Math.min(maxScroll, targetY));
          setViewportTick((prev) => prev + 1);
        }
        return;
      }
      const { viewportW, viewportH, baseW, baseH } = getGeometry();
      const scaledW = baseW * zoomRef.current;
      const scaledH = baseH * zoomRef.current;
      const rawPan: PanOffset = {
        x: -(nx - 0.5) * scaledW,
        y: -(ny - 0.5) * scaledH,
      };
      const clamped = clampPanOffset(rawPan, zoomRef.current, baseW, baseH, viewportW, viewportH);
      panRef.current = clamped;
      setPan(clamped);
    },
    [getGeometry, isCompactTimeline],
  );

  // Reset zoom/pan and popover state only when opening/closing the dialog
  useEffect(() => {
    if (!isOpen) {
      const dest = previewCanvasRef.current;
      if (dest) {
        dest.width = 0;
        dest.height = 0;
      }
      const mini = minimapCanvasRef.current;
      if (mini) {
        mini.width = 0;
        mini.height = 0;
      }
      setHasSnapshot(false);
      setIsEditorOpen(false);
      setIsTimeMenuOpen(false);
      resetView();
    }
  }, [isOpen, resetView]);

  useEffect(() => {
    if (!isTimeMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        timeMenuRef.current &&
        event.target instanceof Node &&
        !timeMenuRef.current.contains(event.target)
      ) {
        setIsTimeMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setIsTimeMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isTimeMenuOpen]);

  // Live-copy source canvas into fullscreen canvas (preserves current zoom/pan on live option edits)
  useEffect(() => {
    if (!isOpen) return;
    const dest = previewCanvasRef.current;
    const source = sourceCanvasRef.current;
    if (!dest || !source || source.width === 0 || source.height === 0) return;

    dest.width = source.width;
    dest.height = source.height;
    const ctx = dest.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, dest.width, dest.height);
    ctx.drawImage(source, 0, 0);
    setCanvasAspect(source.width / source.height);
    setHasSnapshot(true);
    setViewportTick((prev) => prev + 1);
  }, [isOpen, sourceCanvasRef, renderTick]);

  // Clamp pan cleanly if canvas aspect changes (e.g., switching tabs) while zoomed
  useEffect(() => {
    if (!isOpen || !hasSnapshot) return;
    const { viewportW, viewportH, baseW, baseH } = getGeometry();
    const clamped = clampPanOffset(panRef.current, zoomRef.current, baseW, baseH, viewportW, viewportH);
    if (clamped.x !== panRef.current.x || clamped.y !== panRef.current.y) {
      panRef.current = clamped;
      setPan(clamped);
    }
  }, [isOpen, hasSnapshot, canvasAspect, getGeometry]);

  // Always show bird's-eye minimap for long images (regardless of zoom) and for any image zoomed > 100%
  const isZoomed = zoom > MIN_PREVIEW_ZOOM + 0.001;
  const showMinimap = hasSnapshot && (isCompactTimeline || isZoomed);

  useEffect(() => {
    if (!isOpen || !showMinimap) return;
    const source = previewCanvasRef.current;
    const mini = minimapCanvasRef.current;
    if (!source || !mini || source.width === 0 || source.height === 0) return;

    const maxW = isCompactTimeline ? 168 : 184;
    const maxH = isCompactTimeline ? 360 : 248;
    const ratio = source.width / source.height;
    let drawW = maxW;
    let drawH = drawW / ratio;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * ratio;
    }
    mini.width = Math.max(1, Math.round(drawW));
    mini.height = Math.max(1, Math.round(drawH));
    const ctx = mini.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, mini.width, mini.height);
    ctx.drawImage(source, 0, 0, mini.width, mini.height);
  }, [isOpen, showMinimap, isCompactTimeline, renderTick, canvasAspect]);

  // Keep minimap viewport indicator synchronized while scrolling long images at 100%
  useEffect(() => {
    if (!isOpen || !isCompactTimeline) return;
    const stage = stageRef.current;
    if (!stage) return;
    const onScroll = () => setViewportTick((prev) => prev + 1);
    stage.addEventListener('scroll', onScroll, { passive: true });
    // Refresh once layout settles after opening or snapshot resize
    const rafId = window.requestAnimationFrame(() => setViewportTick((prev) => prev + 1));
    return () => {
      window.cancelAnimationFrame(rafId);
      stage.removeEventListener('scroll', onScroll);
    };
  }, [isOpen, isCompactTimeline, hasSnapshot, renderTick, isZoomed]);

  // Open/close native modal dialog above parent KeepsakeDialog in the browser top layer
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Close editor popover when clicking outside
  useEffect(() => {
    if (!isOpen || !isEditorOpen) return;
    const handlePointerDownOutside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (dockControlsRef.current?.contains(target)) return;
      setIsEditorOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDownOutside);
    return () => window.removeEventListener('pointerdown', handlePointerDownOutside);
  }, [isOpen, isEditorOpen]);

  // Keyboard shortcuts while fullscreen preview is open
  const canStepSeries = seriesCount > 1 && Boolean(onChangeSeriesIndex);
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        applyZoom(stepZoom(zoomRef.current, 1));
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        applyZoom(stepZoom(zoomRef.current, -1));
      } else if (event.key === '0') {
        event.preventDefault();
        resetView();
      } else if (canStepSeries && event.key === 'ArrowLeft') {
        event.preventDefault();
        if (activeSeriesIndex > 0) {
          onChangeSeriesIndex?.(activeSeriesIndex - 1);
        }
      } else if (canStepSeries && event.key === 'ArrowRight') {
        event.preventDefault();
        if (activeSeriesIndex < seriesCount - 1) {
          onChangeSeriesIndex?.(activeSeriesIndex + 1);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, applyZoom, resetView, canStepSeries, activeSeriesIndex, seriesCount, onChangeSeriesIndex]);

  // Clamp pan cleanly if viewport resizes while zoomed
  useEffect(() => {
    if (!isOpen) return;
    const handleResize = () => {
      const { viewportW, viewportH, baseW, baseH } = getGeometry();
      const clamped = clampPanOffset(panRef.current, zoomRef.current, baseW, baseH, viewportW, viewportH);
      panRef.current = clamped;
      setPan(clamped);
      setViewportTick((prev) => prev + 1);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isOpen, getGeometry]);

  // Native non-passive wheel listener for smooth cursor-centered zoom
  useEffect(() => {
    if (!isOpen) return;
    const stage = stageRef.current;
    if (!stage) return;

    const onWheel = (event: WheelEvent) => {
      const isPinchWheel = event.ctrlKey || event.metaKey;
      if (isCompactTimeline && !isPinchWheel && zoomRef.current <= MIN_PREVIEW_ZOOM + 0.001) {
        return;
      }
      if (Math.abs(event.deltaY) < 1) return;
      event.preventDefault();
      const factor = isPinchWheel ? -event.deltaY * 0.012 : event.deltaY < 0 ? 0.35 : -0.35;
      applyZoom(zoomRef.current + factor, { x: event.clientX, y: event.clientY });
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [isOpen, isCompactTimeline, applyZoom]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStateRef.current = {
        startDist: Math.max(10, dist),
        startZoom: zoomRef.current,
        startPan: panRef.current,
        startMid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
      };
      dragStateRef.current = null;
      setIsDragging(false);
      return;
    }

    if (zoomRef.current > MIN_PREVIEW_ZOOM + 0.001) {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      dragStateRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originPan: panRef.current,
        moved: false,
      };
      setIsDragging(true);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(event.pointerId)) {
      activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }

    if (activePointersRef.current.size === 2 && pinchStateRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const scaleRatio = dist / pinchStateRef.current.startDist;
      const nextZoom = clampZoom(pinchStateRef.current.startZoom * scaleRatio);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const stage = stageRef.current;
      const { viewportW, viewportH, baseW, baseH } = getGeometry();
      const rect = stage?.getBoundingClientRect();
      const focalOffset: PanOffset = rect
        ? {
            x: midX - (rect.left + rect.width / 2),
            y: midY - (rect.top + rect.height / 2),
          }
        : { x: 0, y: 0 };
      const shiftedPan: PanOffset = {
        x: pinchStateRef.current.startPan.x + (midX - pinchStateRef.current.startMid.x),
        y: pinchStateRef.current.startPan.y + (midY - pinchStateRef.current.startMid.y),
      };
      const nextPan = zoomPanAroundPoint(
        shiftedPan,
        pinchStateRef.current.startZoom,
        nextZoom,
        focalOffset,
        baseW,
        baseH,
        viewportW,
        viewportH,
      );
      zoomRef.current = nextZoom;
      panRef.current = nextPan;
      setZoom(nextZoom);
      setPan(nextPan);
      suppressNextBackdropClickRef.current = true;
      return;
    }

    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) > 4) {
      drag.moved = true;
      suppressNextBackdropClickRef.current = true;
    }
    const { viewportW, viewportH, baseW, baseH } = getGeometry();
    const clamped = clampPanOffset(
      { x: drag.originPan.x + dx, y: drag.originPan.y + dy },
      zoomRef.current,
      baseW,
      baseH,
      viewportW,
      viewportH,
    );
    panRef.current = clamped;
    setPan(clamped);
  };

  const handlePointerUpOrCancel = (event: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(event.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }

    if (
      event.type === 'pointerup' &&
      event.pointerType === 'touch' &&
      activePointersRef.current.size === 0 &&
      !suppressNextBackdropClickRef.current
    ) {
      const now = Date.now();
      const prev = lastTapRef.current;
      if (
        prev &&
        now - prev.time < 280 &&
        Math.hypot(event.clientX - prev.x, event.clientY - prev.y) < 28
      ) {
        lastTapRef.current = null;
        if (zoomRef.current > MIN_PREVIEW_ZOOM + 0.05) {
          resetView();
        } else {
          applyZoom(DOUBLE_TAP_ZOOM, { x: event.clientX, y: event.clientY });
        }
      } else {
        lastTapRef.current = { time: now, x: event.clientX, y: event.clientY };
      }
    }

    if (dragStateRef.current?.pointerId === event.pointerId) {
      dragStateRef.current = null;
      setIsDragging(false);
    }
  };

  const handleDoubleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    event.stopPropagation();
    if (zoomRef.current > MIN_PREVIEW_ZOOM + 0.05) {
      resetView();
    } else {
      applyZoom(DOUBLE_TAP_ZOOM, { x: event.clientX, y: event.clientY });
    }
  };

  // Compute bird's-eye minimap display size & current visible viewport indicator
  const minimapMaxW = isCompactTimeline ? 84 : 92;
  const minimapMaxH = isCompactTimeline ? 180 : 124;
  let miniW = minimapMaxW;
  let miniH = miniW / Math.max(0.1, canvasAspect);
  if (miniH > minimapMaxH) {
    miniH = minimapMaxH;
    miniW = miniH * Math.max(0.1, canvasAspect);
  }

  let viewportRect: ViewportRect = { left: 0, top: 0, width: 1, height: 1 };
  if (showMinimap) {
    // Reading viewportTick ensures recalculation on scroll/resize/snapshot
    void viewportTick;
    if (!isZoomed && isCompactTimeline) {
      const stage = stageRef.current;
      const canvas = previewCanvasRef.current;
      if (stage && canvas) {
        const stageRect = stage.getBoundingClientRect();
        const canvasRect = canvas.getBoundingClientRect();
        if (canvasRect.height > 0) {
          const clampedTop = Math.max(0, Math.min(1, (stageRect.top - canvasRect.top) / canvasRect.height));
          const clampedBottom = Math.max(0, Math.min(1, (stageRect.bottom - canvasRect.top) / canvasRect.height));
          viewportRect = {
            left: 0,
            top: clampedTop,
            width: 1,
            height: Math.max(0.06, Math.min(1, clampedBottom - clampedTop)),
          };
        }
      }
    } else {
      const { viewportW, viewportH, baseW, baseH } = getGeometry();
      const scaledW = Math.max(1, baseW * zoom);
      const scaledH = Math.max(1, baseH * zoom);
      const rawLeft = (scaledW / 2 - viewportW / 2 - pan.x) / scaledW;
      const rawRight = (scaledW / 2 + viewportW / 2 - pan.x) / scaledW;
      const rawTop = (scaledH / 2 - viewportH / 2 - pan.y) / scaledH;
      const rawBottom = (scaledH / 2 + viewportH / 2 - pan.y) / scaledH;
      const clampedLeft = Math.max(0, Math.min(1, rawLeft));
      const clampedRight = Math.max(0, Math.min(1, rawRight));
      const clampedTop = Math.max(0, Math.min(1, rawTop));
      const clampedBottom = Math.max(0, Math.min(1, rawBottom));
      viewportRect = {
        left: clampedLeft,
        top: clampedTop,
        width: Math.max(0.06, clampedRight - clampedLeft),
        height: Math.max(0.06, clampedBottom - clampedTop),
      };
    }
  }

  const effectiveModeLabel =
    modeLabel ?? (mode === 'timeline' ? '同问时间线预览' : '单页签卡预览');

  return (
    <dialog
      ref={dialogRef}
      aria-label={effectiveModeLabel}
      data-testid="keepsake-fullscreen-dialog"
      data-zoom={String(zoom)}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (isEditorOpen) {
          setIsEditorOpen(false);
          return;
        }
        onClose();
      }}
      className="fixed inset-0 m-0 h-[100dvh] max-h-none w-screen max-w-none overflow-hidden border-0 bg-[#0b0d12]/96 p-0 text-[#f2ede2] backdrop:bg-transparent"
    >
      {/* Minimal top header */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-gradient-to-b from-black/75 via-black/35 to-transparent px-4 pb-6 pt-3.5 sm:px-6 sm:pt-4">
        <div className="pointer-events-auto flex min-w-0 items-baseline gap-2">
          <span className="font-oracle truncate text-sm font-medium tracking-widest text-[#f2ede2] sm:text-base">
            {effectiveModeLabel}
          </span>
          <span className="shrink-0 text-[11px] tracking-wider text-[#b7bcc8]">
            · {themeLabel}
          </span>
        </div>
        <button
          type="button"
          data-testid="keepsake-fullscreen-close"
          aria-label="退出全屏预览"
          data-tooltip="关闭"
          onClick={onClose}
          className="pointer-events-auto inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/18 bg-black/45 text-[#e8e2d5] backdrop-blur-xl transition-colors hover:border-[#d7b982]/55 hover:bg-black/65 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Bird's-eye minimap: always shown for long images at any zoom, and for regular cards when zoomed > 100% */}
      {showMinimap ? (
        <div
          ref={minimapBoxRef}
          role="region"
          aria-label="预览鸟瞰图，拖动可移动所见范围"
          data-testid="keepsake-minimap"
          style={{ width: `${Math.round(miniW)}px`, height: `${Math.round(miniH)}px` }}
          onPointerDown={(event) => {
            if (event.button !== 0 && event.pointerType === 'mouse') return;
            event.stopPropagation();
            event.currentTarget.setPointerCapture?.(event.pointerId);
            minimapPointerRef.current = event.pointerId;
            setIsMinimapDragging(true);
            panFromMinimapPoint(event.clientX, event.clientY);
          }}
          onPointerMove={(event) => {
            if (minimapPointerRef.current !== event.pointerId) return;
            event.stopPropagation();
            panFromMinimapPoint(event.clientX, event.clientY);
          }}
          onPointerUp={(event) => {
            if (minimapPointerRef.current !== event.pointerId) return;
            event.stopPropagation();
            minimapPointerRef.current = null;
            setIsMinimapDragging(false);
          }}
          onPointerCancel={(event) => {
            if (minimapPointerRef.current !== event.pointerId) return;
            event.stopPropagation();
            minimapPointerRef.current = null;
            setIsMinimapDragging(false);
          }}
          onClick={(event) => event.stopPropagation()}
          className="absolute right-4 top-16 z-30 cursor-crosshair touch-none select-none overflow-hidden rounded-lg border border-white/24 bg-black/55 shadow-[0_12px_32px_rgba(0,0,0,0.62)] backdrop-blur-xl sm:right-6"
        >
          <canvas
            ref={minimapCanvasRef}
            aria-hidden="true"
            className="pointer-events-none block h-full w-full opacity-88"
          />
          <div
            aria-hidden="true"
            data-testid="keepsake-minimap-viewport"
            style={{
              left: `${viewportRect.left * 100}%`,
              top: `${viewportRect.top * 100}%`,
              width: `${viewportRect.width * 100}%`,
              height: `${viewportRect.height * 100}%`,
            }}
            className="pointer-events-none absolute rounded-[3px] border-[1.5px] border-[#e8cd96] bg-[#e8cd96]/14 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]"
          />
        </div>
      ) : null}

      {/* Interactive zoom / pan viewport */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onClick={(event) => {
          if (suppressNextBackdropClickRef.current) {
            suppressNextBackdropClickRef.current = false;
            return;
          }
          if (isEditorOpen) {
            setIsEditorOpen(false);
            return;
          }
          if (event.target === stageRef.current && !isZoomed) {
            onClose();
          }
        }}
        className={`paper-scroll relative flex h-full w-full select-none justify-center px-3 pb-24 pt-16 sm:px-6 ${
          isCompactTimeline && !isZoomed
            ? 'items-start overflow-y-auto overflow-x-hidden'
            : 'items-center overflow-hidden'
        } ${isZoomed ? (isDragging ? 'cursor-grabbing touch-none' : 'cursor-grab touch-none') : 'cursor-default'}`}
      >
        <canvas
          ref={previewCanvasRef}
          role="img"
          aria-label={imageAlt}
          data-testid="keepsake-fullscreen-img"
          data-has-snapshot={hasSnapshot ? 'true' : 'false'}
          onDoubleClick={handleDoubleClick}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: 'center center',
          }}
          className={`block rounded-xl shadow-[0_18px_40px_rgba(0,0,0,0.6)] ${
            isCompactTimeline
              ? 'h-auto w-[min(92vw,540px)] max-w-none'
              : 'aspect-[3/4] h-auto max-h-[calc(100dvh-148px)] w-auto max-w-[92vw]'
          } ${hasSnapshot ? 'opacity-100' : 'opacity-0'} ${
            isDragging || isMinimapDragging ? '' : 'transition-transform duration-150 ease-out'
          } ${isZoomed ? '' : 'cursor-zoom-in'}`}
        />
      </div>

      {/* Apple Photos-style frosted translucent floating dock & expandable options bubble */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2.5 bg-gradient-to-t from-black/75 via-black/28 to-transparent px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6 sm:px-6">
        {isEditorOpen ? (
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="编辑签卡样式与内容"
            data-testid="keepsake-fullscreen-options-popover"
            className="pointer-events-auto w-[min(92vw,340px)] rounded-2xl border border-white/18 bg-[#11151e]/74 p-3.5 text-[#f2ede2] shadow-[0_20px_52px_rgba(0,0,0,0.6)] backdrop-blur-2xl"
          >
            {/* Paper theme swatches */}
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/12">
              <span className="whitespace-nowrap text-xs tracking-wider text-[#c5cbd6]">
                底色 · <span className="text-[#f5efe2]">{themeLabel}</span>
              </span>
              <div role="group" aria-label="选择签卡底色" className="flex items-center gap-2">
                {BOOK_THEMES.map((theme) => {
                  const active = theme.id === selectedThemeId;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      aria-label={theme.label}
                      aria-pressed={active}
                      data-tooltip={theme.label}
                      onClick={() => onSelectTheme(theme.id)}
                      style={{ backgroundColor: theme.swatch }}
                      className={`h-5 w-5 cursor-pointer rounded-full border transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982] ${
                        active
                          ? 'scale-110 border-[#d7b982] ring-2 ring-[#d7b982]/70 ring-offset-2 ring-offset-[#11151e]'
                          : 'border-white/25'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Content switches (hide QR switch in compact timeline mode) */}
            <div
              role="group"
              aria-label="导出内容选项"
              className={`mt-3 grid gap-1 sm:gap-1.5 ${isCompactTimeline ? 'grid-cols-4' : 'grid-cols-5'}`}
            >
              {!isCompactTimeline ? (
                <button
                  type="button"
                  role="switch"
                  aria-checked={showQr}
                  aria-label="包含二维码"
                  data-testid="fs-qr-toggle"
                  onClick={onToggleQr}
                  className={`inline-flex h-8 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border px-1 text-[10.5px] tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982] sm:gap-1 sm:px-1.5 sm:text-[11px] sm:tracking-wider ${
                    showQr
                      ? 'border-[#d7b982]/60 bg-[#d7b982]/24 font-medium text-[#f5e3be]'
                      : 'border-white/14 bg-white/5 text-[#aeb6c4] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <QrCode className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  <span>二维码</span>
                </button>
              ) : null}

              <button
                type="button"
                role="switch"
                aria-checked={!hideQuestion}
                aria-label="包含提问"
                data-testid="fs-show-question-toggle"
                onClick={onToggleQuestion}
                className={`inline-flex h-8 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border px-1 text-[10.5px] tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982] sm:gap-1 sm:px-1.5 sm:text-[11px] sm:tracking-wider ${
                  !hideQuestion
                    ? 'border-[#d7b982]/60 bg-[#d7b982]/24 font-medium text-[#f5e3be]'
                    : 'border-white/14 bg-white/5 text-[#aeb6c4] hover:bg-white/10 hover:text-white'
                }`}
              >
                <HelpCircle className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                <span>提问</span>
              </button>

              <div ref={timeMenuRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={isTimeMenuOpen}
                  aria-label="选择时间纪年方式"
                  data-testid="fs-show-time-toggle"
                  onClick={() => setIsTimeMenuOpen((prev) => !prev)}
                  className={`inline-flex h-8 w-full cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border px-1 text-[10.5px] tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982] sm:px-1.5 sm:text-[11px] sm:tracking-wider ${
                    !hideTime
                      ? 'border-[#d7b982]/60 bg-[#d7b982]/24 font-medium text-[#f5e3be]'
                      : 'border-white/14 bg-white/5 text-[#aeb6c4] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Clock className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                  <span>{hideTime ? '时间' : timeFormat === 'gregorian' ? '公元' : '干支'}</span>
                  <ChevronDown
                    className={`h-2.5 w-2.5 shrink-0 opacity-70 transition-transform ${isTimeMenuOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {isTimeMenuOpen ? (
                  <div
                    role="menu"
                    aria-label="时间格式选项"
                    className="absolute bottom-full left-1/2 z-40 mb-1.5 w-32 -translate-x-1/2 rounded-xl border border-white/18 bg-[#11151e]/95 p-1 text-[#f2ede2] shadow-[0_14px_34px_rgba(0,0,0,0.65)] backdrop-blur-xl"
                  >
                    {(
                      [
                        { id: 'ganzhi', label: '干支纪年' },
                        { id: 'gregorian', label: '公元纪年' },
                        { id: 'hidden', label: '隐藏时间' },
                      ] as const
                    ).map((option) => {
                      const selected =
                        option.id === 'hidden'
                          ? hideTime
                          : !hideTime && timeFormat === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={selected}
                          onClick={() => {
                            onSelectTimeOption(option.id);
                            setIsTimeMenuOpen(false);
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11px] transition-colors ${
                            selected
                              ? 'border-[#d7b982]/50 bg-[#d7b982]/22 font-medium text-[#f5e3be]'
                              : 'text-[#d6dce6] hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <span>{option.label}</span>
                          {selected ? <Check className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={showNote}
                aria-label="包含批注"
                data-testid="fs-show-note-toggle"
                onClick={onToggleNote}
                className={`inline-flex h-8 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border px-1 text-[10.5px] tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982] sm:gap-1 sm:px-1.5 sm:text-[11px] sm:tracking-wider ${
                  showNote
                    ? 'border-[#d7b982]/60 bg-[#d7b982]/24 font-medium text-[#f5e3be]'
                    : 'border-white/14 bg-white/5 text-[#aeb6c4] hover:bg-white/10 hover:text-white'
                }`}
              >
                <PenLine className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                <span>批注</span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={showStatus}
                aria-label="包含书签与解决状态"
                data-testid="fs-show-status-toggle"
                data-tooltip="书签与解决状态"
                onClick={onToggleStatus}
                className={`inline-flex h-8 cursor-pointer items-center justify-center gap-0.5 whitespace-nowrap rounded-xl border px-1 text-[10.5px] tracking-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982] sm:gap-1 sm:px-1.5 sm:text-[11px] sm:tracking-wider ${
                  showStatus
                    ? 'border-[#d7b982]/60 bg-[#d7b982]/24 font-medium text-[#f5e3be]'
                    : 'border-white/14 bg-white/5 text-[#aeb6c4] hover:bg-white/10 hover:text-white'
                }`}
              >
                <BookmarkCheck className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                <span>状态</span>
              </button>
            </div>
          </div>
        ) : null}

        <div ref={dockControlsRef} className="pointer-events-auto flex max-w-full items-center gap-2">
          <div
            role="toolbar"
            aria-label="预览缩放与操作控制"
            className="inline-flex items-center gap-0.5 rounded-full border border-white/18 bg-black/48 px-1.5 py-1 text-xs text-[#f2ede2] shadow-[0_12px_32px_rgba(0,0,0,0.58)] backdrop-blur-2xl"
          >
            {canStepSeries ? (
              <>
                <button
                  type="button"
                  data-testid="fs-series-prev"
                  disabled={activeSeriesIndex <= 0}
                  aria-label="上一张签卡"
                  data-tooltip="上一张"
                  onClick={() => onChangeSeriesIndex?.(activeSeriesIndex - 1)}
                  className="inline-flex h-8 w-7 cursor-pointer items-center justify-center rounded-full text-[#e4dccb] transition-colors hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="min-w-[2.4rem] text-center font-mono text-[11px] tabular-nums text-[#e8e2d5]">
                  {activeSeriesIndex + 1}/{seriesCount}
                </span>
                <button
                  type="button"
                  data-testid="fs-series-next"
                  disabled={activeSeriesIndex >= seriesCount - 1}
                  aria-label="下一张签卡"
                  data-tooltip="下一张"
                  onClick={() => onChangeSeriesIndex?.(activeSeriesIndex + 1)}
                  className="inline-flex h-8 w-7 cursor-pointer items-center justify-center rounded-full text-[#e4dccb] transition-colors hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="mx-1 h-4 w-px bg-white/15" aria-hidden="true" />
              </>
            ) : null}

            <button
              type="button"
              data-testid="keepsake-zoom-out"
              disabled={zoom <= MIN_PREVIEW_ZOOM + 0.001}
              aria-label="缩小预览"
              data-tooltip="缩小"
              onClick={() => applyZoom(stepZoom(zoomRef.current, -1))}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#e4dccb] transition-colors hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="keepsake-zoom-level"
              aria-label={`当前缩放 ${formatZoomPercent(zoom)}，点击重置为 100%`}
              data-tooltip="重置 100%"
              onClick={resetView}
              className="inline-flex h-8 min-w-[3.1rem] cursor-pointer items-center justify-center rounded-full px-1.5 font-mono text-[11px] tracking-wider text-[#f2ede2] tabular-nums transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982]"
            >
              {formatZoomPercent(zoom)}
            </button>

            <button
              type="button"
              data-testid="keepsake-zoom-in"
              disabled={zoom >= MAX_PREVIEW_ZOOM - 0.001}
              aria-label="放大预览"
              data-tooltip="放大"
              onClick={() => applyZoom(stepZoom(zoomRef.current, 1))}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#e4dccb] transition-colors hover:bg-white/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982] disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <span className="mx-1 h-4 w-px bg-white/15" aria-hidden="true" />

            <button
              type="button"
              data-testid="keepsake-fullscreen-download"
              aria-label="下载当前图片"
              data-tooltip="下载"
              onClick={onDownload}
              className="inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-full px-2.5 text-[11px] tracking-wider text-[#e9d3a3] transition-colors hover:bg-[#d7b982]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982]"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">下载</span>
            </button>
          </div>

          {/* Frosted corner toggle button for live editing options */}
          <button
            type="button"
            data-testid="keepsake-fullscreen-options-toggle"
            aria-label={isEditorOpen ? '收起样式选项' : '打开样式选项'}
            aria-expanded={isEditorOpen}
            data-tooltip={isEditorOpen ? '收起选项' : '样式选项'}
            onClick={() => setIsEditorOpen((prev) => !prev)}
            className={`inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border shadow-[0_12px_32px_rgba(0,0,0,0.58)] backdrop-blur-2xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982] ${
              isEditorOpen
                ? 'border-[#d7b982]/65 bg-[#d7b982]/28 text-[#f7e7c4]'
                : 'border-white/18 bg-black/48 text-[#e8e2d5] hover:border-white/35 hover:bg-black/62 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </dialog>
  );
}
