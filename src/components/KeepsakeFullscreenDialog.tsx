import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Minus, Plus, X } from 'lucide-react';
import type { KeepsakeShareMode } from '../types/oracle';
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

interface KeepsakeFullscreenDialogProps {
  isOpen: boolean;
  sourceCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  mode: KeepsakeShareMode;
  themeLabel: string;
  imageAlt: string;
  onDownload: () => void;
  onClose: () => void;
}

export function KeepsakeFullscreenDialog({
  isOpen,
  sourceCanvasRef,
  mode,
  themeLabel,
  imageAlt,
  onDownload,
  onClose,
}: KeepsakeFullscreenDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const [hasSnapshot, setHasSnapshot] = useState(false);
  const [zoom, setZoom] = useState<number>(MIN_PREVIEW_ZOOM);
  const [pan, setPan] = useState<PanOffset>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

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
    // Use unscaled layout dimensions (offsetWidth/offsetHeight ignores CSS transform scale)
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

  // Copy the live keepsake canvas directly via drawImage for instant, zero-encode rendering
  useEffect(() => {
    const dest = previewCanvasRef.current;
    if (!isOpen) {
      if (dest) {
        dest.width = 0;
        dest.height = 0;
      }
      setHasSnapshot(false);
      resetView();
      return;
    }

    const source = sourceCanvasRef.current;
    if (!dest || !source || source.width === 0 || source.height === 0) return;

    dest.width = source.width;
    dest.height = source.height;
    const ctx = dest.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, dest.width, dest.height);
    ctx.drawImage(source, 0, 0);
    setHasSnapshot(true);
  }, [isOpen, sourceCanvasRef, resetView]);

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

  // Keyboard shortcuts while fullscreen preview is open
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
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, applyZoom, resetView]);

  // Clamp pan cleanly if viewport resizes while zoomed
  useEffect(() => {
    if (!isOpen) return;
    const handleResize = () => {
      const { viewportW, viewportH, baseW, baseH } = getGeometry();
      const clamped = clampPanOffset(panRef.current, zoomRef.current, baseW, baseH, viewportW, viewportH);
      panRef.current = clamped;
      setPan(clamped);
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
      // In timeline mode at 1x, let plain vertical wheel scroll down the tall strip comfortably
      if (mode === 'timeline' && !isPinchWheel && zoomRef.current <= MIN_PREVIEW_ZOOM + 0.001) {
        return;
      }
      if (Math.abs(event.deltaY) < 1) return;
      event.preventDefault();
      const factor = isPinchWheel ? -event.deltaY * 0.012 : event.deltaY < 0 ? 0.35 : -0.35;
      applyZoom(zoomRef.current + factor, { x: event.clientX, y: event.clientY });
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [isOpen, mode, applyZoom]);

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

    // Handle quick double-tap toggle on touch screens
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

  const isZoomed = zoom > MIN_PREVIEW_ZOOM + 0.001;
  const modeLabel = mode === 'timeline' ? '同问时间线预览' : '单页签卡预览';

  return (
    <dialog
      ref={dialogRef}
      aria-label={modeLabel}
      data-testid="keepsake-fullscreen-dialog"
      data-zoom={String(zoom)}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      className="fixed inset-0 m-0 h-[100dvh] max-h-none w-screen max-w-none overflow-hidden border-0 bg-[#0b0d12]/96 p-0 text-[#f2ede2] backdrop:bg-transparent"
    >
      {/* Minimal top header */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-gradient-to-b from-black/75 via-black/35 to-transparent px-4 pb-6 pt-3.5 sm:px-6 sm:pt-4">
        <div className="pointer-events-auto flex min-w-0 items-baseline gap-2">
          <span className="font-oracle truncate text-sm font-medium tracking-widest text-[#f2ede2] sm:text-base">
            {modeLabel}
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
          className="pointer-events-auto inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-[#12161f]/90 text-[#e8e2d5] transition-colors hover:border-[#d7b982]/55 hover:bg-[#1a202c] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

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
          if (event.target === stageRef.current && !isZoomed) {
            onClose();
          }
        }}
        className={`paper-scroll relative flex h-full w-full select-none justify-center px-3 pb-24 pt-16 sm:px-6 ${
          mode === 'timeline' && !isZoomed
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
            mode === 'timeline'
              ? 'h-auto w-[min(92vw,540px)] max-w-none'
              : 'aspect-[3/4] h-auto max-h-[calc(100dvh-148px)] w-auto max-w-[92vw]'
          } ${hasSnapshot ? 'opacity-100' : 'opacity-0'} ${
            isDragging ? '' : 'transition-transform duration-150 ease-out'
          } ${isZoomed ? '' : 'cursor-zoom-in'}`}
        />
      </div>

      {/* Quiet bottom zoom control dock */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center bg-gradient-to-t from-black/75 via-black/30 to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6">
        <div
          role="toolbar"
          aria-label="预览缩放控制"
          className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#12161f]/95 px-1.5 py-1 text-xs text-[#f2ede2] shadow-[0_10px_28px_rgba(0,0,0,0.55)]"
        >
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
            className="inline-flex h-8 min-w-[3.25rem] cursor-pointer items-center justify-center rounded-full px-2 font-mono text-[11px] tracking-wider text-[#f2ede2] tabular-nums transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982]"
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
            className="inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-full px-2.5 text-[11px] tracking-wider text-[#e9d3a3] transition-colors hover:bg-[#d7b982]/18 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982]"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>下载</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}
