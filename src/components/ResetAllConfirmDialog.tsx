import { useEffect, useRef, useState } from 'react';
import { Flame, TriangleAlert } from 'lucide-react';

interface ResetAllConfirmDialogProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const COUNTDOWN_SECONDS = 5;

export function ResetAllConfirmDialog({
  isOpen,
  onCancel,
  onConfirm,
}: ResetAllConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS);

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

  useEffect(() => {
    if (!isOpen) {
      setSecondsLeft(COUNTDOWN_SECONDS);
      return;
    }
    setSecondsLeft(COUNTDOWN_SECONDS);
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isOpen]);

  const canConfirm = secondsLeft === 0;
  const elapsedFraction = (COUNTDOWN_SECONDS - secondsLeft) / COUNTDOWN_SECONDS;

  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="reset-all-dialog-title"
      aria-describedby="reset-all-dialog-desc"
      data-testid="factory-reset-dialog"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) {
          onCancel();
        }
      }}
      className="fixed inset-0 m-0 flex h-[100dvh] max-h-none w-screen max-w-none items-center justify-center border-0 bg-[#0b0706]/86 p-4 backdrop-blur-md backdrop:bg-transparent [&:not([open])]:hidden"
    >
      <div className="relative w-full max-w-[440px] overflow-hidden rounded-2xl border border-[#b44b3c]/45 bg-[#1b1210]/95 p-6 text-[#f5ece2] shadow-[0_28px_72px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,212,188,0.14)] sm:p-7">
        {/* Subtle crimson top hairline glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#c95644]/85 to-transparent"
        />

        <div className="flex flex-col items-center text-center">
          <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#c95644]/45 bg-[#9d3a36]/20 text-[#f39e8e] shadow-[0_0_24px_rgba(201,86,68,0.22)]">
            <Flame className="h-6 w-6" aria-hidden="true" />
          </div>

          <h2
            id="reset-all-dialog-title"
            className="font-oracle text-xl font-semibold tracking-widest text-[#fbf2e8] sm:text-[22px]"
          >
            焚卷重开 · 清除全部内容
          </h2>

          <div
            id="reset-all-dialog-desc"
            className="mt-3.5 space-y-2.5 text-[13px] leading-relaxed text-[#d9cbc0]"
          >
            <p className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#c95644]/38 bg-[#9d3a36]/18 px-3 py-1 text-xs font-medium text-[#f9b8ab]">
              <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>此操作不可逆，清除后无法恢复</span>
            </p>
            <p>
              将永久焚毁并清除当前站点在本地的全部存储数据，包括：所有问卜记录、书签、手写批注、已解决标记、主题与音效偏好、离线缓存及 LocalStorage 等本地内容，并为你呈上一本全新空白的《答案之書》。
            </p>
            <p className="text-[11.5px] text-[#b8a597]">
              如需留存记忆，请先点击取消并前往「记录备份」导出 JSON 文件。
            </p>
          </div>

          {/* 5-second deliberate warning progress bar */}
          <div
            aria-hidden="true"
            className="mt-5 h-1 w-full overflow-hidden rounded-full bg-white/10"
          >
            <div
              style={{ width: `${Math.max(0, Math.min(100, elapsedFraction * 100))}%` }}
              className={`h-full rounded-full transition-[width] duration-1000 ease-linear ${
                canConfirm
                  ? 'bg-gradient-to-r from-[#b83f31] to-[#e06d55]'
                  : 'bg-gradient-to-r from-[#9e6b40] to-[#d99d62]'
              }`}
            />
          </div>

          <div className="mt-5 grid w-full grid-cols-2 gap-2.5">
            <button
              type="button"
              data-testid="factory-reset-cancel-btn"
              onClick={onCancel}
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-white/18 bg-white/6 px-4 text-xs font-medium tracking-wider text-[#e8dcd2] transition-colors hover:bg-white/12 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d7b982]"
            >
              取消
            </button>
            <button
              type="button"
              data-testid="factory-reset-confirm-btn"
              disabled={!canConfirm}
              aria-live="polite"
              onClick={() => {
                if (!canConfirm) return;
                onConfirm();
              }}
              className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-4 text-xs font-semibold tracking-wider transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e06d55] ${
                canConfirm
                  ? 'cursor-pointer border-[#e06d55]/75 bg-gradient-to-b from-[#b84133] to-[#8c2b21] text-[#fff6ee] shadow-[0_6px_18px_rgba(168,48,36,0.42),inset_0_1px_0_rgba(255,210,192,0.28)] hover:from-[#c74a3a] hover:to-[#9b3227]'
                  : 'cursor-not-allowed border-white/14 bg-white/5 text-[#a99a90]'
              }`}
            >
              <Flame className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{canConfirm ? '焚卷清除全部' : `确认清除（${secondsLeft}s）`}</span>
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
