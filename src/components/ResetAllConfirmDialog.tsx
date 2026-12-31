import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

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
      className="fixed inset-0 m-0 flex h-[100dvh] max-h-none w-screen max-w-none items-center justify-center border-0 bg-[#120e0b]/65 p-4 backdrop-blur-[2px] backdrop:bg-transparent [&:not([open])]:hidden dark:bg-[#080a0f]/76"
    >
      <div className="w-full max-w-[420px] rounded-xl border border-[#231d17]/16 bg-[#f7f2e8] p-6 text-[#231d17] shadow-[0_24px_60px_rgba(18,12,8,0.28)] sm:p-7 dark:border-[#d7b982]/22 dark:bg-[#141a26] dark:text-[#f2ede2] dark:shadow-[0_28px_70px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,244,220,0.08)]">
        {/* Header row aligned with keepsake dialog */}
        <div className="flex items-center justify-between gap-4 border-b border-[#231d17]/10 pb-3 dark:border-[#d7b982]/14">
          <h2
            id="reset-all-dialog-title"
            className="font-oracle text-[19px] font-semibold tracking-[0.12em] text-[#231d17] dark:text-[#f4ecda]"
          >
            重置此書
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="关闭窗口"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#6a5e50] transition-colors hover:bg-[#231d17]/[0.07] hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:text-[#98a2b4] dark:hover:bg-[#d7b982]/12 dark:hover:text-[#f4ecda] dark:focus-visible:ring-[#d7b982]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Left-aligned editorial copy */}
        <div id="reset-all-dialog-desc" className="space-y-3 py-5 text-left">
          <p className="text-[13px] font-medium tracking-[0.02em] text-[#8f2d25] dark:text-[#df8d80]">
            此操作不可逆，清除后无法恢复。
          </p>
          <p className="text-[13.5px] leading-[1.78] text-[#3d342a] dark:text-[#cfd5e0]">
            将永久清除当前浏览器本地保存的全部内容，包括问卜记录、书签、手写批注、已解决标记、主题与音效偏好及离线缓存，并重新打开一本空白的《答案之書》。
          </p>
          <p className="text-[12px] leading-[1.65] text-[#6d6052] dark:text-[#96a0b2]">
            如需留存记忆，请先取消并前往「记录备份」导出备份文件。
          </p>
        </div>

        {/* Hairline 5-second countdown rule */}
        <div
          aria-hidden="true"
          className="relative h-px w-full overflow-hidden bg-[#231d17]/12 dark:bg-[#d7b982]/14"
        >
          <div
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, elapsedFraction))})` }}
            className={`h-full w-full origin-left transition-transform duration-1000 ease-linear motion-reduce:transition-none ${
              canConfirm
                ? 'bg-[#8f2d25] dark:bg-[#d9776a]'
                : 'bg-[#8d6833]/75 dark:bg-[#d7b982]/75'
            }`}
          />
        </div>

        {/* Action row */}
        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            data-testid="factory-reset-cancel-btn"
            onClick={onCancel}
            className="inline-flex h-9 min-w-[76px] cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border border-[#231d17]/20 bg-transparent px-4 text-[13px] font-medium tracking-[0.06em] text-[#4c4237] transition-colors hover:border-[#231d17]/36 hover:bg-[#231d17]/[0.05] hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:border-[#d7b982]/24 dark:text-[#cfd5e0] dark:hover:border-[#d7b982]/42 dark:hover:bg-white/[0.06] dark:hover:text-[#f4ecda] dark:focus-visible:ring-[#d7b982]"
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
            className={`inline-flex h-9 min-w-[116px] items-center justify-center whitespace-nowrap rounded-lg border px-4 text-[13px] font-medium tracking-[0.05em] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8f2d25] dark:focus-visible:ring-[#d9776a] ${
              canConfirm
                ? 'cursor-pointer border-[#7d261f] bg-[#8f2d25] text-[#fbf4ec] shadow-[inset_0_1px_0_rgba(255,232,218,0.24),0_1px_2px_rgba(0,0,0,0.2)] hover:bg-[#7d261f] dark:border-[#d1786b]/65 dark:bg-[#9c3830] dark:text-[#fff6ef] dark:shadow-[inset_0_1px_0_rgba(255,222,208,0.26),0_2px_6px_rgba(0,0,0,0.34)] dark:hover:bg-[#aa3f36]'
                : 'cursor-not-allowed border-[#231d17]/12 bg-[#231d17]/[0.04] text-[#847666] dark:border-[#d7b982]/14 dark:bg-white/[0.03] dark:text-[#7c879b]'
            }`}
          >
            {canConfirm ? '确认清除' : `确认清除（${secondsLeft}s）`}
          </button>
        </div>
      </div>
    </dialog>
  );
}
