/**
 * Lightweight synchronous DOM-to-Canvas snapshotter for book pages.
 * Captures the exact paper gradient, fiber grain, borders, buttons, inline SVG
 * icons, and wrapped typography onto an offscreen canvas so pixel-level thermal
 * scorching and carbonization blend directly into the real page image.
 */

function parseRgba(color: string): { r: number; g: number; b: number; a: number } | null {
  const match = color.match(
    /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/,
  );
  if (!match) return null;
  return {
    r: Number(match[1]),
    g: Number(match[2]),
    b: Number(match[3]),
    a: match[4] === undefined ? 1 : Number(match[4]),
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawPaperSurface(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  side: 'left' | 'right',
  isDark: boolean,
): void {
  ctx.save();
  if (isDark) {
    ctx.fillStyle = '#141923';
    ctx.fillRect(0, 0, w, h);
    const linear =
      side === 'left'
        ? ctx.createLinearGradient(0, 0, w, 0)
        : ctx.createLinearGradient(w, 0, 0, 0);
    linear.addColorStop(0, 'rgba(5, 8, 14, 0.56)');
    linear.addColorStop(0.16, 'rgba(36, 46, 66, 0.28)');
    linear.addColorStop(0.58, 'rgba(26, 33, 46, 0.14)');
    linear.addColorStop(0.92, 'rgba(9, 13, 22, 0.34)');
    linear.addColorStop(1, 'rgba(3, 5, 10, 0.68)');
    ctx.fillStyle = linear;
    ctx.fillRect(0, 0, w, h);

    const cx = side === 'left' ? w * 0.36 : w * 0.64;
    const rad = ctx.createRadialGradient(cx, h * 0.26, 0, cx, h * 0.26, Math.max(w, h) * 0.62);
    rad.addColorStop(0, 'rgba(215, 185, 130, 0.065)');
    rad.addColorStop(1, 'rgba(215, 185, 130, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = '#f6f1e4';
    ctx.fillRect(0, 0, w, h);
    const linear =
      side === 'left'
        ? ctx.createLinearGradient(0, 0, w, 0)
        : ctx.createLinearGradient(w, 0, 0, 0);
    linear.addColorStop(0, 'rgba(176, 154, 122, 0.24)');
    linear.addColorStop(0.1, 'rgba(255, 252, 244, 0.62)');
    linear.addColorStop(0.6, 'rgba(250, 244, 230, 0.18)');
    linear.addColorStop(0.92, 'rgba(116, 92, 62, 0.14)');
    linear.addColorStop(1, 'rgba(54, 38, 22, 0.28)');
    ctx.fillStyle = linear;
    ctx.fillRect(0, 0, w, h);

    const cx = side === 'left' ? w * 0.38 : w * 0.62;
    const rad = ctx.createRadialGradient(cx, h * 0.28, 0, cx, h * 0.28, Math.max(w, h) * 0.62);
    rad.addColorStop(0, 'rgba(255, 252, 246, 0.72)');
    rad.addColorStop(1, 'rgba(255, 252, 246, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle cotton-rag fiber grain so scorching reveals authentic paper texture
  const grainCount = Math.min(2600, Math.round((w * h) / 48));
  for (let i = 0; i < grainCount; i += 1) {
    const px = ((i * 73.13) % w);
    const py = ((i * 41.97 + Math.floor(i / 29) * 17.3) % h);
    const isLightSpeck = (i & 1) === 0;
    ctx.fillStyle = isDark
      ? isLightSpeck
        ? 'rgba(220,210,192,0.025)'
        : 'rgba(4,6,12,0.07)'
      : isLightSpeck
        ? 'rgba(255,252,245,0.22)'
        : 'rgba(128,104,74,0.045)';
    ctx.fillRect(px, py, (i % 3) + 1, 1);
  }
  ctx.restore();
}

function drawInlineSvgIcon(
  ctx: CanvasRenderingContext2D,
  svg: SVGSVGElement,
  rootRect: DOMRect,
): void {
  const rect = svg.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const viewBox = (svg.getAttribute('viewBox') ?? '0 0 24 24')
    .split(/[\s,]+/)
    .map(Number);
  const vbW = viewBox[2] || 24;
  const vbH = viewBox[3] || 24;
  const sx = rect.width / vbW;
  const sy = rect.height / vbH;

  const style = window.getComputedStyle(svg);
  const color = style.color || '#231d17';
  const strokeWidth = parseFloat(svg.getAttribute('stroke-width') || style.strokeWidth || '2') || 2;
  const svgFill = svg.getAttribute('fill');

  ctx.save();
  ctx.translate(rect.left - rootRect.left, rect.top - rootRect.top);
  ctx.scale(sx, sy);
  ctx.strokeStyle = color;
  ctx.fillStyle = svgFill === 'currentColor' ? color : 'transparent';
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const shapes = svg.querySelectorAll('path, line, rect, circle, polyline, polygon');
  shapes.forEach((el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'path') {
      const d = el.getAttribute('d');
      if (!d) return;
      const p = new Path2D(d);
      if (svgFill === 'currentColor') ctx.fill(p);
      ctx.stroke(p);
    } else if (tag === 'line') {
      ctx.beginPath();
      ctx.moveTo(Number(el.getAttribute('x1') || 0), Number(el.getAttribute('y1') || 0));
      ctx.lineTo(Number(el.getAttribute('x2') || 0), Number(el.getAttribute('y2') || 0));
      ctx.stroke();
    } else if (tag === 'circle') {
      ctx.beginPath();
      ctx.arc(
        Number(el.getAttribute('cx') || 0),
        Number(el.getAttribute('cy') || 0),
        Number(el.getAttribute('r') || 0),
        0,
        Math.PI * 2,
      );
      if (svgFill === 'currentColor') ctx.fill();
      ctx.stroke();
    } else if (tag === 'rect') {
      const rx = Number(el.getAttribute('x') || 0);
      const ry = Number(el.getAttribute('y') || 0);
      const rw = Number(el.getAttribute('width') || 0);
      const rh = Number(el.getAttribute('height') || 0);
      const rr = Number(el.getAttribute('rx') || 0);
      drawRoundedRectPath(ctx, rx, ry, rw, rh, rr);
      if (svgFill === 'currentColor') ctx.fill();
      ctx.stroke();
    } else if (tag === 'polyline' || tag === 'polygon') {
      const pts = (el.getAttribute('points') || '')
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      if (pts.length >= 4) {
        ctx.beginPath();
        ctx.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) {
          ctx.lineTo(pts[i], pts[i + 1]);
        }
        if (tag === 'polygon') ctx.closePath();
        if (svgFill === 'currentColor') ctx.fill();
        ctx.stroke();
      }
    }
  });

  ctx.restore();
}

export interface CapturedPageSnapshot {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  isDark: boolean;
}

/**
 * Renders the given page `<section>` element into a crisp offscreen canvas
 * sized for fast 60fps per-pixel combustion blending.
 */
export function captureElementToCanvas(
  root: HTMLElement,
  side: 'left' | 'right' | 'spread',
  maxSimWidth: number = side === 'spread' ? 460 : 340,
): CapturedPageSnapshot {
  const rootRect = root.getBoundingClientRect();
  const cssW = Math.max(1, rootRect.width);
  const cssH = Math.max(1, rootRect.height);
  const isDark = document.documentElement.classList.contains('dark');

  const simW = Math.max(120, Math.min(maxSimWidth, Math.round(cssW)));
  const scale = simW / cssW;
  const simH = Math.max(120, Math.round(cssH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = simW;
  canvas.height = simH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { canvas, width: simW, height: simH, isDark };
  }

  ctx.save();
  ctx.scale(scale, scale);

  // 1. Authentic paper base & fiber grain (split left/right + spine crease for full-spread burn)
  if (side === 'spread') {
    const halfW = cssW / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, halfW, cssH);
    ctx.clip();
    drawPaperSurface(ctx, halfW, cssH, 'left', isDark);
    ctx.restore();

    ctx.save();
    ctx.translate(halfW, 0);
    ctx.beginPath();
    ctx.rect(0, 0, halfW, cssH);
    ctx.clip();
    drawPaperSurface(ctx, halfW, cssH, 'right', isDark);
    ctx.restore();

    // Soft center spine gutter crease shadow
    const gutter = ctx.createLinearGradient(halfW - 28, 0, halfW + 28, 0);
    if (isDark) {
      gutter.addColorStop(0, 'rgba(0,0,0,0)');
      gutter.addColorStop(0.47, 'rgba(2,4,10,0.48)');
      gutter.addColorStop(0.5, 'rgba(0,0,0,0.78)');
      gutter.addColorStop(0.53, 'rgba(2,4,10,0.48)');
      gutter.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      gutter.addColorStop(0, 'rgba(44,30,16,0)');
      gutter.addColorStop(0.47, 'rgba(44,30,16,0.18)');
      gutter.addColorStop(0.5, 'rgba(26,17,8,0.36)');
      gutter.addColorStop(0.53, 'rgba(44,30,16,0.18)');
      gutter.addColorStop(1, 'rgba(44,30,16,0)');
    }
    ctx.fillStyle = gutter;
    ctx.fillRect(halfW - 28, 0, 56, cssH);
  } else {
    drawPaperSurface(ctx, cssW, cssH, side, isDark);
  }

  // 2. Paint visible element fills, borders, rules, and inputs
  const elements = root.querySelectorAll('*');
  elements.forEach((node) => {
    if (!(node instanceof HTMLElement)) return;
    if (node.dataset.burnIgnore === 'true') return;
    if (node.closest('[data-burn-ignore="true"]')) return;

    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return;
    }

    const rect = node.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const x = rect.left - rootRect.left;
    const y = rect.top - rootRect.top;
    if (y > cssH || y + rect.height < 0) return;

    const radius = parseFloat(style.borderTopLeftRadius) || 0;

    // Background color or warm gold gradient button approximation
    const bg = parseRgba(style.backgroundColor);
    const hasGradient = style.backgroundImage && style.backgroundImage.includes('gradient');
    if (hasGradient && node.tagName === 'BUTTON') {
      const grad = ctx.createLinearGradient(x, y, x, y + rect.height);
      if (isDark) {
        grad.addColorStop(0, '#d7b982');
        grad.addColorStop(1, '#c5a468');
      } else if (rect.height <= 32) {
        grad.addColorStop(0, '#efe0be');
        grad.addColorStop(1, '#e4cd9a');
      } else {
        grad.addColorStop(0, '#d8b67b');
        grad.addColorStop(1, '#b98f4d');
      }
      drawRoundedRectPath(ctx, x, y, rect.width, rect.height, radius);
      ctx.fillStyle = grad;
      ctx.fill();
    } else if (bg && bg.a > 0.02) {
      drawRoundedRectPath(ctx, x, y, rect.width, rect.height, radius);
      ctx.fillStyle = `rgba(${bg.r},${bg.g},${bg.b},${bg.a})`;
      ctx.fill();
    }

    // Borders
    const bt = parseFloat(style.borderTopWidth) || 0;
    const bb = parseFloat(style.borderBottomWidth) || 0;
    const bl = parseFloat(style.borderLeftWidth) || 0;
    const br = parseFloat(style.borderRightWidth) || 0;

    if (bt > 0 && bb > 0 && bl > 0 && br > 0) {
      const bc = parseRgba(style.borderTopColor);
      if (bc && bc.a > 0.02) {
        drawRoundedRectPath(ctx, x + 0.5, y + 0.5, rect.width - 1, rect.height - 1, radius);
        ctx.strokeStyle = `rgba(${bc.r},${bc.g},${bc.b},${bc.a})`;
        ctx.lineWidth = bt;
        ctx.stroke();
      }
    } else {
      if (bt > 0) {
        const bc = parseRgba(style.borderTopColor);
        if (bc && bc.a > 0.02) {
          ctx.fillStyle = `rgba(${bc.r},${bc.g},${bc.b},${bc.a})`;
          ctx.fillRect(x, y, rect.width, bt);
        }
      }
      if (bb > 0) {
        const bc = parseRgba(style.borderBottomColor);
        if (bc && bc.a > 0.02) {
          ctx.fillStyle = `rgba(${bc.r},${bc.g},${bc.b},${bc.a})`;
          ctx.fillRect(x, y + rect.height - bb, rect.width, bb);
        }
      }
    }

    // Capture search input placeholder value if empty
    if (node instanceof HTMLInputElement && node.placeholder && !node.value) {
      ctx.save();
      ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      ctx.fillStyle = isDark ? 'rgba(111,121,140,0.9)' : 'rgba(142,130,115,0.9)';
      ctx.textBaseline = 'middle';
      ctx.fillText(node.placeholder, x + (parseFloat(style.paddingLeft) || 8), y + rect.height / 2);
      ctx.restore();
    } else if (node instanceof HTMLInputElement && node.value) {
      ctx.save();
      ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      ctx.fillStyle = style.color;
      ctx.textBaseline = 'middle';
      ctx.fillText(node.value, x + (parseFloat(style.paddingLeft) || 8), y + rect.height / 2);
      ctx.restore();
    }
  });

  // 3. Draw inline SVG icons
  const svgs = root.querySelectorAll('svg');
  svgs.forEach((svg) => {
    if (svg.closest('[data-burn-ignore="true"]')) return;
    const style = window.getComputedStyle(svg);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return;
    }
    drawInlineSvgIcon(ctx, svg, rootRect);
  });

  // 4. Draw every visible wrapped text line segment precisely via Range.getClientRects
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node.textContent;
    if (!text || !text.trim()) continue;
    const parent = node.parentElement;
    if (!parent || parent.closest('[data-burn-ignore="true"]')) continue;

    const style = window.getComputedStyle(parent);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      continue;
    }
    if (parent.classList.contains('sr-only')) continue;

    // Respect clipping scroll container (e.g. left list ul)
    const clipAncestor = parent.closest('.overflow-y-auto, .overflow-hidden');
    const clipRect =
      clipAncestor && clipAncestor !== root ? clipAncestor.getBoundingClientRect() : rootRect;

    ctx.save();
    ctx.beginPath();
    ctx.rect(
      Math.max(0, clipRect.left - rootRect.left),
      Math.max(0, clipRect.top - rootRect.top),
      clipRect.width,
      clipRect.height,
    );
    ctx.clip();

    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.fillStyle = style.color;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';

    const letterSpacing = style.letterSpacing;
    if ('letterSpacing' in ctx && letterSpacing && letterSpacing !== 'normal') {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = letterSpacing;
    }

    const fontSizePx = parseFloat(style.fontSize) || 14;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = range.getClientRects();

    if (rects.length <= 1) {
      const r = rects[0];
      if (r && r.width > 0 && r.height > 0) {
        const baselineOffset = (r.height - fontSizePx) * 0.45;
        ctx.fillText(text, r.left - rootRect.left, r.top - rootRect.top + baselineOffset);
      }
    } else {
      // Multi-line wrapped text: draw character-by-character grouped by visual line
      let lineStart = 0;
      let lineRectTop = -9999;
      let lineRectLeft = 0;
      let lineRectH = fontSizePx;
      for (let i = 0; i < text.length; i += 1) {
        range.setStart(node, i);
        range.setEnd(node, Math.min(text.length, i + 1));
        const cr = range.getBoundingClientRect();
        if (cr.width === 0 && cr.height === 0) continue;

        if (lineRectTop === -9999) {
          lineRectTop = cr.top;
          lineRectLeft = cr.left;
          lineRectH = cr.height;
          lineStart = i;
        } else if (Math.abs(cr.top - lineRectTop) > fontSizePx * 0.5) {
          const seg = text.slice(lineStart, i);
          const bo = (lineRectH - fontSizePx) * 0.45;
          ctx.fillText(seg, lineRectLeft - rootRect.left, lineRectTop - rootRect.top + bo);
          lineRectTop = cr.top;
          lineRectLeft = cr.left;
          lineRectH = cr.height;
          lineStart = i;
        }
      }
      if (lineRectTop !== -9999) {
        const seg = text.slice(lineStart);
        const bo = (lineRectH - fontSizePx) * 0.45;
        ctx.fillText(seg, lineRectLeft - rootRect.left, lineRectTop - rootRect.top + bo);
      }
    }

    ctx.restore();
  }

  ctx.restore();
  return { canvas, width: simW, height: simH, isDark };
}
