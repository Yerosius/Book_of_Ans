import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { MAX_QUESTION_LENGTH, pickRandomQuestion } from '../utils/oracle';
import {
  getSmokeParticleColor,
  spawnCharacterSmoke,
  stepSmokeParticles,
  type SmokeParticle,
} from '../utils/smokePhysics';

interface BrandedGlyph {
  key: number;
  char: string;
  isNew: boolean;
}

interface BrandedQuestionInputProps {
  value: string;
  disabled: boolean;
  errorId?: string;
  invalid?: boolean;
  reducedMotion?: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}

/**
 * Minimalist outline-only 3D isometric wireframe die matching the cover's
 * restrained brass line art (no face fills, crisp uniform stroke).
 */
function GoldenDie3D({ turns }: { turns: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-[20px] w-[20px] text-[#e0b86d]/85 transition-transform duration-500 ease-[cubic-bezier(0.22,1.2,0.36,1)]"
      style={{ transform: `rotate(${turns * 360}deg)` }}
    >
      {/* Isometric cube outer silhouette */}
      <path d="M12 2.75 20 7.35v9.3l-8 4.6-8-4.6v-9.3L12 2.75Z" />
      {/* Inner three visible edges meeting at center vertex */}
      <path d="M4 7.35 12 12l8-4.65M12 12v9.25" />

      {/* Minimal pinpoint pips: 1 top, 2 left, 3 right */}
      <circle cx="12" cy="7.3" r="0.85" fill="currentColor" stroke="none" />

      <circle cx="6.7" cy="11.6" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="9.3" cy="16.1" r="0.8" fill="currentColor" stroke="none" />

      <circle cx="17.8" cy="11.2" r="0.72" fill="currentColor" stroke="none" />
      <circle cx="16.0" cy="14.1" r="0.72" fill="currentColor" stroke="none" />
      <circle cx="14.2" cy="17.0" r="0.72" fill="currentColor" stroke="none" />
    </svg>
  );
}

function diffStrings(
  prev: string,
  next: string,
): { removed: Array<{ char: string; index: number }>; insertedStart: number; insertedEnd: number } {
  const prevArr = Array.from(prev);
  const nextArr = Array.from(next);
  let prefix = 0;
  while (prefix < prevArr.length && prefix < nextArr.length && prevArr[prefix] === nextArr[prefix]) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < prevArr.length - prefix &&
    suffix < nextArr.length - prefix &&
    prevArr[prevArr.length - 1 - suffix] === nextArr[nextArr.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const removed: Array<{ char: string; index: number }> = [];
  for (let i = prefix; i < prevArr.length - suffix; i += 1) {
    removed.push({ char: prevArr[i], index: i });
  }
  return {
    removed,
    insertedStart: prefix,
    insertedEnd: nextArr.length - suffix,
  };
}

/**
 * Computes exact pixel positions of characters within the centered multi-line input
 * so deleted characters release thermal smoke from their true physical coordinates.
 */
function measureGlyphCenter(
  text: string,
  targetIndex: number,
  containerWidth: number,
  containerHeight: number,
  ctx: CanvasRenderingContext2D,
): { x: number; y: number } {
  const fontSize = 18;
  const lineHeight = fontSize * 1.7;
  const letterSpacing = fontSize * 0.06;
  const usableWidth = Math.max(80, containerWidth - 80);
  ctx.font = `400 ${fontSize}px "Noto Serif SC Variable", "Noto Serif SC", "Songti SC", Georgia, serif`;

  const chars = Array.from(text);
  const lines: Array<Array<{ ch: string; idx: number; width: number }>> = [[]];

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (ch === '\n') {
      lines.push([]);
      continue;
    }
    const w = ctx.measureText(ch).width + letterSpacing;
    const currentLine = lines[lines.length - 1];
    const lineW = currentLine.reduce((sum, item) => sum + item.width, 0);
    if (currentLine.length > 0 && lineW + w > usableWidth) {
      lines.push([{ ch, idx: i, width: w }]);
    } else {
      currentLine.push({ ch, idx: i, width: w });
    }
  }

  const totalHeight = lines.length * lineHeight;
  const topY = (containerHeight - totalHeight) / 2;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const line = lines[lineIdx];
    const lineW = line.reduce((sum, item) => sum + item.width, 0);
    let cursorX = (containerWidth - lineW) / 2;
    for (let j = 0; j < line.length; j += 1) {
      const item = line[j];
      if (item.idx === targetIndex) {
        return {
          x: cursorX + item.width / 2,
          y: topY + lineIdx * lineHeight + lineHeight / 2,
        };
      }
      cursorX += item.width;
    }
  }

  return { x: containerWidth / 2, y: containerHeight / 2 };
}

const CANVAS_PAD_X = 48;
const CANVAS_PAD_TOP = 132;
const CANVAS_PAD_BOTTOM = 28;

export function BrandedQuestionInput({
  value,
  disabled,
  errorId,
  invalid = false,
  reducedMotion = false,
  onChange,
  onSubmit,
}: BrandedQuestionInputProps) {
  const inputId = useId();
  const seqRef = useRef(1);
  const composingRef = useRef(false);
  const prevValueRef = useRef(value);
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const particlesRef = useRef<SmokeParticle[]>([]);
  const rafRef = useRef<number | null>(null);
  const rollTimerRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number | null>(null);
  const worldTimeRef = useRef<number>(0);

  const [focused, setFocused] = useState(false);
  const [diceTurns, setDiceTurns] = useState(0);
  const [isRolling, setIsRolling] = useState(false);
  const [glyphs, setGlyphs] = useState<BrandedGlyph[]>(() =>
    Array.from(value).map((ch) => ({ key: seqRef.current++, char: ch, isNew: false })),
  );

  // Auto-fit textarea height identically to the wrapped glyph mirror
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  // Clean up animation frame & pending roll timer on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (rollTimerRef.current !== null) {
        window.clearTimeout(rollTimerRef.current);
        rollTimerRef.current = null;
      }
    };
  }, []);

  const ensureCanvasSize = () => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return null;
    const rect = box.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(1, Math.round(rect.width + CANVAS_PAD_X * 2));
    const cssH = Math.max(1, Math.round(rect.height + CANVAS_PAD_TOP + CANVAS_PAD_BOTTOM));

    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, boxW: rect.width, boxH: rect.height, cssW, cssH };
  };

  const renderFrame = (now: number) => {
    const sized = ensureCanvasSize();
    if (!sized) {
      rafRef.current = null;
      lastTimeRef.current = null;
      return;
    }
    const { ctx, cssW, cssH } = sized;
    const last = lastTimeRef.current ?? now - 16;
    const dt = Math.min(Math.max((now - last) / 1000, 0.001), 0.05);
    lastTimeRef.current = now;
    worldTimeRef.current += dt;

    particlesRef.current = stepSmokeParticles(
      particlesRef.current,
      dt,
      worldTimeRef.current,
    );

    ctx.clearRect(0, 0, cssW, cssH);

    const list = particlesRef.current;
    // Draw soft golden smoke puffs first (background layer)
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i];
      if (p.kind !== 'puff') continue;
      const { r, g, b } = getSmokeParticleColor(p);
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${Math.min(1, p.alpha * 0.82).toFixed(3)})`);
      grad.addColorStop(0.48, `rgba(${r}, ${g}, ${b}, ${(p.alpha * 0.34).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw dissolving golden character glyphs
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '400 18px "Noto Serif SC Variable", "Noto Serif SC", "Songti SC", Georgia, serif';
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i];
      if (p.kind !== 'glyph' || !p.char) continue;
      const { r, g, b } = getSmokeParticleColor(p);
      const lifeRatio = p.age / p.lifetime;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.scale(1 + lifeRatio * 0.38, 1 + lifeRatio * 0.38);
      ctx.filter = `blur(${(lifeRatio * 4.2).toFixed(2)}px)`;
      ctx.shadowColor = `rgba(255, 212, 118, ${(p.temperature * 0.88).toFixed(3)})`;
      ctx.shadowBlur = 11 * p.temperature;
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${p.alpha.toFixed(3)})`;
      ctx.fillText(p.char, 0, 0);
      ctx.restore();
    }

    // Draw bright glowing ember flecks
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i];
      if (p.kind !== 'ember') continue;
      const { r, g, b } = getSmokeParticleColor(p);
      ctx.save();
      ctx.shadowColor = `rgba(${r}, ${g}, ${b}, ${p.alpha.toFixed(3)})`;
      ctx.shadowBlur = 6;
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${p.alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (particlesRef.current.length > 0) {
      rafRef.current = window.requestAnimationFrame(renderFrame);
    } else {
      ctx.clearRect(0, 0, cssW, cssH);
      rafRef.current = null;
      lastTimeRef.current = null;
    }
  };

  const emitSmokeForRemoved = (
    prevText: string,
    removed: Array<{ char: string; index: number }>,
  ) => {
    if (removed.length === 0 || reducedMotion) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const sized = ensureCanvasSize();
    if (!sized) return;
    const { ctx, boxW, boxH } = sized;

    const batch = removed.slice(0, 12);
    const spawned: SmokeParticle[] = [];
    for (let i = 0; i < batch.length; i += 1) {
      const item = batch[i];
      const pos = measureGlyphCenter(prevText, item.index, boxW, boxH, ctx);
      spawned.push(
        ...spawnCharacterSmoke({
          char: item.char,
          originX: CANVAS_PAD_X + pos.x,
          originY: CANVAS_PAD_TOP + pos.y,
          nextId: () => seqRef.current++,
        }),
      );
    }

    particlesRef.current = [...particlesRef.current, ...spawned].slice(-260);
    if (rafRef.current === null) {
      lastTimeRef.current = null;
      rafRef.current = window.requestAnimationFrame(renderFrame);
    }
  };

  const syncVisualDiff = (prev: string, next: string) => {
    const nextArr = Array.from(next);
    const { removed, insertedStart, insertedEnd } = diffStrings(prev, next);

    setGlyphs((current) => {
      const result: BrandedGlyph[] = [];
      for (let i = 0; i < nextArr.length; i += 1) {
        if (i < insertedStart && current[i] && current[i].char === nextArr[i]) {
          result.push({ ...current[i], isNew: false });
        } else if (i >= insertedStart && i < insertedEnd) {
          result.push({ key: seqRef.current++, char: nextArr[i], isNew: true });
        } else {
          const oldIdx = current.length - (nextArr.length - i);
          if (oldIdx >= 0 && current[oldIdx] && current[oldIdx].char === nextArr[i]) {
            result.push({ ...current[oldIdx], isNew: false });
          } else {
            result.push({ key: seqRef.current++, char: nextArr[i], isNew: false });
          }
        }
      }
      return result;
    });

    if (removed.length > 0 && !composingRef.current) {
      emitSmokeForRemoved(prev, removed);
    }

    prevValueRef.current = next;
  };

  // Sync if value resets externally
  useEffect(() => {
    if (value !== prevValueRef.current && !composingRef.current) {
      syncVisualDiff(prevValueRef.current, value);
    }
  }, [value]);

  const clearPendingRoll = () => {
    if (rollTimerRef.current !== null) {
      window.clearTimeout(rollTimerRef.current);
      rollTimerRef.current = null;
    }
    setIsRolling(false);
  };

  const handleChange = (nextVal: string) => {
    clearPendingRoll();
    onChange(nextVal);
    if (!composingRef.current) {
      syncVisualDiff(prevValueRef.current, nextVal);
    } else {
      setGlyphs(Array.from(nextVal).map((ch, idx) => ({ key: 100000 + idx, char: ch, isNew: false })));
    }
  };

  const handleClearInput = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (disabled || !value) return;
    clearPendingRoll();
    composingRef.current = false;
    onChange('');
    syncVisualDiff(prevValueRef.current, '');
  };

  const handleRollQuestion = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (disabled) return;
    clearPendingRoll();
    setDiceTurns((n) => n + 1);
    composingRef.current = false;

    const currentText = prevValueRef.current;
    const nextQuestion = pickRandomQuestion(currentText);

    if (currentText.length > 0 && !reducedMotion) {
      // Phase 1: clear all current characters in a golden ash/smoke burst while suppressing placeholder flash
      setIsRolling(true);
      onChange('');
      syncVisualDiff(currentText, '');
      // Phase 2: brand in the newly rolled question after smoke lifts
      rollTimerRef.current = window.setTimeout(() => {
        rollTimerRef.current = null;
        setIsRolling(false);
        onChange(nextQuestion);
        syncVisualDiff('', nextQuestion);
      }, 280);
    } else {
      onChange(nextQuestion);
      syncVisualDiff('', nextQuestion);
    }
  };

  return (
    <div className="relative flex flex-col">
      {/* Boxless leather-engraving surface — characters brand directly into the cover */}
      <div
        ref={boxRef}
        onClick={() => textareaRef.current?.focus()}
        className={`relative flex min-h-[108px] w-full cursor-text items-center justify-center transition-all duration-300 [@media(max-height:540px)]:min-h-[68px] ${
          focused ? 'bg-[radial-gradient(ellipse_at_50%_60%,rgba(224,180,104,0.11),transparent_72%)]' : ''
        }`}
      >
        {/* Real-time golden physics smoke plume canvas behind text so remaining letters stay crisp */}
        <canvas
          ref={canvasRef}
          data-testid="smoke-canvas"
          aria-hidden="true"
          style={{
            left: `-${CANVAS_PAD_X}px`,
            top: `-${CANVAS_PAD_TOP}px`,
          }}
          className="pointer-events-none absolute z-0"
        />

        {/* Tightly wrapped single-cell CSS grid ensures selection box aligns pixel-for-pixel over branded text */}
        <div className="relative grid w-full items-center">
          {/* Live branded gold-foil glyph mirror */}
          <div
            aria-hidden="true"
            className="pointer-events-none col-start-1 row-start-1 z-10 w-full whitespace-pre-wrap break-words px-10 py-2 text-center font-oracle text-[18px] leading-[1.7] tracking-[0.06em]"
          >
            {glyphs.length === 0 ? (
              isRolling ? (
                <span className="inline-block text-[15px] opacity-0">&nbsp;</span>
              ) : (
                <span
                  className={`inline-block text-[15px] font-normal tracking-[0.22em] transition-colors duration-200 ${
                    focused
                      ? 'text-[#d6c5a5]/38 drop-shadow-[0_1px_5px_rgba(0,0,0,0.55)]'
                      : 'text-[#f5e7c8]/84 drop-shadow-[0_1px_8px_rgba(0,0,0,0.95)]'
                  }`}
                >
                  {focused ? '落笔烙印心中之问…' : '轻触此处，写下问题…'}
                </span>
              )
            ) : (
              glyphs.map((g) =>
                g.char === '\n' ? (
                  <br key={g.key} />
                ) : (
                  <span
                    key={g.key}
                    className={g.isNew ? 'brand-char-in brand-foil-text' : 'brand-foil-text'}
                  >
                    {g.char === ' ' ? '\u00a0' : g.char}
                  </span>
                ),
              )
            )}
          </div>

          {/* Accessible transparent textarea sharing exact dimensions, line box & native system caret */}
          <textarea
            ref={textareaRef}
            id={inputId}
            rows={1}
            maxLength={MAX_QUESTION_LENGTH}
            disabled={disabled}
            value={value}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              composingRef.current = false;
              const committed = (e.target as HTMLTextAreaElement).value;
              onChange(committed);
              syncVisualDiff(prevValueRef.current, committed);
            }}
            onChange={(e) => handleChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                onSubmit();
              }
            }}
            aria-label="写下你的问题"
            aria-invalid={invalid || undefined}
            aria-describedby={invalid && errorId ? errorId : undefined}
            className="col-start-1 row-start-1 z-20 w-full self-center resize-none overflow-hidden whitespace-pre-wrap break-words bg-transparent px-10 py-2 text-center font-oracle text-[18px] leading-[1.7] tracking-[0.06em] text-transparent caret-[#f2cf84] selection:bg-[#d6a85c]/30 selection:text-transparent focus:outline-none disabled:cursor-not-allowed"
          />

          {/* Right-side vertical utility cluster: one-click clear above 3D gilded die */}
          <div className="absolute right-0.5 top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-0.5">
            <button
              type="button"
              disabled={disabled || value.length === 0}
              onClick={handleClearInput}
              aria-label="清空输入"
              data-tooltip="清空输入"
              className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#e2c48a]/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] transition-all duration-200 hover:bg-[#d7b982]/14 hover:text-[#faebc5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0cf8b] focus-visible:ring-offset-1 focus-visible:ring-offset-[#162336] active:scale-90 disabled:cursor-default ${
                value.length > 0 ? 'opacity-95' : 'pointer-events-none opacity-25'
              }`}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={disabled}
              onClick={handleRollQuestion}
              aria-label="清空并随机填入问题"
              data-tooltip="随机一问"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full drop-shadow-[0_2px_7px_rgba(0,0,0,0.82)] transition-all duration-200 hover:scale-105 hover:drop-shadow-[0_0_9px_rgba(244,204,122,0.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0cf8b] focus-visible:ring-offset-1 focus-visible:ring-offset-[#162336] active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <GoldenDie3D turns={diceTurns} />
            </button>
          </div>
        </div>
      </div>

      {/* Delicate tapered brass branding line with diamond finials */}
      <div aria-hidden="true" className="pointer-events-none relative mt-0.5 flex items-center justify-center">
        <span
          className={`h-1 w-1 rotate-45 transition-all duration-300 ${
            focused ? 'bg-[#f0c980] shadow-[0_0_8px_rgba(240,201,128,0.85)]' : 'bg-[#cfa86a]/58'
          }`}
        />
        <span
          className={`h-px flex-1 transition-all duration-500 ${
            focused
              ? 'bg-gradient-to-r from-[#d4a962]/45 via-[#f4d492] to-[#d4a962]/45 shadow-[0_0_10px_rgba(244,212,146,0.5)]'
              : 'bg-gradient-to-r from-transparent via-[#cfa86a]/68 to-transparent'
          }`}
        />
        <span
          className={`h-1 w-1 rotate-45 transition-all duration-300 ${
            focused ? 'bg-[#f0c980] shadow-[0_0_8px_rgba(240,201,128,0.85)]' : 'bg-[#cfa86a]/58'
          }`}
        />
      </div>
    </div>
  );
}
