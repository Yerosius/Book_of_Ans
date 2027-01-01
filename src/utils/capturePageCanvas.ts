/**
 * Lightweight synchronous DOM-to-Canvas snapshotter for book pages.
 * Captures the exact paper gradient, fiber grain, borders, buttons, inline SVG
 * icons, and wrapped typography onto an offscreen canvas so pixel-level thermal
 * scorching and carbonization blend directly into the real page image.
 *
 * Supports capturing several elements (e.g. the spread plus side bookmark tabs
 * and the portrait page-switch dock) into one unified canvas so the burn
 * animation consumes the entire book as a single sheet.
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

function parseRadiusPx(raw: string, refSize: number): number {
  if (!raw) return 0;
  const val = parseFloat(raw);
  if (!Number.isFinite(val) || val <= 0) return 0;
  if (raw.includes('%')) return (val / 100) * refSize;
  return val;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  tl: number,
  tr: number = tl,
  br: number = tl,
  bl: number = tl,
): void {
  const maxR = Math.min(w / 2, h / 2);
  const rTL = Math.max(0, Math.min(tl, maxR));
  const rTR = Math.max(0, Math.min(tr, maxR));
  const rBR = Math.max(0, Math.min(br, maxR));
  const rBL = Math.max(0, Math.min(bl, maxR));
  ctx.beginPath();
  ctx.moveTo(x + rTL, y);
  ctx.lineTo(x + w - rTR, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rTR);
  ctx.lineTo(x + w, y + h - rBR);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rBR, y + h);
  ctx.lineTo(x + rBL, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rBL);
  ctx.lineTo(x, y + rTL);
  ctx.quadraticCurveTo(x, y, x + rTL, y);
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
    const px = (i * 73.13) % w;
    const py = (i * 41.97 + Math.floor(i / 29) * 17.3) % h;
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
  color?: string,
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

  const svgColor = color ?? (window.getComputedStyle(svg).color || '#231d17');
  const strokeWidth = parseFloat(svg.getAttribute('stroke-width') || '2') || 2;
  const svgFill = svg.getAttribute('fill');

  ctx.save();
  ctx.translate(rect.left - rootRect.left, rect.top - rootRect.top);
  ctx.scale(sx, sy);
  ctx.strokeStyle = svgColor;
  ctx.fillStyle = svgFill === 'currentColor' ? svgColor : 'transparent';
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

interface GradientStop {
  color: string;
  position: number | null;
}

/** Extracts color stops and direction from a computed CSS `linear-gradient(...)` value. */
function parseLinearGradient(backgroundImage: string): {
  horizontal: boolean;
  stops: GradientStop[];
} | null {
  const start = backgroundImage.indexOf('linear-gradient(');
  if (start < 0) return null;
  const innerStart = start + 'linear-gradient('.length;
  let depth = 1;
  let end = innerStart;
  while (end < backgroundImage.length && depth > 0) {
    const ch = backgroundImage[end];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    end += 1;
  }
  const inner = backgroundImage.slice(innerStart, depth === 0 ? end - 1 : end);
  const stops: GradientStop[] = [];
  const colorRe = /rgba?\([^)]+\)/g;
  let match: RegExpExecArray | null;
  while ((match = colorRe.exec(inner))) {
    const color = match[0];
    const tail = inner.slice(match.index + color.length);
    const pctMatch = tail.match(/^\s+([\d.]+)%/);
    stops.push({
      color,
      position: pctMatch ? Number(pctMatch[1]) / 100 : null,
    });
  }
  if (stops.length < 2) return null;
  const horizontal = /90deg|to right/.test(inner);
  return { horizontal, stops };
}

function paintGradientFill(
  ctx: CanvasRenderingContext2D,
  backgroundImage: string,
  x: number,
  y: number,
  w: number,
  h: number,
  tl: number,
  tr: number = tl,
  br: number = tl,
  bl: number = tl,
): boolean {
  const parsed = parseLinearGradient(backgroundImage);
  if (!parsed) return false;
  const { horizontal, stops } = parsed;
  const grad = horizontal
    ? ctx.createLinearGradient(x, y, x + w, y)
    : ctx.createLinearGradient(x, y, x, y + h);
  stops.forEach((stop, idx) => {
    const pos = stop.position ?? (stops.length > 1 ? idx / (stops.length - 1) : 0);
    grad.addColorStop(Math.max(0, Math.min(1, pos)), stop.color);
  });
  drawRoundedRectPath(ctx, x, y, w, h, tl, tr, br, bl);
  ctx.fillStyle = grad;
  ctx.fill();
  return true;
}

/** Rough per-glyph advance used to seed line breaks before Canvas verification. */
function estimateCharAdvance(ch: string, fontSize: number, letterSpacing: number): number {
  const code = ch.codePointAt(0) ?? 0;
  let em = 0.55;
  if (code >= 0x2e80 && code <= 0x9fff) em = 1;
  else if (code >= 0xf900 && code <= 0xfaff) em = 1;
  else if (code >= 0xff00 && code <= 0xffef) em = 1;
  else if (code >= 0x3000 && code <= 0x303f) em = 1;
  else if (ch === ' ') em = 0.28;
  else if (code >= 0x30 && code <= 0x39) em = 0.56;
  else if (code >= 0x41 && code <= 0x5a) em = 0.66;
  else if (code >= 0x61 && code <= 0x7a) em = 0.5;
  else if (ch === '.' || ch === ',' || ch === ':' || ch === ';' || ch === '!' || ch === '|' || ch === 'i' || ch === 'l') em = 0.3;
  else if (ch === 'm' || ch === 'w' || ch === 'M' || ch === 'W') em = 0.8;
  return fontSize * em + letterSpacing;
}

interface PaintContext {
  ctx: CanvasRenderingContext2D;
  isDark: boolean;
  styleCache: Map<Element, CSSStyleDeclaration>;
  textRange: Range;
}

function getCachedStyle(paint: PaintContext, el: Element): CSSStyleDeclaration {
  let style = paint.styleCache.get(el);
  if (!style) {
    style = window.getComputedStyle(el);
    paint.styleCache.set(el, style);
  }
  return style;
}

function isHiddenNode(style: CSSStyleDeclaration): boolean {
  return (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    Number(style.opacity) === 0
  );
}

function paintElementSubtree(
  paint: PaintContext,
  root: HTMLElement,
  rootRect: DOMRect,
): void {
  const { ctx, isDark } = paint;
  const cssW = rootRect.width;
  const cssH = rootRect.height;

  // 1. Paint visible element fills, borders, rules, and inputs
  const nodes: Element[] = [root];
  root.querySelectorAll('*').forEach((node) => nodes.push(node));

  for (let n = 0; n < nodes.length; n += 1) {
    const node = nodes[n];
    if (!(node instanceof HTMLElement)) continue;
    if (node.dataset.burnIgnore === 'true') continue;
    if (node.closest('[data-burn-ignore="true"]')) continue;

    const style = getCachedStyle(paint, node);
    if (isHiddenNode(style)) continue;

    const rect = node.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;

    const x = rect.left - rootRect.left;
    const y = rect.top - rootRect.top;
    if (y > cssH || y + rect.height < 0 || x > cssW || x + rect.width < 0) continue;

    const refRadius = Math.min(rect.width, rect.height);
    const rTL = parseRadiusPx(style.borderTopLeftRadius, refRadius);
    const rTR = parseRadiusPx(style.borderTopRightRadius, refRadius);
    const rBR = parseRadiusPx(style.borderBottomRightRadius, refRadius);
    const rBL = parseRadiusPx(style.borderBottomLeftRadius, refRadius);

    // Background color or CSS gradient (buttons, ribbon tabs, camera dock)
    const bg = parseRgba(style.backgroundColor);
    const bgImage = style.backgroundImage;
    const hasGradient = Boolean(bgImage && bgImage !== 'none' && bgImage.includes('gradient'));
    if (hasGradient && node.tagName === 'BUTTON') {
      const painted = paintGradientFill(
        ctx,
        bgImage,
        x,
        y,
        rect.width,
        rect.height,
        rTL,
        rTR,
        rBR,
        rBL,
      );
      if (!painted) {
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
        drawRoundedRectPath(ctx, x, y, rect.width, rect.height, rTL, rTR, rBR, rBL);
        ctx.fillStyle = grad;
        ctx.fill();
      }
    } else if (bg && bg.a > 0.02) {
      drawRoundedRectPath(ctx, x, y, rect.width, rect.height, rTL, rTR, rBR, rBL);
      ctx.fillStyle = `rgba(${bg.r},${bg.g},${bg.b},${bg.a})`;
      ctx.fill();
    }

    // Borders
    const bt = parseFloat(style.borderTopWidth) || 0;
    const bb = parseFloat(style.borderBottomWidth) || 0;
    const bl = parseFloat(style.borderLeftWidth) || 0;
    const br = parseFloat(style.borderRightWidth) || 0;
    const hasRoundedCorners = rTL > 0.5 || rTR > 0.5 || rBR > 0.5 || rBL > 0.5;

    if (bt > 0 && bb > 0 && bl > 0 && br > 0) {
      const bc = parseRgba(style.borderTopColor);
      if (bc && bc.a > 0.02) {
        drawRoundedRectPath(ctx, x + 0.5, y + 0.5, rect.width - 1, rect.height - 1, rTL, rTR, rBR, rBL);
        ctx.strokeStyle = `rgba(${bc.r},${bc.g},${bc.b},${bc.a})`;
        ctx.lineWidth = bt;
        ctx.stroke();
      }
    } else if (hasRoundedCorners && (bt > 0 || bb > 0 || bl > 0 || br > 0)) {
      // Three-sided rounded borders (e.g. right-edge tabs with border-l-0 rounded-r-xl)
      const strokeW = Math.max(bt, bb, bl, br);
      const bc = parseRgba(
        bt > 0
          ? style.borderTopColor
          : br > 0
            ? style.borderRightColor
            : bb > 0
              ? style.borderBottomColor
              : style.borderLeftColor,
      );
      if (bc && bc.a > 0.02) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(
          bl > 0 ? x - 1 : x + 0.1,
          bt > 0 ? y - 1 : y + 0.1,
          rect.width + (bl > 0 ? 1 : -0.1) + (br > 0 ? 1 : -0.1),
          rect.height + (bt > 0 ? 1 : -0.1) + (bb > 0 ? 1 : -0.1),
        );
        ctx.clip();
        drawRoundedRectPath(
          ctx,
          x + strokeW * 0.5,
          y + strokeW * 0.5,
          rect.width - strokeW,
          rect.height - strokeW,
          rTL,
          rTR,
          rBR,
          rBL,
        );
        ctx.strokeStyle = `rgba(${bc.r},${bc.g},${bc.b},${bc.a})`;
        ctx.lineWidth = strokeW;
        ctx.stroke();
        ctx.restore();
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
      if (bl > 0) {
        const bc = parseRgba(style.borderLeftColor);
        if (bc && bc.a > 0.02) {
          ctx.fillStyle = `rgba(${bc.r},${bc.g},${bc.b},${bc.a})`;
          ctx.fillRect(x, y, bl, rect.height);
        }
      }
      if (br > 0) {
        const bc = parseRgba(style.borderRightColor);
        if (bc && bc.a > 0.02) {
          ctx.fillStyle = `rgba(${bc.r},${bc.g},${bc.b},${bc.a})`;
          ctx.fillRect(x + rect.width - br, y, br, rect.height);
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
  }

  // 2. Draw inline SVG icons
  const svgs = root.querySelectorAll('svg');
  for (let s = 0; s < svgs.length; s += 1) {
    const svg = svgs[s];
    if (svg.closest('[data-burn-ignore="true"]')) continue;
    const style = getCachedStyle(paint, svg);
    if (isHiddenNode(style)) continue;
    drawInlineSvgIcon(ctx, svg, rootRect, style.color);
  }

  // 3. Draw every visible wrapped text line segment precisely
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = paint.textRange;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node.textContent;
    if (!text || !text.trim()) continue;
    const parent = node.parentElement;
    if (!parent || parent.closest('[data-burn-ignore="true"]')) continue;

    const style = getCachedStyle(paint, parent);
    if (isHiddenNode(style)) continue;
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
    range.selectNodeContents(node);
    const rects = range.getClientRects();

    if (rects.length <= 1) {
      const r = rects[0];
      if (r && r.width > 0 && r.height > 0) {
        const baselineOffset = (r.height - fontSizePx) * 0.45;
        ctx.fillText(text, r.left - rootRect.left, r.top - rootRect.top + baselineOffset);
      }
    } else {
      // Multi-line wrapped text: one DOM layout pass yields the visual line boxes;
      // line breaks are then reconstructed with Canvas measureText (no per-character
      // DOM Range queries, which cost tens of milliseconds on text-heavy spreads).
      const lines: Array<{ top: number; left: number; height: number; width: number }> = [];
      for (let ri = 0; ri < rects.length; ri += 1) {
        const r = rects[ri];
        if (r.width <= 0 || r.height <= 0) continue;
        const last = lines[lines.length - 1];
        if (!last || Math.abs(r.top - last.top) > fontSizePx * 0.5) {
          lines.push({ top: r.top, left: r.left, height: r.height, width: r.width });
        } else {
          if (r.left < last.left) last.left = r.left;
          const right = Math.max(last.left + last.width, r.left + r.width);
          last.width = right - last.left;
        }
      }

      let cursor = 0;
      for (let li = 0; li < lines.length; li += 1) {
        const line = lines[li];
        const bo = (line.height - fontSizePx) * 0.45;
        const drawY = line.top - rootRect.top + bo;
        const drawX = line.left - rootRect.left;
        if (li === lines.length - 1) {
          const seg = text.slice(cursor);
          if (seg.trim()) ctx.fillText(seg, drawX, drawY);
          break;
        }
        // Seed the line break with fast glyph metrics, then verify against real
        // Canvas shaping (1-3 whole-substring measurements instead of per-char work).
        const maxWidth = line.width + 0.6;
        const letterSpacingPx = parseFloat(letterSpacing) || 0;
        let segEnd = cursor;
        let estimate = 0;
        while (segEnd < text.length) {
          const adv = estimateCharAdvance(text[segEnd], fontSizePx, letterSpacingPx);
          if (segEnd > cursor && estimate + adv > maxWidth) break;
          estimate += adv;
          segEnd += 1;
        }
        if (segEnd === cursor) segEnd = Math.min(text.length, cursor + 1);

        // Verify with the real font and nudge the boundary by at most a few glyphs
        if (segEnd < text.length) {
          let measured = ctx.measureText(text.slice(cursor, segEnd)).width;
          let guard = 0;
          while (measured > maxWidth && segEnd > cursor + 1 && guard < 6) {
            segEnd -= 1;
            measured = ctx.measureText(text.slice(cursor, segEnd)).width;
            guard += 1;
          }
          guard = 0;
          while (segEnd < text.length && guard < 6) {
            const nextWidth = ctx.measureText(text.slice(cursor, segEnd + 1)).width;
            if (nextWidth > maxWidth + 0.4) break;
            segEnd += 1;
            measured = nextWidth;
            guard += 1;
          }
        }
        if (segEnd > cursor) {
          const seg = text.slice(cursor, segEnd);
          if (seg.trim()) ctx.fillText(seg, drawX, drawY);
          cursor = segEnd;
        }
      }
    }

    ctx.restore();
  }
}

export interface CapturedPageSnapshot {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  isDark: boolean;
}

export interface CaptureTarget {
  element: HTMLElement;
  /** Draw an opaque paper surface behind this target (omit for UI chrome on transparent ground) */
  paper?: 'left' | 'right' | 'spread';
  /** Paint only this element's own surface (fill/gradient/border), skipping child elements */
  surfaceOnly?: boolean;
}

export interface CapturedMultiSnapshot extends CapturedPageSnapshot {
  /** Union bounds of all captured targets in viewport (CSS px) coordinates */
  bounds: { left: number; top: number; width: number; height: number };
}

/**
 * Renders one or more elements into a single transparent-backed canvas sized
 * for fast 60fps per-pixel combustion blending. Elements keep their exact
 * relative positions inside the union bounds.
 */
export function captureTargetsToCanvas(
  targets: CaptureTarget[],
  maxSimWidth: number = 500,
): CapturedMultiSnapshot | null {
  if (typeof document === 'undefined') return null;
  const isDark = document.documentElement.classList.contains('dark');

  const measured: Array<{
    element: HTMLElement;
    paper?: CaptureTarget['paper'];
    surfaceOnly?: boolean;
    rect: DOMRect;
  }> = [];
  for (const target of targets) {
    if (!target.element || !target.element.isConnected) continue;
    const rect = target.element.getBoundingClientRect();
    if (rect.width <= 0.5 || rect.height <= 0.5) continue;
    measured.push({
      element: target.element,
      paper: target.paper,
      surfaceOnly: target.surfaceOnly,
      rect,
    });
  }
  if (measured.length === 0) return null;

  let minLeft = Infinity;
  let minTop = Infinity;
  let maxRight = -Infinity;
  let maxBottom = -Infinity;
  for (const item of measured) {
    if (item.rect.left < minLeft) minLeft = item.rect.left;
    if (item.rect.top < minTop) minTop = item.rect.top;
    if (item.rect.right > maxRight) maxRight = item.rect.right;
    if (item.rect.bottom > maxBottom) maxBottom = item.rect.bottom;
  }

  const boundsWidth = Math.max(1, maxRight - minLeft);
  const boundsHeight = Math.max(1, maxBottom - minTop);
  const simW = Math.max(120, Math.min(maxSimWidth, Math.round(boundsWidth)));
  const scale = simW / boundsWidth;
  const simH = Math.max(120, Math.round(boundsHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = simW;
  canvas.height = simH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      canvas,
      width: simW,
      height: simH,
      isDark,
      bounds: { left: minLeft, top: minTop, width: boundsWidth, height: boundsHeight },
    };
  }

  ctx.save();
  ctx.scale(scale, scale);

  const paint: PaintContext = {
    ctx,
    isDark,
    styleCache: new Map(),
    textRange: document.createRange(),
  };

  for (const item of measured) {
    ctx.save();
    ctx.translate(item.rect.left - minLeft, item.rect.top - minTop);
    const itemStyle = getCachedStyle(paint, item.element);
    const refRadius = Math.min(item.rect.width, item.rect.height);
    const itemTL = parseRadiusPx(itemStyle.borderTopLeftRadius, refRadius);
    const itemTR = parseRadiusPx(itemStyle.borderTopRightRadius, refRadius);
    const itemBR = parseRadiusPx(itemStyle.borderBottomRightRadius, refRadius);
    const itemBL = parseRadiusPx(itemStyle.borderBottomLeftRadius, refRadius);
    const hasItemRadius = itemTL > 0.5 || itemTR > 0.5 || itemBR > 0.5 || itemBL > 0.5;
    const clipsOverflow =
      Boolean(item.paper) ||
      itemStyle.overflow === 'hidden' ||
      itemStyle.overflow === 'clip' ||
      itemStyle.overflowX === 'hidden' ||
      itemStyle.overflowX === 'clip';
    if (hasItemRadius) {
      drawRoundedRectPath(
        ctx,
        0,
        0,
        item.rect.width,
        item.rect.height,
        itemTL,
        itemTR,
        itemBR,
        itemBL,
      );
      ctx.clip();
    } else if (clipsOverflow) {
      ctx.beginPath();
      ctx.rect(0, 0, item.rect.width, item.rect.height);
      ctx.clip();
    }

    if (item.paper === 'spread') {
      const halfW = item.rect.width / 2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, halfW, item.rect.height);
      ctx.clip();
      drawPaperSurface(ctx, halfW, item.rect.height, 'left', isDark);
      ctx.restore();

      ctx.save();
      ctx.translate(halfW, 0);
      ctx.beginPath();
      ctx.rect(0, 0, halfW, item.rect.height);
      ctx.clip();
      drawPaperSurface(ctx, halfW, item.rect.height, 'right', isDark);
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
      ctx.fillRect(halfW - 28, 0, 56, item.rect.height);
    } else if (item.paper) {
      drawPaperSurface(ctx, item.rect.width, item.rect.height, item.paper, isDark);
    }

    if (item.surfaceOnly) {
      const bg = parseRgba(itemStyle.backgroundColor);
      if (bg && bg.a > 0.02) {
        drawRoundedRectPath(
          ctx,
          0,
          0,
          item.rect.width,
          item.rect.height,
          itemTL,
          itemTR,
          itemBR,
          itemBL,
        );
        ctx.fillStyle = `rgba(${bg.r},${bg.g},${bg.b},${bg.a})`;
        ctx.fill();
      }
    } else {
      paintElementSubtree(paint, item.element, item.rect);
    }
    ctx.restore();
  }

  ctx.restore();
  return {
    canvas,
    width: simW,
    height: simH,
    isDark,
    bounds: { left: minLeft, top: minTop, width: boundsWidth, height: boundsHeight },
  };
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
  const captured = captureTargetsToCanvas([{ element: root, paper: side }], maxSimWidth);
  if (!captured) {
    const canvas = document.createElement('canvas');
    return {
      canvas,
      width: 1,
      height: 1,
      isDark:
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
    };
  }
  return {
    canvas: captured.canvas,
    width: captured.width,
    height: captured.height,
    isDark: captured.isDark,
  };
}
