import { useEffect, useId, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

const PWA_CORNER_TEASER_SHOWN_KEY = 'book_of_answers_pwa_teaser_shown_v1';

interface PWAInstallButtonProps {
  variant?: 'settings' | 'corner';
}

export function PWAInstallButton({ variant = 'settings' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [teaserExpanded, setTeaserExpanded] = useState(false);
  const teaserAttemptedRef = useRef(false);
  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const canShowInstall = !isInstalled && (isInstallable || isIOS);

  // YouTube-style one-time teaser bubble at top-left: expand once on first eligible visit, then collapse smoothly into a compact icon
  useEffect(() => {
    if (variant !== 'corner' || !canShowInstall || teaserAttemptedRef.current) return;
    teaserAttemptedRef.current = true;

    let alreadyShown = false;
    try {
      alreadyShown = window.localStorage.getItem(PWA_CORNER_TEASER_SHOWN_KEY) === 'true';
    } catch {
      alreadyShown = false;
    }
    if (alreadyShown) return;

    try {
      window.localStorage.setItem(PWA_CORNER_TEASER_SHOWN_KEY, 'true');
    } catch {
      // Ignore storage errors in private browsing
    }

    const expandTimer = window.setTimeout(() => {
      setTeaserExpanded(true);
    }, 520);
    const collapseTimer = window.setTimeout(() => {
      setTeaserExpanded(false);
    }, 4000);

    return () => {
      window.clearTimeout(expandTimer);
      window.clearTimeout(collapseTimer);
    };
  }, [variant, canShowInstall]);

  useEffect(() => {
    if (!showIOSGuide) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowIOSGuide(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showIOSGuide]);

  if (!canShowInstall) {
    return null;
  }

  const handleInstallClick = () => {
    if (teaserExpanded) {
      setTeaserExpanded(false);
    }
    if (isInstallable) {
      void install();
    } else {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'corner' ? (
        <button
          ref={triggerRef}
          type="button"
          data-testid="pwa-corner-btn"
          data-teaser-expanded={teaserExpanded ? 'true' : 'false'}
          onClick={handleInstallClick}
          aria-label="安装离线版《答案之書》到主屏幕"
          data-tooltip="安装离线版"
          className={`fixed top-3 left-3 z-30 inline-flex h-8 min-w-[32px] cursor-pointer items-center justify-center overflow-hidden rounded-full border border-[#cfa86a]/30 bg-[#141d2c]/95 text-[11px] font-medium tracking-[0.1em] text-[#ecd8b1] shadow-[0_6px_18px_rgba(0,0,0,0.45)] transition-[padding,max-width,border-color,background-color,color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#cfa86a]/65 hover:bg-[#1a263a] hover:text-[#faf1dd] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0cf8b] sm:top-4 sm:left-5 [@media(max-height:540px)]:top-2 [@media(max-height:540px)]:left-2.5 [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:min-w-[28px] ${
            teaserExpanded
              ? 'max-w-[140px] gap-1.5 px-3 [@media(max-height:540px)]:max-w-[100px] [@media(max-height:540px)]:px-2.5'
              : 'max-w-[32px] gap-0 px-0 [@media(max-height:540px)]:max-w-[28px]'
          }`}
        >
          <Download className="h-3.5 w-3.5 shrink-0 text-[#d7b982]" aria-hidden="true" />
          <span
            aria-hidden={!teaserExpanded}
            className={`whitespace-nowrap transition-[max-width,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              teaserExpanded ? 'max-w-[84px] opacity-100' : 'max-w-0 opacity-0'
            }`}
          >
            <span className="[@media(max-height:540px)]:hidden">安装离线版</span>
            <span className="hidden [@media(max-height:540px)]:inline">安装</span>
          </span>
        </button>
      ) : (
        <div className="space-y-2 border-t border-[#231d17]/10 pt-4 dark:border-[#d7b982]/14 [@media(max-height:540px)]:pt-2.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-xs">
                添加到主屏幕
              </p>
              <p className="mt-0.5 text-xs text-[#5c5043] dark:text-[#8f99ab] [@media(max-height:540px)]:text-[11px]">
                离线亦可随时翻阅
              </p>
            </div>

            <button
              ref={triggerRef}
              type="button"
              onClick={handleInstallClick}
              className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#8d6833]/32 bg-[#fbf7ee]/65 px-3 text-xs font-medium text-[#4f4232] transition-colors hover:border-[#8d6833]/65 hover:bg-[#f2e8d4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:border-[#d7b982]/26 dark:bg-transparent dark:text-[#d7b982] dark:hover:border-[#d7b982]/55 dark:hover:bg-[#d7b982]/12 [@media(max-height:540px)]:min-h-[30px]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>安装</span>
            </button>
          </div>
        </div>
      )}

      {showIOSGuide ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowIOSGuide(false);
              triggerRef.current?.focus();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
        >
          <div className="w-full max-w-xs rounded-2xl border border-[#cfa86a]/30 bg-[#f6f1e4] p-5 text-[#231d17] shadow-2xl dark:bg-[#141923] dark:text-[#ece6d9]">
            <div className="flex items-center justify-between gap-2">
              <h3 id={titleId} className="font-oracle text-base font-semibold tracking-wider">
                添加到主屏幕
              </h3>
              <button
                ref={closeBtnRef}
                type="button"
                aria-label="关闭添加到主屏幕指引"
                data-tooltip="关闭指引"
                onClick={() => {
                  setShowIOSGuide(false);
                  triggerRef.current?.focus();
                }}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#5c5043] hover:bg-[#231d17]/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:text-[#98a2b4] dark:hover:bg-[#d7b982]/12"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#4f4539] dark:text-[#c7cfdc]">
              1. 点击 Safari 底部或顶部的「分享」按钮。
              <br />
              2. 下滑选择「添加到主屏幕」。
            </p>
            <button
              type="button"
              onClick={() => {
                setShowIOSGuide(false);
                triggerRef.current?.focus();
              }}
              className="mt-4 w-full cursor-pointer rounded-xl border border-[#8d6833]/35 bg-gradient-to-b from-[#efe0be] to-[#e4cd9a] py-2 text-xs font-medium text-[#3b270e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:border-[#d7b982] dark:bg-none dark:bg-[#d7b982] dark:text-[#121722]"
            >
              知道了
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
