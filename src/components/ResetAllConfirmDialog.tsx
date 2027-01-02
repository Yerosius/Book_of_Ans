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
      className="theme-dialog-backdrop fixed inset-0 m-0 flex h-[100dvh] max-h-none w-screen max-w-none items-center justify-center border-0 p-4 backdrop-blur-[2px] backdrop:bg-transparent [&:not([open])]:hidden"
    >
      <div className="theme-dialog-panel w-full max-w-[420px] rounded-xl border p-6 sm:p-7">
        {/* Header row aligned with keepsake dialog */}
        <div className="theme-dialog-divider flex items-center justify-between gap-4 border-b pb-3">
          <h2
            id="reset-all-dialog-title"
            className="theme-dialog-title font-oracle text-[19px] font-semibold tracking-[0.12em]"
          >
            重置此書
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="关闭窗口"
            className="theme-dialog-icon-btn inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Left-aligned editorial copy */}
        <div id="reset-all-dialog-desc" className="space-y-3 py-5 text-left">
          <p className="theme-dialog-danger-text text-[13px] font-medium tracking-[0.02em]">
            此操作不可逆，清除后无法恢复。
          </p>
          <p className="theme-dialog-body text-[13.5px] leading-[1.78]">
            将永久清除当前浏览器本地保存的全部内容，包括问卜记录、书签、手写批注、已解决标记、主题与音效偏好及离线缓存，并重新打开一本空白的《答案之書》。
          </p>
          <p className="theme-dialog-muted text-[12px] leading-[1.65]">
            如需留存记忆，请先取消并前往「记录备份」导出备份文件。
          </p>
        </div>

        {/* Hairline 5-second countdown rule */}
        <div
          aria-hidden="true"
          className="theme-dialog-track relative h-px w-full overflow-hidden"
        >
          <div
            style={{ transform: `scaleX(${Math.max(0, Math.min(1, elapsedFraction))})` }}
            className={`h-full w-full origin-left transition-transform duration-1000 ease-linear motion-reduce:transition-none ${
              canConfirm ? 'theme-dialog-bar-ready' : 'theme-dialog-bar'
            }`}
          />
        </div>

        {/* Action row */}
        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            data-testid="factory-reset-cancel-btn"
            onClick={onCancel}
            className="theme-dialog-cancel inline-flex h-9 min-w-[76px] cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border bg-transparent px-4 text-[13px] font-medium tracking-[0.06em] transition-colors"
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
            className={`inline-flex h-9 min-w-[116px] items-center justify-center whitespace-nowrap rounded-lg border px-4 text-[13px] font-medium tracking-[0.05em] tabular-nums transition-colors ${
              canConfirm
                ? 'theme-dialog-confirm-ready cursor-pointer'
                : 'theme-dialog-confirm-wait cursor-not-allowed'
            }`}
          >
            {canConfirm ? '确认清除' : `确认清除（${secondsLeft}s）`}
          </button>
        </div>
      </div>
    </dialog>
  );
}
