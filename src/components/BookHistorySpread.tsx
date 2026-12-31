import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ListChecks,
  PenLine,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { CHAPTER_MAP } from '../data/answers';
import type { KeepsakeShareMode, ReadingRecord } from '../types/oracle';
import {
  captureElementToCanvas,
  type CapturedPageSnapshot,
} from '../utils/capturePageCanvas';
import {
  filterHistoryRecords,
  formatChineseDate,
  formatNoteTimestamp,
  formatRecordPageLabel,
  getGanzhiDateInfo,
  toChineseUppercaseNumber,
} from '../utils/oracle';
import { resolvePlateAsset } from '../utils/plates';
import { BurningPageOverlay } from './BurningPageOverlay';
import { CelestialAstrolabe } from './CelestialAstrolabe';

const EMPTY_PLATE_SRC = './src/assets/images/oracle_plate_sun_1798557575233.avif';

interface ActiveBurnState {
  key: number;
  seed: number;
  snapshot: CapturedPageSnapshot;
  originX: number;
  originY: number;
  delayMs?: number;
  durationMs: number;
}

interface BookHistorySpreadProps {
  records: ReadingRecord[];
  isPortrait?: boolean;
  reducedMotion?: boolean;
  onReopen: (record: ReadingRecord) => void;
  onToggleFavorite: (id: string) => void;
  onUpdateNote?: (id: string, note: string) => void;
  onOpenKeepsake?: (
    record: ReadingRecord,
    mode?: KeepsakeShareMode,
    customSeries?: ReadingRecord[],
  ) => void;
  onDelete: (id: string) => void;
  onDeleteRecords?: (ids: string[]) => void;
  onClearAll: () => void;
  onClearBookmarks?: () => void;
  onToggleQuestionResolved?: (questionKey: string) => void;
  onCopyAnswerText?: (text: string) => void;
  onBatchExportKeepsakes?: (
    records: ReadingRecord[],
    label: string,
    onProgress?: (done: number, total: number) => void,
  ) => Promise<{ ok: boolean; message: string }>;
  onFocusDetail?: () => void;
}

export function BookHistorySpread({
  records,
  isPortrait = false,
  reducedMotion = false,
  onReopen,
  onToggleFavorite,
  onUpdateNote,
  onOpenKeepsake,
  onDelete,
  onDeleteRecords,
  onClearAll,
  onClearBookmarks,
  onToggleQuestionResolved,
  onCopyAnswerText,
  onBatchExportKeepsakes,
  onFocusDetail,
}: BookHistorySpreadProps) {
  const searchInputId = useId();
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [timelineQuestion, setTimelineQuestion] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(records[0]?.id ?? null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isMultiSelect, setIsMultiSelect] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmMultiDeleteOpen, setConfirmMultiDeleteOpen] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [answerCopiedFlash, setAnswerCopiedFlash] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);
  const [failedPlateSrcs, setFailedPlateSrcs] = useState<Record<string, boolean>>({});
  const [burnSeq, setBurnSeq] = useState(1);
  const [burningRight, setBurningRight] = useState<ActiveBurnState | null>(null);
  const [burningSpread, setBurningSpread] = useState<ActiveBurnState | null>(null);

  const spreadRef = useRef<HTMLDivElement>(null);
  const leftPageRef = useRef<HTMLElement>(null);
  const rightPageRef = useRef<HTMLElement>(null);
  const rightScrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const clearPopoverWrapRef = useRef<HTMLDivElement>(null);
  const multiDeletePopoverWrapRef = useRef<HTMLDivElement>(null);
  const deletePopoverWrapRef = useRef<HTMLDivElement>(null);
  const copyFlashTimerRef = useRef<number | null>(null);
  const batchNoticeTimerRef = useRef<number | null>(null);
  const clearHoverCloseTimerRef = useRef<number | null>(null);
  const clearHoverOpenedAtRef = useRef<number>(0);
  const multiDeleteHoverCloseTimerRef = useRef<number | null>(null);
  const multiDeleteHoverOpenedAtRef = useRef<number>(0);
  const wheelAccumRef = useRef<number>(0);
  const wheelResetTimerRef = useRef<number | null>(null);
  const wheelLockUntilRef = useRef<number>(0);
  const verticalTouchRef = useRef<{
    x: number;
    y: number;
    scrollTop: number;
    maxScroll: number;
  } | null>(null);

  const isTimelineMode = Boolean(timelineQuestion);

  const visibleRecords = useMemo(() => {
    if (timelineQuestion) {
      return records
        .filter((r) => !r.isSilentQuestion && r.question.trim() === timelineQuestion)
        .sort((a, b) => a.createdAt - b.createdAt);
    }
    return filterHistoryRecords(records, query, favoritesOnly);
  }, [records, timelineQuestion, query, favoritesOnly]);

  const activeIndex = useMemo(() => {
    if (visibleRecords.length === 0) return -1;
    const idx = visibleRecords.findIndex((r) => r.id === selectedId);
    return idx >= 0 ? idx : 0;
  }, [visibleRecords, selectedId]);

  const activeRecord = activeIndex >= 0 ? visibleRecords[activeIndex] : null;
  const hasPrevRecord = activeIndex > 0;
  const hasNextRecord = activeIndex >= 0 && activeIndex < visibleRecords.length - 1;

  const activePlateAsset = useMemo(
    () =>
      activeRecord
        ? resolvePlateAsset(activeRecord.plateIndex, activeRecord.id, activeRecord)
        : null,
    [activeRecord],
  );

  const activeQuestionKey =
    activeRecord && !activeRecord.isSilentQuestion
      ? activeRecord.question.trim()
      : '';

  const sameQuestionTotalCount = useMemo(() => {
    if (!activeQuestionKey || activeQuestionKey === '同阅此页') return 0;
    return records.filter(
      (r) => !r.isSilentQuestion && r.question.trim() === activeQuestionKey,
    ).length;
  }, [activeQuestionKey, records]);

  const isTimelineResolved = useMemo(
    () => (isTimelineMode ? visibleRecords.some((r) => r.resolved) : false),
    [isTimelineMode, visibleRecords],
  );

  const favoriteCount = useMemo(
    () => records.filter((r) => r.isFavorite).length,
    [records],
  );
  const nonFavoriteCount = records.length - favoriteCount;

  const selectedMultiRecords = useMemo(
    () =>
      visibleRecords
        .filter((r) => selectedIds.has(r.id))
        .sort((a, b) => a.createdAt - b.createdAt),
    [visibleRecords, selectedIds],
  );
  const allVisibleSelected =
    visibleRecords.length > 0 && selectedMultiRecords.length === visibleRecords.length;

  // Prune removed IDs from multi-select set cleanly
  useEffect(() => {
    if (!isMultiSelect) return;
    if (visibleRecords.length === 0) {
      setIsMultiSelect(false);
      setSelectedIds(new Set());
      setConfirmMultiDeleteOpen(false);
      return;
    }
    const visibleSet = new Set(visibleRecords.map((r) => r.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (visibleSet.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [isMultiSelect, visibleRecords]);

  // Exit timeline mode automatically if all records for that question were removed
  useEffect(() => {
    if (!timelineQuestion) return;
    const stillExists = records.some(
      (r) => !r.isSilentQuestion && r.question.trim() === timelineQuestion,
    );
    if (!stillExists) {
      setTimelineQuestion(null);
    }
  }, [records, timelineQuestion]);

  // Dismiss confirmation popovers on outside click or Escape
  useEffect(() => {
    if (!confirmClearOpen && !confirmDeleteOpen && !confirmMultiDeleteOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (confirmClearOpen && clearPopoverWrapRef.current && !clearPopoverWrapRef.current.contains(target)) {
        setConfirmClearOpen(false);
      }
      if (confirmDeleteOpen && deletePopoverWrapRef.current && !deletePopoverWrapRef.current.contains(target)) {
        setConfirmDeleteOpen(false);
      }
      if (
        confirmMultiDeleteOpen &&
        multiDeletePopoverWrapRef.current &&
        !multiDeletePopoverWrapRef.current.contains(target)
      ) {
        setConfirmMultiDeleteOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmClearOpen(false);
        setConfirmDeleteOpen(false);
        setConfirmMultiDeleteOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [confirmClearOpen, confirmDeleteOpen, confirmMultiDeleteOpen]);

  useEffect(() => {
    return () => {
      if (copyFlashTimerRef.current !== null) window.clearTimeout(copyFlashTimerRef.current);
      if (batchNoticeTimerRef.current !== null) window.clearTimeout(batchNoticeTimerRef.current);
      if (clearHoverCloseTimerRef.current !== null) {
        window.clearTimeout(clearHoverCloseTimerRef.current);
      }
      if (multiDeleteHoverCloseTimerRef.current !== null) {
        window.clearTimeout(multiDeleteHoverCloseTimerRef.current);
      }
    };
  }, []);

  const exitMultiSelect = () => {
    setIsMultiSelect(false);
    setSelectedIds(new Set());
    setConfirmMultiDeleteOpen(false);
  };

  const handleToggleMultiSelect = () => {
    setConfirmClearOpen(false);
    setConfirmDeleteOpen(false);
    setConfirmMultiDeleteOpen(false);
    if (isMultiSelect) {
      exitMultiSelect();
      return;
    }
    setIsMultiSelect(true);
    setSelectedIds(new Set());
  };

  const handleToggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(visibleRecords.map((r) => r.id)));
  };

  const handleMultiShare = () => {
    if (!onOpenKeepsake || selectedMultiRecords.length === 0) return;
    if (selectedMultiRecords.length === 1) {
      onOpenKeepsake(selectedMultiRecords[0], 'single');
      return;
    }
    onOpenKeepsake(
      selectedMultiRecords[selectedMultiRecords.length - 1],
      'timeline',
      selectedMultiRecords,
    );
  };

  const handleMultiDeleteConfirm = () => {
    const ids = selectedMultiRecords.map((r) => r.id);
    setConfirmMultiDeleteOpen(false);
    if (ids.length === 0) return;
    if (!prefersReducedMotion() && spreadRef.current && ids.length === visibleRecords.length) {
      const nextKey = burnSeq + 1;
      setBurnSeq(nextKey);
      setBurningSpread({
        key: nextKey,
        seed: Math.random() * 1000 + (Date.now() % 97),
        snapshot: captureElementToCanvas(spreadRef.current, 'spread'),
        originX: 0.5,
        originY: 0.96,
        durationMs: 2150,
      });
    }
    if (onDeleteRecords) {
      onDeleteRecords(ids);
    } else {
      ids.forEach((id) => onDelete(id));
    }
    exitMultiSelect();
  };

  const openClearPopoverByHover = () => {
    if (clearHoverCloseTimerRef.current !== null) {
      window.clearTimeout(clearHoverCloseTimerRef.current);
      clearHoverCloseTimerRef.current = null;
    }
    if (!confirmClearOpen) {
      clearHoverOpenedAtRef.current = performance.now();
      setConfirmClearOpen(true);
    }
  };

  const scheduleClearPopoverClose = () => {
    if (clearHoverCloseTimerRef.current !== null) {
      window.clearTimeout(clearHoverCloseTimerRef.current);
    }
    clearHoverCloseTimerRef.current = window.setTimeout(() => {
      clearHoverCloseTimerRef.current = null;
      setConfirmClearOpen(false);
    }, 180);
  };

  const openMultiDeletePopoverByHover = () => {
    if (selectedMultiRecords.length === 0) return;
    if (multiDeleteHoverCloseTimerRef.current !== null) {
      window.clearTimeout(multiDeleteHoverCloseTimerRef.current);
      multiDeleteHoverCloseTimerRef.current = null;
    }
    if (!confirmMultiDeleteOpen) {
      multiDeleteHoverOpenedAtRef.current = performance.now();
      setConfirmMultiDeleteOpen(true);
    }
  };

  const scheduleMultiDeletePopoverClose = () => {
    if (multiDeleteHoverCloseTimerRef.current !== null) {
      window.clearTimeout(multiDeleteHoverCloseTimerRef.current);
    }
    multiDeleteHoverCloseTimerRef.current = window.setTimeout(() => {
      multiDeleteHoverCloseTimerRef.current = null;
      setConfirmMultiDeleteOpen(false);
    }, 180);
  };

  const handleToggleTimelineMode = () => {
    if (!activeRecord || !activeQuestionKey || activeQuestionKey === '同阅此页') return;
    setConfirmClearOpen(false);
    setConfirmDeleteOpen(false);
    exitMultiSelect();
    if (timelineQuestion === activeQuestionKey) {
      setTimelineQuestion(null);
      setSelectedId(activeRecord.id);
      return;
    }
    setTimelineQuestion(activeQuestionKey);
    setFavoritesOnly(false);
    setQuery('');
    setSelectedId(activeRecord.id);
    setEditingNoteId(null);
  };

  const handleSelectRelative = useCallback(
    (delta: -1 | 1) => {
      if (activeIndex < 0) return;
      const nextIdx = activeIndex + delta;
      if (nextIdx < 0 || nextIdx >= visibleRecords.length) return;
      setSelectedId(visibleRecords[nextIdx].id);
      setEditingNoteId(null);
      setConfirmDeleteOpen(false);
    },
    [activeIndex, visibleRecords],
  );

  // Keep the highlighted list item / timeline node visible when stepping
  useEffect(() => {
    const activeItem = listRef.current?.querySelector<HTMLElement>('[aria-current="true"]');
    activeItem?.scrollIntoView({ block: 'nearest' });
  }, [activeRecord?.id, isTimelineMode]);

  // Keyboard ArrowUp / ArrowDown navigation through visible history records or timeline nodes
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
      if (visibleRecords.length <= 1) return;
      if (typeof document !== 'undefined' && document.querySelector('dialog[open]')) return;
      const spread = spreadRef.current;
      if (!spread || spread.closest('[aria-hidden="true"], [inert]')) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      const delta: -1 | 1 = event.key === 'ArrowUp' ? -1 : 1;
      const nextIdx = activeIndex + delta;
      if (nextIdx < 0 || nextIdx >= visibleRecords.length) return;
      event.preventDefault();
      handleSelectRelative(delta);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, handleSelectRelative, visibleRecords.length]);

  // Native non-passive mouse wheel navigation on the right detail page
  useEffect(() => {
    const rightPage = rightPageRef.current;
    if (!rightPage) return;

    const resetWheelAccum = () => {
      wheelAccumRef.current = 0;
      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
        wheelResetTimerRef.current = null;
      }
    };

    const onWheel = (event: WheelEvent) => {
      if (visibleRecords.length <= 1) return;
      if (event.ctrlKey || event.metaKey) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const dy = event.deltaY;
      if (Math.abs(dy) < 4) return;

      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;

      const scroller = rightScrollRef.current;
      if (scroller) {
        const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        if (maxScroll > 4) {
          if (dy > 0 && scroller.scrollTop < maxScroll - 4) {
            resetWheelAccum();
            return;
          }
          if (dy < 0 && scroller.scrollTop > 4) {
            resetWheelAccum();
            return;
          }
        }
      }

      const direction: -1 | 1 = dy > 0 ? 1 : -1;
      const nextIdx = activeIndex + direction;
      if (nextIdx < 0 || nextIdx >= visibleRecords.length) {
        resetWheelAccum();
        return;
      }

      event.preventDefault();
      const now = performance.now();
      if (now < wheelLockUntilRef.current) return;

      if (
        (wheelAccumRef.current > 0 && dy < 0) ||
        (wheelAccumRef.current < 0 && dy > 0)
      ) {
        wheelAccumRef.current = 0;
      }
      wheelAccumRef.current += dy;

      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
      wheelResetTimerRef.current = window.setTimeout(() => {
        wheelAccumRef.current = 0;
        wheelResetTimerRef.current = null;
      }, 180);

      if (Math.abs(wheelAccumRef.current) >= 24) {
        wheelAccumRef.current = 0;
        wheelLockUntilRef.current = now + 220;
        handleSelectRelative(direction);
      }
    };

    rightPage.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      rightPage.removeEventListener('wheel', onWheel);
      resetWheelAccum();
    };
  }, [activeIndex, handleSelectRelative, visibleRecords.length]);

  const rightAstrolabeGanzhi = useMemo(
    () => getGanzhiDateInfo(activeRecord ? activeRecord.createdAt : Date.now()),
    [activeRecord],
  );

  const prefersReducedMotion = () => reducedMotion;

  const handleBurnDelete = (record: ReadingRecord) => {
    setConfirmDeleteOpen(false);
    if (!prefersReducedMotion() && rightPageRef.current) {
      const snapshot = captureElementToCanvas(rightPageRef.current, 'right');
      const nextKey = burnSeq + 1;
      setBurnSeq(nextKey);
      setBurningRight({
        key: nextKey,
        seed: Math.random() * 1000 + (Date.now() % 97),
        snapshot,
        originX: 0.96,
        originY: 0.96,
        durationMs: 2150,
      });
    }
    onDelete(record.id);
  };

  const handleLeftBottomConfirm = () => {
    setConfirmClearOpen(false);
    if (isTimelineMode && timelineQuestion) {
      const ids = visibleRecords.map((r) => r.id);
      if (ids.length === 0) return;
      if (!prefersReducedMotion() && spreadRef.current) {
        const nextKey = burnSeq + 1;
        setBurnSeq(nextKey);
        setBurningSpread({
          key: nextKey,
          seed: Math.random() * 1000 + (Date.now() % 97),
          snapshot: captureElementToCanvas(spreadRef.current, 'spread'),
          originX: 0.5,
          originY: 0.96,
          durationMs: 2150,
        });
      }
      if (onDeleteRecords) {
        onDeleteRecords(ids);
      } else {
        ids.forEach((id) => onDelete(id));
      }
      setTimelineQuestion(null);
      return;
    }

    if (favoritesOnly) {
      if (favoriteCount === 0) return;
      if (!prefersReducedMotion() && spreadRef.current) {
        const nextKey = burnSeq + 1;
        setBurnSeq(nextKey);
        setBurningSpread({
          key: nextKey,
          seed: Math.random() * 1000 + (Date.now() % 97),
          snapshot: captureElementToCanvas(spreadRef.current, 'spread'),
          originX: 0.5,
          originY: 0.96,
          durationMs: 2150,
        });
      }
      onClearBookmarks?.();
      return;
    }

    // Default "全部" tab clears ONLY non-bookmarked records
    if (nonFavoriteCount === 0) return;
    if (!prefersReducedMotion() && spreadRef.current) {
      const nextKey = burnSeq + 1;
      setBurnSeq(nextKey);
      setBurningRight(null);
      setBurningSpread({
        key: nextKey,
        seed: Math.random() * 1000 + (Date.now() % 97),
        snapshot: captureElementToCanvas(spreadRef.current, 'spread'),
        originX: 0.5,
        originY: 0.96,
        durationMs: 2350,
      });
    }
    onClearAll();
  };

  const handleBatchExport = async () => {
    if (!onBatchExportKeepsakes || visibleRecords.length === 0 || batchProgress) return;
    const label = isTimelineMode
      ? '同问签卡'
      : favoritesOnly
        ? '书签签卡'
        : '记录签卡';
    setBatchProgress({ done: 0, total: visibleRecords.length });
    setBatchNotice(null);
    try {
      const result = await onBatchExportKeepsakes(
        visibleRecords,
        label,
        (done, total) => setBatchProgress({ done, total }),
      );
      setBatchNotice(result.message);
      if (batchNoticeTimerRef.current !== null) window.clearTimeout(batchNoticeTimerRef.current);
      batchNoticeTimerRef.current = window.setTimeout(() => {
        batchNoticeTimerRef.current = null;
        setBatchNotice(null);
      }, 3600);
    } finally {
      setBatchProgress(null);
    }
  };

  const handleCopyAnswer = (text: string) => {
    if (!onCopyAnswerText) return;
    onCopyAnswerText(text);
    setAnswerCopiedFlash(true);
    if (copyFlashTimerRef.current !== null) {
      window.clearTimeout(copyFlashTimerRef.current);
    }
    copyFlashTimerRef.current = window.setTimeout(() => {
      copyFlashTimerRef.current = null;
      setAnswerCopiedFlash(false);
    }, 1800);
  };

  const isEditingNote = activeRecord !== null && editingNoteId === activeRecord.id;

  const openNoteEditor = (record: ReadingRecord) => {
    setNoteDraft(record.note ?? '');
    setEditingNoteId(record.id);
  };

  const commitNoteDraft = () => {
    if (activeRecord && onUpdateNote) {
      onUpdateNote(activeRecord.id, noteDraft);
    }
    setEditingNoteId(null);
  };

  const cancelNoteDraft = () => {
    setEditingNoteId(null);
  };

  // Determine left-bottom clear button state based on active view mode
  const clearActionConfig = isTimelineMode
    ? {
        available: visibleRecords.length > 0,
        tooltip: '删除此时间线',
        confirmText: `删除此时间线（${toChineseUppercaseNumber(visibleRecords.length)}则）？`,
        confirmBtn: '确认删除',
      }
    : favoritesOnly
      ? {
          available: favoriteCount > 0,
          tooltip: '清除书签',
          confirmText: `清除全部 ${toChineseUppercaseNumber(favoriteCount)} 则书签？`,
          confirmBtn: '确认清除',
        }
      : {
          available: nonFavoriteCount > 0,
          tooltip: '清空记录（保留书签）',
          confirmText:
            favoriteCount > 0
              ? `清空 ${toChineseUppercaseNumber(nonFavoriteCount)} 则记录，保留书签？`
              : `清空全部 ${toChineseUppercaseNumber(nonFavoriteCount)} 则记录？`,
          confirmBtn: '确认清空',
        };

  const renderRecordDetailBody = (record: ReadingRecord) => (
    <div className="flex w-full max-w-sm flex-col items-center">
      <p className="text-xs text-[#7c7060] dark:text-[#98a2b4]">
        {CHAPTER_MAP[record.chapterId]?.title}
      </p>
      <div
        className="my-3.5 h-px w-12 bg-[#c29b5f] dark:bg-[#d7b982] [@media(max-height:540px)]:my-2"
        aria-hidden="true"
      />
      <h2 className="font-oracle text-balance text-2xl font-semibold leading-snug tracking-wide text-[#231d17] dark:text-[#f2ede2] sm:text-[26px] [@media(max-height:540px)]:text-xl">
        <button
          type="button"
          data-testid="history-answer-copy-text"
          onClick={() => handleCopyAnswer(record.answer)}
          data-tooltip={answerCopiedFlash ? '已复制' : '轻点复制'}
          className="cursor-pointer rounded-lg px-2 py-0.5 text-center transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
        >
          {record.answer}
        </button>
      </h2>
      <div
        className="my-3.5 h-px w-12 bg-[#c29b5f] dark:bg-[#d7b982] [@media(max-height:540px)]:my-2"
        aria-hidden="true"
      />
      {!isTimelineMode ? (
        <p className="text-balance text-sm text-[#4a4138] dark:text-[#c7cfdc] [@media(max-height:540px)]:text-xs">
          {record.isSilentQuestion ? '静默之问' : record.question}
        </p>
      ) : null}
      <p className={`${isTimelineMode ? '' : 'mt-1.5 '}text-xs text-[#7b7063] dark:text-[#8993a6] [@media(max-height:540px)]:text-[11px]`}>
        {record.keyword} · {record.omen}
      </p>
      {isEditingNote ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commitNoteDraft();
          }}
          className="mt-2.5 flex w-full max-w-[16rem] items-center gap-1.5 border-b border-[#8d6833]/45 pb-1 dark:border-[#d7b982]/45"
        >
          <input
            type="text"
            maxLength={60}
            autoFocus
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                cancelNoteDraft();
              }
            }}
            placeholder="写下一句此刻批注…"
            aria-label="手写批注"
            className="font-oracle min-w-0 flex-1 bg-transparent text-center text-xs text-[#3b2f23] placeholder:text-[#9c8c76] focus:outline-none dark:text-[#eadbc0] dark:placeholder:text-[#7c879b]"
          />
          <button
            type="submit"
            aria-label="保存批注"
            data-tooltip="保存"
            className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#785624] hover:bg-[#8d6833]/12 dark:text-[#d7b982] dark:hover:bg-[#d7b982]/14"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={cancelNoteDraft}
            aria-label="取消批注"
            data-tooltip="取消"
            className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#7d6f5f] hover:bg-[#231d17]/8 dark:text-[#94a0b5] dark:hover:bg-[#d7b982]/12"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </form>
      ) : record.note ? (
        <button
          type="button"
          onClick={() => onUpdateNote && openNoteEditor(record)}
          data-tooltip={onUpdateNote ? '修改批注' : undefined}
          className={`mt-2.5 flex max-w-[16rem] flex-col items-center gap-0.5 text-[#725b3e]/90 transition-colors dark:text-[#d7b982]/80 ${
            onUpdateNote ? 'cursor-pointer hover:text-[#4e3b24] dark:hover:text-[#ebd4a6]' : 'cursor-default'
          }`}
        >
          <span className="font-oracle text-balance text-xs italic leading-relaxed">
            注：{record.note}
          </span>
          {record.noteUpdatedAt ? (
            <span className="text-[10px] tracking-[0.06em] opacity-70">
              {formatNoteTimestamp(record.noteUpdatedAt, record.createdAt)} 记
            </span>
          ) : null}
        </button>
      ) : null}
    </div>
  );

  return (
    <div
      ref={spreadRef}
      className="relative col-span-2 grid h-full w-full grid-cols-2 grid-rows-[minmax(0,1fr)]"
    >
      {/* LEFT PAGE: Scrollable list / Merged vertical Timeline view */}
      <section
        ref={leftPageRef}
        aria-label="记录左页"
        className="paper-page-left book-page-pad relative flex h-full min-h-0 flex-1 flex-col justify-between overflow-clip rounded-l-[12px] text-[#231d17] dark:text-[#ece6d9]"
      >
        <div className="book-bar-top flex shrink-0 items-center justify-between border-b border-[#231d17]/10 text-xs text-[#5c5043] dark:border-[#d7b982]/14 dark:text-[#98a2b4]">
          <span className="tracking-widest">
            {isTimelineMode ? '同问时间线' : '问卜记录'}
          </span>
          <span className="text-[#735222] dark:text-[#d7b982]">
            {isTimelineMode
              ? `回响 ${toChineseUppercaseNumber(visibleRecords.length)}`
              : `记录 ${toChineseUppercaseNumber(records.length)} · 书签 ${toChineseUppercaseNumber(favoriteCount)}`}
          </span>
        </div>

        <div className="my-3 flex min-h-0 flex-1 flex-col [@media(max-height:540px)]:my-1.5">
          {isTimelineMode && timelineQuestion ? (
            /* Merged Timeline header: question + exit + 已解决 (share moved to bottom bar) */
            <div
              key={`tl-header-${timelineQuestion}`}
              data-testid="same-question-timeline-header"
              className="timeline-enter-header mb-2.5 flex shrink-0 flex-col gap-1.5 rounded-xl border border-[#8d6833]/24 bg-[#c29b5f]/10 px-3 py-2 dark:border-[#d7b982]/24 dark:bg-[#d7b982]/8"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-oracle line-clamp-2 min-w-0 flex-1 text-xs font-semibold leading-snug text-[#2b2217] dark:text-[#f2e8d2]">
                  {timelineQuestion}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    exitMultiSelect();
                    setTimelineQuestion(null);
                  }}
                  aria-label="退出时间线"
                  data-tooltip="返回列表"
                  className="inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#735222] transition-colors hover:bg-[#8d6833]/16 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:text-[#d7b982] dark:hover:bg-[#d7b982]/20"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="timeline-resolved-toggle"
                  aria-pressed={isTimelineResolved}
                  onClick={() => onToggleQuestionResolved?.(timelineQuestion)}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982] ${
                    isTimelineResolved
                      ? 'border-[#3d7a4c]/55 bg-[#3d7a4c]/14 font-medium text-[#285a35] dark:border-[#78be8a]/50 dark:bg-[#78be8a]/18 dark:text-[#9de0ad]'
                      : 'archival-btn-surface'
                  }`}
                >
                  <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{isTimelineResolved ? '已解决' : '标记已解决'}</span>
                </button>
                <span className="text-[10.5px] tabular-nums text-[#7c7060] dark:text-[#98a2b4]">
                  共 {toChineseUppercaseNumber(visibleRecords.length)} 次回响
                </span>
              </div>
            </div>
          ) : (
            <div className="mb-2.5 flex shrink-0 items-center justify-between gap-2 [@media(max-height:540px)]:mb-1.5">
              <div className="inline-flex items-center gap-0.5 rounded-xl border border-[#8d6833]/24 bg-[#fbf7ee]/65 p-0.5 text-xs dark:border-[#d7b982]/22 dark:bg-white/[0.04]">
                <button
                  type="button"
                  aria-pressed={!favoritesOnly}
                  onClick={() => {
                    exitMultiSelect();
                    setFavoritesOnly(false);
                  }}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 transition-all ${
                    !favoritesOnly
                      ? 'archival-btn-active font-medium'
                      : 'border-transparent text-[#5c5043] hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:text-[#f2ede2]'
                  }`}
                >
                  全部
                </button>
                <button
                  type="button"
                  aria-pressed={favoritesOnly}
                  onClick={() => {
                    exitMultiSelect();
                    setFavoritesOnly(true);
                  }}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 transition-all ${
                    favoritesOnly
                      ? 'archival-btn-active font-medium'
                      : 'border-transparent text-[#5c5043] hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:text-[#f2ede2]'
                  }`}
                >
                  书签
                </button>
              </div>

              <div className="relative max-w-[180px] flex-1">
                <label htmlFor={searchInputId} className="sr-only">
                  搜索记录
                </label>
                <Search
                  className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-[#807363] dark:text-[#7e889b]"
                  aria-hidden="true"
                />
                <input
                  id={searchInputId}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜问题 / 答案…"
                  className="h-8 w-full rounded-xl border border-[#231d17]/22 bg-[#fbf8f1] pr-2 pl-7 text-xs text-[#231d17] placeholder:text-[#66594b] focus:border-[#735222] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:border-[#d7b982]/22 dark:bg-[#10151f] dark:text-[#f2ede2] dark:placeholder:text-[#8a95a8] dark:focus:border-[#d7b982] dark:focus-visible:ring-[#d7b982]"
                />
              </div>
            </div>
          )}

          {isMultiSelect && visibleRecords.length > 0 ? (
            <div
              data-testid="history-multiselect-bar"
              className="mb-2 flex shrink-0 items-center justify-between gap-2 rounded-lg border border-[#8d6833]/22 bg-[#c29b5f]/10 px-2.5 py-1 text-[11px] text-[#4e3b24] dark:border-[#d7b982]/22 dark:bg-[#d7b982]/8 dark:text-[#e6dcc8]"
            >
              <button
                type="button"
                data-testid="history-select-all-btn"
                onClick={handleToggleSelectAll}
                className="cursor-pointer font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
              >
                {allVisibleSelected ? '取消全选' : '全选'}
              </button>
              <span className="tabular-nums opacity-85">
                已选 {toChineseUppercaseNumber(selectedMultiRecords.length)} 则
              </span>
              <button
                type="button"
                onClick={exitMultiSelect}
                className="cursor-pointer opacity-75 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
              >
                完成
              </button>
            </div>
          ) : null}

          <p className="sr-only" aria-live="polite">
            当前显示 {visibleRecords.length} 条记录
          </p>

          {visibleRecords.length === 0 ? (
            <div className="paper-scroll flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto text-center">
              <div className="my-auto flex w-full flex-col items-center py-2 [@media(max-height:540px)]:py-0.5">
                <div
                  aria-hidden="true"
                  className="history-empty-stage portrait-medallion-wrap relative my-3 mb-7 flex shrink-0 items-center justify-center [@media(max-height:540px)]:my-1 [@media(max-height:540px)]:mb-3"
                >
                  <CelestialAstrolabe
                    activeBranchIdx={rightAstrolabeGanzhi.hourBranchIdx}
                    lunarPhaseIdx={rightAstrolabeGanzhi.lunarPhaseIdx}
                    solarDialDeg={rightAstrolabeGanzhi.branchDialAngleDeg}
                    eclipticLonDeg={rightAstrolabeGanzhi.solarLongitudeDeg}
                    variant="medallion"
                    className="history-empty-ring portrait-medallion-ring pointer-events-none absolute top-1/2 left-1/2 h-[15.25rem] w-[15.25rem] -translate-x-1/2 -translate-y-1/2 text-[#8d744a]/38 dark:text-[#b4c6e6]/34 [@media(max-height:540px)]:h-[7.75rem] [@media(max-height:540px)]:w-[7.75rem]"
                  />
                  <div className="history-empty-medallion bookplate-frame book-plate-medallion !mb-0 relative z-10 flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#8d6833]/20 shadow-[inset_0_1px_10px_rgba(64,44,20,0.04)] dark:border-[#d7b982]/22 dark:shadow-[inset_0_1px_14px_rgba(0,0,0,0.28)]">
                    <img
                      src={EMPTY_PLATE_SRC}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="bookplate-etching h-full w-full scale-[1.48] object-cover opacity-52 dark:opacity-55"
                    />
                  </div>
                </div>
                <p className="text-xs tracking-wider text-[#5c5043] dark:text-[#98a2b4]">
                  {records.length === 0
                    ? '还没有翻过书页。'
                    : favoritesOnly && !query.trim()
                      ? '还没有加过书签。'
                      : '没有找到匹配的记录。'}
                </p>
              </div>
            </div>
          ) : isTimelineMode ? (
            /* Vertical brass-rail timeline chronicle matching timeline share card */
            <ul
              key={`tl-list-${timelineQuestion}`}
              ref={listRef}
              aria-label="同问时间线节点"
              className="paper-scroll relative min-h-0 flex-1 overflow-y-auto pl-5 pr-1"
            >
              {visibleRecords.map((rec, idx) => {
                const isSelected = isMultiSelect
                  ? selectedIds.has(rec.id)
                  : activeRecord?.id === rec.id;
                const isLatest = idx === visibleRecords.length - 1;
                const isLast = idx === visibleRecords.length - 1;
                return (
                  <li
                    key={rec.id}
                    style={{ animationDelay: `${Math.min(idx * 42, 260)}ms` }}
                    className="timeline-enter-node relative pb-2.5 last:pb-1"
                  >
                    {/* Vertical brass rail segment */}
                    {!isLast ? (
                      <span
                        aria-hidden="true"
                        style={{ animationDelay: `${Math.min(idx * 42 + 60, 300)}ms` }}
                        className="timeline-rail-grow pointer-events-none absolute top-4 -bottom-2 -left-[12px] w-px bg-[#b58c4c]/40 dark:bg-[#d7b982]/32"
                      />
                    ) : null}
                    {/* Timeline node dot */}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-3 -left-[16px] h-[9px] w-[9px] rounded-full border-[1.5px] border-[#b58c4c] dark:border-[#d7b982] ${
                        isLatest || isSelected
                          ? 'bg-[#b58c4c] dark:bg-[#d7b982]'
                          : 'bg-[#f6f1e4] dark:bg-[#161c27]'
                      }`}
                    />
                    <button
                      type="button"
                      aria-current={!isMultiSelect && isSelected ? 'true' : undefined}
                      aria-pressed={isMultiSelect ? isSelected : undefined}
                      onClick={() => {
                        if (isMultiSelect) {
                          handleToggleSelectId(rec.id);
                          return;
                        }
                        setSelectedId(rec.id);
                        setEditingNoteId(null);
                        setConfirmDeleteOpen(false);
                        onFocusDetail?.();
                      }}
                      className={`flex w-full cursor-pointer items-start gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:focus-visible:ring-[#d7b982] ${
                        isSelected
                          ? 'border-[#b58c4c]/45 bg-[#c29b5f]/16 text-[#231d17] dark:border-[#d7b982]/35 dark:bg-[#d7b982]/14 dark:text-[#f2ede2]'
                          : 'border-transparent text-[#3a3128] hover:bg-[#8d6833]/7 dark:text-[#c7cfdc] dark:hover:bg-[#d7b982]/8'
                      }`}
                    >
                      {isMultiSelect ? (
                        <span
                          aria-hidden="true"
                          className={`mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                            isSelected
                              ? 'border-[#8d6833] bg-[#8d6833] text-[#fbf7ee] dark:border-[#d7b982] dark:bg-[#d7b982] dark:text-[#141a26]'
                              : 'border-[#8d6833]/40 bg-transparent dark:border-[#d7b982]/40'
                          }`}
                        >
                          {isSelected ? <Check className="h-2.5 w-2.5 stroke-[2.75]" /> : null}
                        </span>
                      ) : null}
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#6d6051] dark:text-[#98a2b4]">
                          <span className="truncate tabular-nums">
                            第{toChineseUppercaseNumber(idx + 1)}问 · {formatChineseDate(rec.createdAt)}
                          </span>
                          {rec.isFavorite ? (
                            <Bookmark
                              className="h-3 w-3 shrink-0 fill-[#9d3a36] text-[#9d3a36] dark:fill-[#d2655d] dark:text-[#d2655d]"
                              aria-label="已加书签"
                            />
                          ) : null}
                        </div>
                        <p className="font-oracle truncate text-[13.5px] font-semibold">
                          {rec.answer}
                        </p>
                        <p className="truncate text-[10.5px] tabular-nums text-[#7b6c58] dark:text-[#a8b0c0]">
                          {formatRecordPageLabel(rec)} · {rec.keyword} · {rec.omen}
                        </p>
                        {rec.note ? (
                          <p className="font-oracle truncate text-[11px] italic text-[#7a6042] dark:text-[#d7b982]/80">
                            “{rec.note}”
                          </p>
                        ) : null}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <ul ref={listRef} aria-label="历史记录列表" className="paper-scroll min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
              {visibleRecords.map((rec) => {
                const isSelected = isMultiSelect
                  ? selectedIds.has(rec.id)
                  : activeRecord?.id === rec.id;
                return (
                  <li key={rec.id}>
                    <button
                      type="button"
                      aria-current={!isMultiSelect && isSelected ? 'true' : undefined}
                      aria-pressed={isMultiSelect ? isSelected : undefined}
                      onClick={() => {
                        if (isMultiSelect) {
                          handleToggleSelectId(rec.id);
                          return;
                        }
                        setSelectedId(rec.id);
                        setEditingNoteId(null);
                        setConfirmDeleteOpen(false);
                        onFocusDetail?.();
                      }}
                      className={`relative flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border-b border-[#231d17]/8 px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:border-[#d7b982]/10 dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:py-1.5 ${
                        rec.isFavorite
                          ? 'border-l-2 border-l-[#9d3a36]/80 dark:border-l-[#d2655d]/80'
                          : ''
                      } ${
                        isSelected
                          ? 'bg-[#c29b5f]/18 text-[#231d17] dark:bg-[#d7b982]/16 dark:text-[#f2ede2]'
                          : rec.isFavorite
                            ? 'bg-[#9d3a36]/[0.035] text-[#2b221a] hover:bg-[#9d3a36]/[0.07] dark:bg-[#d2655d]/[0.05] dark:text-[#e6ddd2] dark:hover:bg-[#d2655d]/[0.09]'
                            : 'text-[#3a3128] hover:bg-[#8d6833]/7 dark:text-[#c7cfdc] dark:hover:bg-[#d7b982]/8'
                      }`}
                    >
                      {isMultiSelect ? (
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                            isSelected
                              ? 'border-[#8d6833] bg-[#8d6833] text-[#fbf7ee] dark:border-[#d7b982] dark:bg-[#d7b982] dark:text-[#141a26]'
                              : 'border-[#8d6833]/40 bg-transparent dark:border-[#d7b982]/40'
                          }`}
                        >
                          {isSelected ? <Check className="h-2.5 w-2.5 stroke-[2.75]" /> : null}
                        </span>
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <p className="font-oracle truncate text-sm font-semibold">
                          {rec.answer}
                        </p>
                        <p className="truncate text-[11px] text-[#5c5043] dark:text-[#98a2b4]">
                          {rec.isSilentQuestion ? '静默之问' : rec.question}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 text-[11px] tabular-nums text-[#735222] dark:text-[#d7b982]">
                        <span>{formatRecordPageLabel(rec)}</span>
                        {rec.isFavorite ? (
                          <Bookmark
                            className="h-3 w-3 shrink-0 fill-[#9d3a36] text-[#9d3a36] dark:fill-[#d2655d] dark:text-[#d2655d]"
                            aria-label="已加书签"
                          />
                        ) : null}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Left-bottom bar: [Share2] [Trash2 w/ seamless hover bridge] [ListChecks multi-select] */}
        <div className="book-bar-bottom relative z-20 flex shrink-0 items-center justify-between gap-2 border-t border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#8993a6]">
          <div className="flex items-center gap-1">
            {isMultiSelect ? (
              <>
                <button
                  type="button"
                  data-testid="history-multiselect-share-btn"
                  disabled={selectedMultiRecords.length === 0 || !onOpenKeepsake}
                  onClick={handleMultiShare}
                  aria-label="分享所选记录"
                  data-tooltip={
                    selectedMultiRecords.length === 0
                      ? '请先选择记录'
                      : selectedMultiRecords.length === 1
                        ? '分享所选签卡'
                        : `分享所选 ${selectedMultiRecords.length} 则`
                  }
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#6a5e50] transition-colors hover:bg-[#8d6833]/10 hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:cursor-not-allowed disabled:opacity-35 dark:text-[#a8b3c6] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
                >
                  <Share2 className="h-[15.5px] w-[15.5px] shrink-0" aria-hidden="true" />
                </button>

                <div
                  ref={multiDeletePopoverWrapRef}
                  className="relative flex items-center"
                  onMouseEnter={openMultiDeletePopoverByHover}
                  onMouseLeave={scheduleMultiDeletePopoverClose}
                >
                  <button
                    type="button"
                    data-testid="history-multiselect-delete-btn"
                    disabled={selectedMultiRecords.length === 0}
                    onClick={() => {
                      if (selectedMultiRecords.length === 0) return;
                      const sinceHover = performance.now() - multiDeleteHoverOpenedAtRef.current;
                      if (confirmMultiDeleteOpen && sinceHover < 320) return;
                      setConfirmMultiDeleteOpen((open) => !open);
                    }}
                    aria-label="删除所选记录"
                    aria-expanded={confirmMultiDeleteOpen}
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#8a5d4f] transition-colors hover:bg-[#8b3827]/10 hover:text-[#6e3628] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:cursor-not-allowed disabled:opacity-35 dark:text-[#d9a093] dark:hover:bg-[#8b3827]/25 dark:hover:text-[#f2bab0] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
                  >
                    <Trash2 className="h-[15.5px] w-[15.5px]" aria-hidden="true" />
                  </button>

                  {confirmMultiDeleteOpen && selectedMultiRecords.length > 0 ? (
                    <div
                      onMouseEnter={openMultiDeletePopoverByHover}
                      onMouseLeave={scheduleMultiDeletePopoverClose}
                      className="absolute bottom-full left-0 z-40 pb-2"
                    >
                      <div
                        role="dialog"
                        aria-label="确认删除所选记录"
                        data-testid="history-multiselect-delete-popover"
                        className="archival-popover-surface flex w-max max-w-[230px] flex-col gap-2 rounded-xl border px-3 py-2.5 text-[11px]"
                      >
                        <p className="leading-snug">
                          删除已选 {toChineseUppercaseNumber(selectedMultiRecords.length)} 则记录？
                        </p>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmMultiDeleteOpen(false)}
                            className="cursor-pointer rounded-md px-2 py-0.5 text-[11px] opacity-80 hover:opacity-100"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            data-testid="history-multiselect-delete-confirm-btn"
                            onClick={handleMultiDeleteConfirm}
                            className="cursor-pointer rounded-md border border-[#9d3a36]/55 bg-[#9d3a36]/14 px-2 py-0.5 font-medium text-[#8b2f2a] transition-colors hover:bg-[#9d3a36]/22 dark:border-[#e08176]/55 dark:bg-[#d2655d]/22 dark:text-[#f7c5be]"
                          >
                            确认删除
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              </>
            ) : (
              <>
                {/* Share button: in timeline opens timeline share; in records/bookmarks triggers batch share/export */}
                {isTimelineMode && onOpenKeepsake && activeRecord ? (
                  <button
                    type="button"
                    data-testid="timeline-share-btn"
                    onClick={() => onOpenKeepsake(activeRecord, 'timeline')}
                    aria-label="分享时间线"
                    data-tooltip="分享时间线"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#6a5e50] transition-colors hover:bg-[#8d6833]/10 hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:text-[#a8b3c6] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
                  >
                    <Share2 className="h-[15.5px] w-[15.5px] shrink-0" aria-hidden="true" />
                  </button>
                ) : onBatchExportKeepsakes && visibleRecords.length > 0 ? (
                  <button
                    type="button"
                    data-testid="history-batch-export-btn"
                    disabled={Boolean(batchProgress)}
                    onClick={handleBatchExport}
                    aria-label="批量分享导出签卡"
                    data-tooltip={
                      batchProgress
                        ? `打包中 ${batchProgress.done}/${batchProgress.total}`
                        : favoritesOnly
                          ? '批量导出书签签卡'
                          : '批量导出记录签卡'
                    }
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full px-2 text-[#6a5e50] transition-colors hover:bg-[#8d6833]/10 hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:cursor-wait disabled:opacity-60 dark:text-[#a8b3c6] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2] [@media(max-height:540px)]:h-7"
                  >
                    <Share2 className="h-[15.5px] w-[15.5px] shrink-0" aria-hidden="true" />
                    {batchProgress ? (
                      <span className="text-[10.5px] tabular-nums">
                        {batchProgress.done}/{batchProgress.total}
                      </span>
                    ) : null}
                  </button>
                ) : null}

                {clearActionConfig.available ? (
                  <div
                    ref={clearPopoverWrapRef}
                    className="relative flex items-center"
                    onMouseEnter={openClearPopoverByHover}
                    onMouseLeave={scheduleClearPopoverClose}
                  >
                    <button
                      type="button"
                      data-testid="history-clear-btn"
                      onClick={() => {
                        const sinceHover = performance.now() - clearHoverOpenedAtRef.current;
                        if (confirmClearOpen && sinceHover < 320) return;
                        setConfirmClearOpen((open) => !open);
                      }}
                      aria-label={clearActionConfig.tooltip}
                      aria-expanded={confirmClearOpen}
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#8a5d4f] transition-colors hover:bg-[#8b3827]/10 hover:text-[#6e3628] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:text-[#d9a093] dark:hover:bg-[#8b3827]/25 dark:hover:text-[#f2bab0] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
                    >
                      <Trash2 className="h-[15.5px] w-[15.5px]" aria-hidden="true" />
                    </button>

                    {confirmClearOpen ? (
                      /* Seamless padding-bottom bridge prevents mouseleave dead-zone on desktop */
                      <div
                        onMouseEnter={openClearPopoverByHover}
                        onMouseLeave={scheduleClearPopoverClose}
                        className="absolute bottom-full left-0 z-40 pb-2"
                      >
                        <div
                          role="dialog"
                          aria-label="确认操作"
                          data-testid="history-clear-popover"
                          className="archival-popover-surface flex w-max max-w-[230px] flex-col gap-2 rounded-xl border px-3 py-2.5 text-[11px]"
                        >
                          <p className="leading-snug">{clearActionConfig.confirmText}</p>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmClearOpen(false)}
                              className="cursor-pointer rounded-md px-2 py-0.5 text-[11px] opacity-80 hover:opacity-100"
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              data-testid="history-clear-confirm-btn"
                              onClick={handleLeftBottomConfirm}
                              className="cursor-pointer rounded-md border border-[#9d3a36]/55 bg-[#9d3a36]/14 px-2 py-0.5 font-medium text-[#8b2f2a] transition-colors hover:bg-[#9d3a36]/22 dark:border-[#e08176]/55 dark:bg-[#d2655d]/22 dark:text-[#f7c5be]"
                            >
                              {clearActionConfig.confirmBtn}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}

            {visibleRecords.length > 0 ? (
              <button
                type="button"
                data-testid="history-multiselect-toggle"
                aria-pressed={isMultiSelect}
                aria-label={isMultiSelect ? '退出多选' : '多选记录'}
                data-tooltip={isMultiSelect ? '退出多选' : '多选'}
                onClick={handleToggleMultiSelect}
                className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7 ${
                  isMultiSelect
                    ? 'bg-[#c29b5f]/22 text-[#6e4a18] dark:bg-[#d7b982]/22 dark:text-[#f2e2c2]'
                    : 'text-[#6a5e50] hover:bg-[#8d6833]/10 hover:text-[#231d17] dark:text-[#a8b3c6] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2]'
                }`}
              >
                <ListChecks className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
              </button>
            ) : null}

            {batchNotice && !isMultiSelect ? (
              <span role="status" className="truncate text-[10.5px] text-[#735222] dark:text-[#d7b982]">
                {batchNotice}
              </span>
            ) : null}
          </div>

          <span className="shrink-0 tracking-wider opacity-80">誌 · 壹</span>
        </div>
      </section>

      {/* RIGHT PAGE: Selected record detail */}
      <section
        ref={rightPageRef}
        aria-label="记录右页"
        onTouchStart={(e) => {
          if (visibleRecords.length <= 1) return;
          const target = e.target as HTMLElement | null;
          if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
          const touch = e.touches[0];
          if (!touch) return;
          const scroller = rightScrollRef.current;
          const maxScroll = scroller
            ? Math.max(0, scroller.scrollHeight - scroller.clientHeight)
            : 0;
          verticalTouchRef.current = {
            x: touch.clientX,
            y: touch.clientY,
            scrollTop: scroller ? scroller.scrollTop : 0,
            maxScroll,
          };
        }}
        onTouchCancel={() => {
          verticalTouchRef.current = null;
        }}
        onTouchEnd={(e) => {
          const start = verticalTouchRef.current;
          verticalTouchRef.current = null;
          if (!start || visibleRecords.length <= 1) return;
          const touch = e.changedTouches[0];
          if (!touch) return;
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dy) < 56 || Math.abs(dx) >= 40 || Math.abs(dy) <= Math.abs(dx) * 1.4) {
            return;
          }
          if (start.maxScroll > 4) {
            if (dy < 0 && start.scrollTop < start.maxScroll - 4) return;
            if (dy > 0 && start.scrollTop > 4) return;
          }
          handleSelectRelative(dy < 0 ? 1 : -1);
        }}
        className="paper-page-right book-page-pad relative flex h-full min-h-0 flex-1 flex-col justify-between overflow-clip overscroll-y-contain rounded-r-[12px] text-[#231d17] dark:text-[#ece6d9]"
      >
        {activeRecord ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 z-0 flex h-[17.5rem] w-[17.5rem] -translate-x-1/2 -translate-y-1/2 items-center justify-center [@media(max-height:540px)]:h-[10.5rem] [@media(max-height:540px)]:w-[10.5rem]"
          >
            {activePlateAsset && !failedPlateSrcs[activePlateAsset.src] ? (
              <div className="bookplate-frame history-plate-watermark absolute h-[60%] w-[60%] overflow-hidden rounded-full opacity-[0.13] dark:opacity-[0.15]">
                <img
                  key={activePlateAsset.src}
                  src={activePlateAsset.src}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedPlateSrcs((prev) => ({ ...prev, [activePlateAsset.src]: true }))
                  }
                  className={`bookplate-etching h-full w-full object-cover ${activePlateAsset.scaleClass}`}
                />
              </div>
            ) : null}
            <CelestialAstrolabe
              activeBranchIdx={rightAstrolabeGanzhi.hourBranchIdx}
              lunarPhaseIdx={rightAstrolabeGanzhi.lunarPhaseIdx}
              solarDialDeg={rightAstrolabeGanzhi.branchDialAngleDeg}
              eclipticLonDeg={rightAstrolabeGanzhi.solarLongitudeDeg}
              variant="medallion"
              className="relative h-full w-full text-[#8d744a]/28 dark:text-[#b4c6e6]/25"
            />
          </div>
        ) : null}

        <div className="book-bar-top relative z-10 flex shrink-0 items-center justify-between gap-2 border-b border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#98a2b4]">
          <span className="truncate text-[11px] tabular-nums tracking-[0.04em] [@media(max-height:540px)]:text-[10px]">
            {activeRecord ? formatChineseDate(activeRecord.createdAt) : '页签回看'}
          </span>
          {activeRecord ? (
            <span className="shrink-0 tabular-nums text-[#8d6833] dark:text-[#d7b982]">
              {formatRecordPageLabel(activeRecord)}
            </span>
          ) : null}
        </div>

        <div
          ref={rightScrollRef}
          className="paper-scroll relative z-10 my-3 flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain text-center [@media(max-height:540px)]:my-1.5"
        >
          <div className="my-auto flex w-full flex-col items-center">
          {activeRecord ? (
            <div key={activeRecord.id} className="reveal-ink flex w-full max-w-sm flex-col items-center">
              {renderRecordDetailBody(activeRecord)}

              {sameQuestionTotalCount > 1 ? (
                <p className="mt-3 text-[11px] tracking-wider text-[#7c7060] dark:text-[#98a2b4] [@media(max-height:540px)]:mt-2">
                  {isTimelineMode
                    ? `第 ${toChineseUppercaseNumber(activeIndex + 1)} 问 · 共 ${toChineseUppercaseNumber(sameQuestionTotalCount)} 次回响`
                    : `共 ${toChineseUppercaseNumber(sameQuestionTotalCount)} 次回响`}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 [@media(max-height:540px)]:gap-1">
              <div className="history-empty-stage portrait-medallion-wrap relative my-3 mb-7 flex shrink-0 items-center justify-center [@media(max-height:540px)]:my-1 [@media(max-height:540px)]:mb-3">
                <CelestialAstrolabe
                  activeBranchIdx={rightAstrolabeGanzhi.hourBranchIdx}
                  lunarPhaseIdx={rightAstrolabeGanzhi.lunarPhaseIdx}
                  solarDialDeg={rightAstrolabeGanzhi.branchDialAngleDeg}
                  eclipticLonDeg={rightAstrolabeGanzhi.solarLongitudeDeg}
                  variant="medallion"
                  className="history-empty-ring portrait-medallion-ring pointer-events-none absolute top-1/2 left-1/2 h-[15.25rem] w-[15.25rem] -translate-x-1/2 -translate-y-1/2 text-[#8d744a]/38 dark:text-[#b4c6e6]/34 [@media(max-height:540px)]:h-[7.75rem] [@media(max-height:540px)]:w-[7.75rem]"
                />
                <div className="history-empty-medallion bookplate-frame book-plate-medallion !mb-0 relative z-10 flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#8d6833]/20 shadow-[inset_0_1px_10px_rgba(64,44,20,0.04)] dark:border-[#d7b982]/22 dark:shadow-[inset_0_1px_14px_rgba(0,0,0,0.28)]">
                  <img
                    src={EMPTY_PLATE_SRC}
                    alt="铜版蚀刻星盘占位纹样"
                    referrerPolicy="no-referrer"
                    className="bookplate-etching h-full w-full scale-[1.48] object-cover opacity-52 dark:opacity-55"
                  />
                </div>
              </div>
              <p className="font-oracle text-base tracking-widest text-[#4a4138] dark:text-[#d6d0c4] [@media(max-height:540px)]:text-sm">
                当前无记录
              </p>
              <p className="max-w-[220px] text-xs leading-relaxed text-[#7c7060] dark:text-[#8993a6] [@media(max-height:540px)]:text-[11px]">
                合卷写下心中之问，或轻点{isPortrait ? '下方' : '右侧'}书签翻开一页。
              </p>
            </div>
          )}
          </div>
        </div>

        {activeRecord && visibleRecords.length > 1 ? (
          <div
            data-testid="history-record-pager"
            className="relative z-10 mb-2 flex shrink-0 items-center justify-center gap-3 [@media(max-height:540px)]:mb-1 [@media(max-height:540px)]:gap-2"
          >
            <button
              type="button"
              disabled={!hasPrevRecord}
              onClick={() => handleSelectRelative(-1)}
              aria-label="上一则记录"
              data-tooltip="上一则"
              className="archival-btn-surface inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:cursor-not-allowed disabled:opacity-35 dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-[3.5rem] text-center text-[11px] tabular-nums tracking-wider text-[#7c7060] dark:text-[#98a2b4]">
              {toChineseUppercaseNumber(activeIndex + 1)} / {toChineseUppercaseNumber(visibleRecords.length)}
            </span>
            <button
              type="button"
              disabled={!hasNextRecord}
              onClick={() => handleSelectRelative(1)}
              aria-label="下一则记录"
              data-tooltip="下一则"
              className="archival-btn-surface inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:cursor-not-allowed disabled:opacity-35 dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}

        {activeRecord ? (
          <p
            data-testid="history-disclaimer"
            className="relative z-10 mb-1.5 shrink-0 text-balance text-center text-[10px] leading-snug tracking-[0.02em] text-[#7c7060]/78 dark:text-[#8993a6]/78 [@media(max-height:540px)]:mb-0.5 [@media(max-height:540px)]:text-[9px]"
          >
            仅供参考，不构成建议；如需帮助请咨询相关领域专业人士
          </p>
        ) : null}

        <div className="book-bar-bottom relative z-20 flex shrink-0 items-center justify-between gap-2 border-t border-[#231d17]/10 text-xs text-[#7b7164] dark:border-[#d7b982]/14 dark:text-[#8993a6]">
          {activeRecord ? (
            <div className="flex items-center gap-0.5 sm:gap-1">
              <button
                type="button"
                onClick={() => onReopen(activeRecord)}
                aria-label="翻到这页"
                data-tooltip="翻到这页"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#785624] transition-colors hover:bg-[#8d6833]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:text-[#d7b982] dark:hover:bg-[#d7b982]/14 [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
              >
                <BookOpen className="h-[16px] w-[16px] [@media(max-height:540px)]:h-[14px] [@media(max-height:540px)]:w-[14px]" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onToggleFavorite(activeRecord.id)}
                aria-pressed={activeRecord.isFavorite}
                aria-label={activeRecord.isFavorite ? '移出书签' : '加上书签'}
                data-tooltip={activeRecord.isFavorite ? '移出书签' : '加上书签'}
                className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7 ${
                  activeRecord.isFavorite
                    ? 'bg-[#9d3a36]/14 text-[#8c2f2c] dark:bg-[#d2655d]/20 dark:text-[#f2a89f]'
                    : 'text-[#615547] hover:bg-[#231d17]/8 hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2]'
                }`}
              >
                <Bookmark
                  className="h-[16px] w-[16px] [@media(max-height:540px)]:h-[14px] [@media(max-height:540px)]:w-[14px]"
                  fill={activeRecord.isFavorite ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
              </button>
              {onUpdateNote ? (
                <button
                  type="button"
                  onClick={() =>
                    isEditingNote ? cancelNoteDraft() : openNoteEditor(activeRecord)
                  }
                  aria-pressed={isEditingNote}
                  aria-label={activeRecord.note ? '修改批注' : '题写批注'}
                  data-tooltip={activeRecord.note ? '修改批注' : '题写批注'}
                  className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7 ${
                    isEditingNote || activeRecord.note
                      ? 'text-[#8d6833] hover:bg-[#8d6833]/10 dark:text-[#d7b982] dark:hover:bg-[#d7b982]/14'
                      : 'text-[#615547] hover:bg-[#231d17]/8 hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2]'
                  }`}
                >
                  <PenLine className="h-[15px] w-[15px] [@media(max-height:540px)]:h-[13.5px] [@media(max-height:540px)]:w-[13.5px]" aria-hidden="true" />
                </button>
              ) : null}
              {onOpenKeepsake ? (
                <button
                  type="button"
                  data-testid="history-share-btn"
                  onClick={() => onOpenKeepsake(activeRecord, 'single')}
                  aria-label="分享此页"
                  data-tooltip="分享此页"
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#615547] transition-colors hover:bg-[#231d17]/8 hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:text-[#9ea7b8] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
                >
                  <Share2 className="h-[15.5px] w-[15.5px] [@media(max-height:540px)]:h-[13.5px] [@media(max-height:540px)]:w-[13.5px]" aria-hidden="true" />
                </button>
              ) : null}
              <div ref={deletePopoverWrapRef} className="relative flex items-center">
                <button
                  type="button"
                  data-testid="history-delete-btn"
                  onClick={() => setConfirmDeleteOpen((open) => !open)}
                  aria-label={isTimelineMode ? '删除此节点' : '删除此条记录'}
                  aria-expanded={confirmDeleteOpen}
                  data-tooltip={isTimelineMode ? '删除此节点' : '删除记录'}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#7d5245] transition-colors hover:bg-[#8b3827]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:text-[#d9a093] dark:hover:bg-[#8b3827]/25 [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
                >
                  <Trash2 className="h-[15.5px] w-[15.5px] [@media(max-height:540px)]:h-[14px] [@media(max-height:540px)]:w-[14px]" aria-hidden="true" />
                </button>

                {confirmDeleteOpen ? (
                  <div
                    role="dialog"
                    aria-label="确认删除"
                    data-testid="history-delete-popover"
                    className="archival-popover-surface absolute bottom-full left-1/2 z-40 mb-2 flex w-max -translate-x-1/2 flex-col gap-2 rounded-xl border px-3 py-2.5 text-[11px]"
                  >
                    <p className="whitespace-nowrap">
                      {isTimelineMode ? '删除当前选中节点？' : '确认删除此条记录？'}
                    </p>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteOpen(false)}
                        className="cursor-pointer rounded-md px-2 py-0.5 text-[11px] opacity-80 hover:opacity-100"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        data-testid="history-delete-confirm-btn"
                        onClick={() => handleBurnDelete(activeRecord)}
                        className="cursor-pointer rounded-md border border-[#9d3a36]/55 bg-[#9d3a36]/14 px-2 py-0.5 font-medium text-[#8b2f2a] transition-colors hover:bg-[#9d3a36]/22 dark:border-[#e08176]/55 dark:bg-[#d2655d]/22 dark:text-[#f7c5be]"
                      >
                        确认删除
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              {sameQuestionTotalCount > 1 ? (
                <button
                  type="button"
                  data-testid="same-question-compare"
                  onClick={handleToggleTimelineMode}
                  aria-pressed={isTimelineMode}
                  aria-label={isTimelineMode ? '退出同问时间线' : `查看同问时间线（共 ${toChineseUppercaseNumber(sameQuestionTotalCount)} 次回响）`}
                  data-tooltip={isTimelineMode ? '返回列表' : `时间线 · 共 ${toChineseUppercaseNumber(sameQuestionTotalCount)} 次回响`}
                  className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7 ${
                    isTimelineMode
                      ? 'bg-[#c29b5f]/22 text-[#6e4a18] dark:bg-[#d7b982]/22 dark:text-[#f2e2c2]'
                      : 'text-[#615547] hover:bg-[#231d17]/8 hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2]'
                  }`}
                >
                  <Clock
                    className="h-[15.5px] w-[15.5px] [@media(max-height:540px)]:h-[14px] [@media(max-height:540px)]:w-[14px]"
                    aria-hidden="true"
                  />
                </button>
              ) : null}
            </div>
          ) : (
            <span aria-hidden="true" />
          )}
          <span className="shrink-0 tabular-nums">誌 · 贰</span>
        </div>

        {/* Physically modeled burning-paper simulation consuming the deleted record page */}
        {burningRight ? (
          <BurningPageOverlay
            key={`burn-right-${burningRight.key}`}
            snapshot={burningRight.snapshot}
            roundedClassName="rounded-r-[12px]"
            seed={burningRight.seed}
            originX={burningRight.originX}
            originY={burningRight.originY}
            delayMs={burningRight.delayMs}
            durationMs={burningRight.durationMs}
            onComplete={() => setBurningRight((curr) => (curr?.key === burningRight.key ? null : curr))}
          />
        ) : null}
      </section>

      {/* Full-spread unified burning-paper simulation igniting from the bottom-center spine outward */}
      {burningSpread ? (
        <BurningPageOverlay
          key={`burn-spread-${burningSpread.key}`}
          snapshot={burningSpread.snapshot}
          roundedClassName="rounded-[12px]"
          seed={burningSpread.seed}
          originX={burningSpread.originX}
          originY={burningSpread.originY}
          durationMs={burningSpread.durationMs}
          onComplete={() => setBurningSpread((curr) => (curr?.key === burningSpread.key ? null : curr))}
        />
      ) : null}
    </div>
  );
}
