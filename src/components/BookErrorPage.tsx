import { BookOpen, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { BookThemeId } from '../types/oracle';
import { BOOK_THEME_MAP, DEFAULT_DARK_THEME_ID } from '../utils/themes';

export type BookErrorMode = 'not-found' | 'runtime-error';

export interface BookErrorPageProps {
  mode: BookErrorMode;
  reason?: 'unknown-path' | 'missing-page';
  requestedPath?: string;
  requestedPage?: number;
  errorMessage?: string;
  activeThemeId?: BookThemeId;
  deskBackdropSrc?: string;
  onGoHome: () => void;
  onRandomFlip?: () => void;
  onReload?: () => void;
  onClearOfflineCache?: () => Promise<void>;
}

export function BookErrorPage({
  mode,
  reason = 'unknown-path',
  requestedPath,
  requestedPage,
  errorMessage,
  activeThemeId = DEFAULT_DARK_THEME_ID,
  deskBackdropSrc,
  onGoHome,
  onRandomFlip,
  onReload,
  onClearOfflineCache,
}: BookErrorPageProps) {
  const [clearingCache, setClearingCache] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const theme = BOOK_THEME_MAP[activeThemeId] ?? BOOK_THEME_MAP[DEFAULT_DARK_THEME_ID];
  const isNotFound = mode === 'not-found';
  const isMissingPage = isNotFound && reason === 'missing-page';

  const topKicker = isNotFound
    ? isMissingPage && typeof requestedPage === 'number'
      ? `第 ${requestedPage} 页 · 尚未入卷`
      : '404 · 佚页未录'
    : '错简 · 书页暂歇';

  const topLatin = isNotFound ? 'FOLIO NON INVENTUM' : 'CODEX INTERRUPTUS';

  const heading = isNotFound
    ? isMissingPage && typeof requestedPage === 'number'
      ? `第 ${requestedPage} 页尚无刻录`
      : '此页尚未刻录'
    : '书脊偶损，墨迹暂歇';

  const subtitleEn = isNotFound
    ? 'THIS PAGE REMAINS UNWRITTEN'
    : 'A PASSING TREMOR UPON THE PAGE';

  const bodyCopy = isNotFound
    ? isMissingPage
      ? '所寻页码不在本书现有篇目之中。合卷回到封面，重新静默片刻，自有契合之页为你而翻。'
      : '你所寻的页码不在现存卷帙之中。或许路径偶误，或许此页本就留白；合卷重来，答案仍在下一翻页处。'
    : '方才翻阅时偶遇异常，书页暂时合拢。你的阅读记录与书签仍安然留存于本地，重新载入即可继续。';

  const sealCode = isNotFound
    ? isMissingPage && typeof requestedPage === 'number'
      ? `P.${requestedPage}`
      : 'P.404'
    : 'ERR';

  const primaryBtnBg = theme.isLight ? theme.answerInk : theme.frame;
  const primaryBtnText = theme.isLight ? theme.bg : theme.bg;
  const secondaryBorder = theme.isLight
    ? 'rgba(35, 29, 23, 0.24)'
    : 'rgba(215, 185, 130, 0.34)';
  const hairlineColor = theme.isLight
    ? 'rgba(35, 29, 23, 0.14)'
    : 'rgba(215, 185, 130, 0.2)';

  const handleClearCacheClick = async () => {
    if (!onClearOfflineCache || clearingCache) return;
    setClearingCache(true);
    try {
      await onClearOfflineCache();
    } finally {
      setClearingCache(false);
    }
  };

  return (
    <div
      data-testid="book-error-page"
      data-error-mode={mode}
      className="relative flex min-h-[100dvh] w-full items-center justify-center overflow-x-clip bg-[#140d08] px-4 py-8 text-[#f0e9dd] sm:px-8"
    >
      {/* Walnut desk background + ambient vignette */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-clip">
        {deskBackdropSrc ? (
          <img
            src={deskBackdropSrc}
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full scale-[1.04] object-cover opacity-85"
          />
        ) : (
          <div
            className="h-full w-full"
            style={{
              background:
                'radial-gradient(ellipse 85% 75% at 38% 35%, #2b1a0e 0%, #160e08 62%, #0c0704 100%)',
            }}
          />
        )}
        <div className="desk-ambient-halo absolute inset-0" />
      </div>

      {/* Centered archival book folio sheet */}
      <main
        role="main"
        aria-labelledby="book-error-heading"
        style={{
          backgroundColor: theme.bg,
          color: theme.answerInk,
          boxShadow:
            '0 28px 72px rgba(0, 0, 0, 0.56), 0 6px 20px rgba(0, 0, 0, 0.34)',
        }}
        className="relative z-10 w-full max-w-[760px] rounded-[14px] p-5 sm:p-8 md:p-10"
      >
        {/* Subtle parchment radial glow + outer brass hairline border */}
        <div
          aria-hidden="true"
          style={{
            background: `radial-gradient(circle at 50% 42%, ${theme.glow} 0%, transparent 72%)`,
            borderColor: theme.frame,
          }}
          className="pointer-events-none absolute inset-2.5 rounded-[10px] border opacity-75 sm:inset-3.5"
        />
        <div
          aria-hidden="true"
          style={{ borderColor: hairlineColor }}
          className="pointer-events-none absolute inset-4 rounded-[7px] border sm:inset-5"
        />

        <div className="relative z-10 flex flex-col gap-6 px-2 py-2 sm:px-4 sm:py-3">
          {/* Top editorial folio header bar */}
          <header
            style={{ borderColor: hairlineColor }}
            className="flex flex-wrap items-center justify-between gap-2 border-b pb-3.5 text-xs"
          >
            <span
              style={{ color: theme.metaInk }}
              className="font-oracle tracking-[0.22em] tabular-nums"
            >
              {topKicker}
            </span>
            <span
              style={{ color: theme.labelInk }}
              className="font-engraved-italic text-[13px] tracking-[0.14em]"
            >
              {topLatin}
            </span>
          </header>

          {/* Main 2-column copperplate + editorial prose layout */}
          <div className="grid grid-cols-1 items-center gap-7 py-2 sm:grid-cols-[192px_1fr] sm:gap-9">
            {/* Copperplate astrolabe / unnumbered folio engraving */}
            <div className="mx-auto flex flex-col items-center justify-center">
              <svg
                viewBox="0 0 180 180"
                className="h-36 w-36 sm:h-44 sm:w-44"
                aria-hidden="true"
              >
                {/* Outer engraved celestial rings */}
                <circle
                  cx="90"
                  cy="90"
                  r="82"
                  fill="none"
                  stroke={theme.astrolabeRingInk}
                  strokeWidth="0.9"
                  strokeOpacity="0.48"
                />
                <circle
                  cx="90"
                  cy="90"
                  r="72"
                  fill="none"
                  stroke={theme.astrolabeAccentInk}
                  strokeWidth="1"
                  strokeDasharray="3 5"
                  strokeOpacity="0.6"
                />
                <circle
                  cx="90"
                  cy="90"
                  r="58"
                  fill="none"
                  stroke={theme.astrolabeRingInk}
                  strokeWidth="0.75"
                  strokeOpacity="0.35"
                />
                {/* Crosshair meridians */}
                <line
                  x1="90"
                  y1="6"
                  x2="90"
                  y2="26"
                  stroke={theme.astrolabeAccentInk}
                  strokeWidth="1"
                  strokeOpacity="0.65"
                />
                <line
                  x1="90"
                  y1="154"
                  x2="90"
                  y2="174"
                  stroke={theme.astrolabeAccentInk}
                  strokeWidth="1"
                  strokeOpacity="0.65"
                />
                <line
                  x1="6"
                  y1="90"
                  x2="26"
                  y2="90"
                  stroke={theme.astrolabeAccentInk}
                  strokeWidth="1"
                  strokeOpacity="0.65"
                />
                <line
                  x1="154"
                  y1="90"
                  x2="174"
                  y2="90"
                  stroke={theme.astrolabeAccentInk}
                  strokeWidth="1"
                  strokeOpacity="0.65"
                />
                {/* Open unrecorded folio leaf outline */}
                <path
                  d="M58 63 C72 63, 84 67, 90 72 C96 67, 108 63, 122 63 L122 118 C108 118, 96 121, 90 126 C84 121, 72 118, 58 118 Z"
                  fill="none"
                  stroke={theme.astrolabeAccentInk}
                  strokeWidth="1.25"
                  strokeOpacity="0.82"
                />
                <line
                  x1="90"
                  y1="72"
                  x2="90"
                  y2="126"
                  stroke={theme.astrolabeRingInk}
                  strokeWidth="0.9"
                  strokeOpacity="0.55"
                />
                {/* Ruled blank lines inside lost folio */}
                <line
                  x1="66"
                  y1="82"
                  x2="83"
                  y2="84"
                  stroke={theme.astrolabeRingInk}
                  strokeWidth="0.85"
                  strokeDasharray="2 2.5"
                  strokeOpacity="0.55"
                />
                <line
                  x1="66"
                  y1="95"
                  x2="83"
                  y2="97"
                  stroke={theme.astrolabeRingInk}
                  strokeWidth="0.85"
                  strokeDasharray="2 2.5"
                  strokeOpacity="0.45"
                />
                <line
                  x1="97"
                  y1="84"
                  x2="114"
                  y2="82"
                  stroke={theme.astrolabeRingInk}
                  strokeWidth="0.85"
                  strokeDasharray="2 2.5"
                  strokeOpacity="0.55"
                />
                <line
                  x1="97"
                  y1="97"
                  x2="114"
                  y2="95"
                  stroke={theme.astrolabeRingInk}
                  strokeWidth="0.85"
                  strokeDasharray="2 2.5"
                  strokeOpacity="0.45"
                />
              </svg>
              <span
                style={{ color: theme.metaInk }}
                className="font-engraved-italic mt-1 text-xs tracking-[0.22em] tabular-nums"
              >
                {sealCode}
              </span>
            </div>

            {/* Editorial typography & explanation */}
            <div className="flex flex-col text-center sm:text-left">
              <h1
                id="book-error-heading"
                style={{ color: theme.answerInk }}
                className="font-oracle text-balance text-[clamp(1.7rem,3.2vw,2.35rem)] font-semibold leading-[1.32] tracking-[0.06em]"
              >
                {heading}
              </h1>
              <p
                style={{ color: theme.metaInk }}
                className="font-engraved-italic mt-1.5 text-sm tracking-[0.1em]"
              >
                {subtitleEn}
              </p>
              <p
                style={{ color: theme.questionInk }}
                className="mt-4 max-w-[36rem] text-sm leading-[1.85]"
              >
                {bodyCopy}
              </p>

              {isNotFound && requestedPath ? (
                <div
                  style={{ borderColor: hairlineColor, color: theme.noteInk }}
                  className="mt-4 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t pt-3 text-xs sm:justify-start"
                >
                  <span style={{ color: theme.labelInk }}>所寻位置</span>
                  <span aria-hidden="true" style={{ color: theme.labelInk }}>
                    ·
                  </span>
                  <code className="max-w-full truncate font-mono text-[11px] tabular-nums opacity-90">
                    {requestedPath}
                  </code>
                </div>
              ) : null}

              {!isNotFound && errorMessage ? (
                <div
                  style={{ borderColor: hairlineColor }}
                  className="mt-4 border-t pt-3 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => setDetailsOpen((prev) => !prev)}
                    style={{ color: theme.metaInk }}
                    className="cursor-pointer underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
                  >
                    {detailsOpen ? '收起异常摘要' : '查看异常摘要'}
                  </button>
                  {detailsOpen ? (
                    <p
                      style={{ color: theme.noteInk }}
                      className="mt-2 break-words font-mono text-[11px] leading-relaxed"
                    >
                      {errorMessage}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {/* Footer hairline + single dominant CTA + calm secondary actions */}
          <footer
            style={{ borderColor: hairlineColor }}
            className="flex flex-col items-center justify-between gap-4 border-t pt-5 sm:flex-row"
          >
            <span
              style={{ color: theme.footerInk }}
              className="font-oracle text-xs tracking-[0.18em]"
            >
              答案之書 · THE BOOK OF ANSWERS
            </span>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                data-testid="error-go-home-btn"
                onClick={onGoHome}
                style={{
                  backgroundColor: primaryBtnBg,
                  color: primaryBtnText,
                }}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg px-5 py-2.5 text-xs font-medium tracking-[0.1em] transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] focus-visible:ring-offset-2 dark:focus-visible:ring-[#d7b982]"
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>回到封面</span>
              </button>

              {isNotFound && onRandomFlip ? (
                <button
                  type="button"
                  data-testid="error-random-flip-btn"
                  onClick={onRandomFlip}
                  style={{
                    borderColor: secondaryBorder,
                    color: theme.answerInk,
                  }}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border px-5 py-2.5 text-xs font-medium tracking-[0.08em] transition-colors duration-150 hover:bg-black/5 dark:hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>随机翻开一页</span>
                </button>
              ) : null}

              {!isNotFound && onReload ? (
                <button
                  type="button"
                  data-testid="error-reload-btn"
                  onClick={onReload}
                  style={{
                    borderColor: secondaryBorder,
                    color: theme.answerInk,
                  }}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border px-5 py-2.5 text-xs font-medium tracking-[0.08em] transition-colors duration-150 hover:bg-black/5 dark:hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
                >
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>重新载入</span>
                </button>
              ) : null}

              {!isNotFound && onClearOfflineCache ? (
                <button
                  type="button"
                  disabled={clearingCache}
                  onClick={handleClearCacheClick}
                  style={{ color: theme.metaInk }}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 whitespace-nowrap px-3 py-2 text-xs tracking-[0.06em] underline-offset-4 hover:underline disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{clearingCache ? '清理中…' : '清理缓存并重试'}</span>
                </button>
              ) : null}
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}
