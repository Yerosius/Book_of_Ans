import {
  useCallback,
  useDeferredValue,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type UIEvent,
} from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Bookmark,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  ListChecks,
  PenLine,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { CHAPTER_MAP, ORACLE_ANSWER_BY_ID } from '../data/answers';
import type { KeepsakeShareMode, ReadingRecord } from '../types/oracle';
import {
  captureElementToCanvas,
  type CapturedPageSnapshot,
} from '../utils/capturePageCanvas';
import {
  canResolveRecord,
  formatDateByCalendar,
  formatDateTooltipByCalendar,
  formatRecordPageLabel,
  getGanzhiDateInfo,
  getQuestionThreadKey,
  toChineseUppercaseNumber,
  type CalendarDateFormat,
} from '../utils/oracle';
import {
  countActiveHistoryStatusFilters,
  DEFAULT_HISTORY_DATE_RANGE,
  filterAndSortHistoryRecords,
  formatHistoryDateRangeLabel,
  isDefaultHistoryDateRange,
  isDefaultHistoryStatusFilter,
  loadHistoryViewPrefs,
  loadSearchHistoryEntriesFromStorage,
  pushSearchHistoryEntry,
  removeSearchHistoryEntry,
  saveHistoryViewPrefs,
  saveSearchHistoryEntriesToStorage,
  searchHistoryEntriesEqual,
  type HistoryDatePreset,
  type HistoryDateRange,
  type HistoryViewPrefs,
  type SearchHistoryEntry,
} from '../utils/historySearch';
import { resolvePlateAsset } from '../utils/plates';
import {
  buildVirtualListMetrics,
  computeScrollTargetForIndex,
  sliceVirtualListLayout,
} from '../utils/virtualList';
import { resolveAppAssetUrl } from '../utils/appBase';
import { BurningPageOverlay } from './BurningPageOverlay';
import { CelestialAstrolabe } from './CelestialAstrolabe';
import { GanzhiDatePicker } from './GanzhiDatePicker';

const EMPTY_PLATE_SRC = resolveAppAssetUrl('./src/assets/images/oracle_plate_sun_1798557575233.avif');

function getLocalStorageSafe(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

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
  totalRecordCount?: number;
  hasMoreRecords?: boolean;
  isLoadingMoreRecords?: boolean;
  hasAnyFavoriteArchive?: boolean;
  hasAnyResolvedArchive?: boolean;
  onLoadMoreRecords?: () => Promise<unknown>;
  onEnsureAllRecordsLoaded?: () => Promise<ReadingRecord[] | unknown>;
  isPortrait?: boolean;
  calendarFormat?: CalendarDateFormat;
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
  onToggleQuestionResolved?: (anchorRecord: ReadingRecord) => void;
  onToggleBatchResolved?: (ids: string[]) => void;
  onCopyAnswerText?: (text: string, lang?: 'zh' | 'en') => void;
  onBatchExportKeepsakes?: (
    records: ReadingRecord[],
    label: string,
    onProgress?: (done: number, total: number) => void,
  ) => Promise<{ ok: boolean; message: string }>;
  onFocusDetail?: () => void;
}

export function BookHistorySpread({
  records,
  totalRecordCount,
  hasMoreRecords = false,
  isLoadingMoreRecords = false,
  hasAnyFavoriteArchive = false,
  hasAnyResolvedArchive = false,
  onLoadMoreRecords,
  onEnsureAllRecordsLoaded,
  isPortrait = false,
  calendarFormat = 'ganzhi',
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
  onToggleBatchResolved,
  onCopyAnswerText,
  onBatchExportKeepsakes: _onBatchExportKeepsakes,
  onFocusDetail,
}: BookHistorySpreadProps) {
  const searchInputId = useId();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [viewPrefs, setViewPrefs] = useState<HistoryViewPrefs>(() =>
    loadHistoryViewPrefs(getLocalStorageSafe()),
  );
  const [dateRange, setDateRange] = useState<HistoryDateRange>(DEFAULT_HISTORY_DATE_RANGE);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryEntry[]>(() =>
    loadSearchHistoryEntriesFromStorage(getLocalStorageSafe()),
  );
  const [searchHistoryOpen, setSearchHistoryOpen] = useState(false);
  const [timelineAnchorId, setTimelineAnchorId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(records[0]?.id ?? null);
  const [expandedResolvedKeys, setExpandedResolvedKeys] = useState<Set<string>>(() => new Set());
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isMultiSelect, setIsMultiSelect] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmMultiDeleteOpen, setConfirmMultiDeleteOpen] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [answerCopiedFlash, setAnswerCopiedFlash] = useState<'zh' | 'en' | null>(null);
  const [resolvePopTick, setResolvePopTick] = useState(0);
  const [justResolvedIds, setJustResolvedIds] = useState<Set<string>>(() => new Set());
  const resolveWashTimerRef = useRef<number | null>(null);
  const [failedPlateSrcs, setFailedPlateSrcs] = useState<Record<string, boolean>>({});
  const [burningRight, setBurningRight] = useState<ActiveBurnState | null>(null);
  const [burningSpread, setBurningSpread] = useState<ActiveBurnState | null>(null);

  const spreadRef = useRef<HTMLDivElement>(null);
  const leftPageRef = useRef<HTMLElement>(null);
  const rightPageRef = useRef<HTMLElement>(null);
  const rightScrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const clearPopoverWrapRef = useRef<HTMLDivElement>(null);
  const multiDeletePopoverWrapRef = useRef<HTMLDivElement>(null);
  const deletePopoverWrapRef = useRef<HTMLDivElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const copyFlashTimerRef = useRef<number | null>(null);
  const wheelAccumRef = useRef<number>(0);
  const wheelResetTimerRef = useRef<number | null>(null);
  const wheelLockUntilRef = useRef<number>(0);
  const verticalTouchRef = useRef<{
    x: number;
    y: number;
    scrollTop: number;
    maxScroll: number;
  } | null>(null);

  const preMultiSelectIdRef = useRef<string | null>(null);
  const burnSeqRef = useRef(1);
  const pendingBatchBurnRef = useRef<{
    ids: string[];
    restoreId: string | null;
    firstDeletedId: string;
    nextTimelineAnchorId: string | null;
  } | null>(null);

  const timelineAnchorRecord = useMemo(
    () =>
      timelineAnchorId ? records.find((r) => r.id === timelineAnchorId) ?? null : null,
    [records, timelineAnchorId],
  );
  const timelineThreadKey = timelineAnchorRecord
    ? getQuestionThreadKey(timelineAnchorRecord)
    : '';
  const timelineQuestion = timelineAnchorRecord
    ? timelineAnchorRecord.question.trim()
    : '';
  const isTimelineMode = Boolean(timelineAnchorRecord && timelineThreadKey);
  const hasDateFilter = !isDefaultHistoryDateRange(dateRange);
  const dateRangeLabel = formatHistoryDateRangeLabel(dateRange);
  const favoritesOnly = viewPrefs.favorite === 'only';
  const resolvedOnly = viewPrefs.resolved === 'only';
  const sortOrder = viewPrefs.sort;
  const activeStatusFilterCount = countActiveHistoryStatusFilters(viewPrefs);
  const activeFilterCount = activeStatusFilterCount + (hasDateFilter ? 1 : 0);
  const isDefaultStatusFilter = isDefaultHistoryStatusFilter(viewPrefs);
  const hasSearchOnlyFilters =
    hasDateFilter ||
    viewPrefs.favorite === 'exclude' ||
    viewPrefs.resolved === 'exclude' ||
    (viewPrefs.favorite === 'only' && viewPrefs.resolved === 'only');
  const showSearchInput = isSearchOpen || query.length > 0 || hasSearchOnlyFilters;
  const showSearchPanel = showSearchInput && isSearchOpen && searchHistoryOpen;
  const historyTab: 'all' | 'favorites' | 'resolved' | 'custom' = hasDateFilter
    ? 'custom'
    : viewPrefs.favorite === 'only' && viewPrefs.resolved === 'any'
      ? 'favorites'
      : viewPrefs.resolved === 'only' && viewPrefs.favorite === 'any'
        ? 'resolved'
        : isDefaultStatusFilter
          ? 'all'
          : 'custom';

  // Persist list view preferences and recent search terms
  useEffect(() => {
    saveHistoryViewPrefs(getLocalStorageSafe(), viewPrefs);
  }, [viewPrefs]);

  useEffect(() => {
    saveSearchHistoryEntriesToStorage(getLocalStorageSafe(), searchHistory);
  }, [searchHistory]);

  useEffect(() => {
    if (isSearchOpen) {
      searchInputRef.current?.focus();
    }
  }, [isSearchOpen]);

  const displayTotalRecordCount = Math.max(
    records.length,
    totalRecordCount ?? records.length,
  );
  const favoriteCount = useMemo(
    () => records.filter((r) => r.isFavorite).length,
    [records],
  );
  const resolvedCount = useMemo(
    () => records.filter((r) => Boolean(r.resolved)).length,
    [records],
  );
  const nonFavoriteCount = records.length - favoriteCount;

  const showFavoritesTab = favoriteCount > 0 || hasAnyFavoriteArchive;
  const showResolvedTab = resolvedCount > 0 || hasAnyResolvedArchive;
  const hasSecondaryTabs = showFavoritesTab || showResolvedTab;

  const needsFullArchive =
    showSearchInput ||
    !isDefaultStatusFilter ||
    hasDateFilter ||
    isTimelineMode ||
    sortOrder === 'oldest';

  // Hydrate remaining archive records whenever search, filtered tabs, timeline or oldest sort require 100% of history
  useEffect(() => {
    if (!hasMoreRecords || !onEnsureAllRecordsLoaded) return;
    if (needsFullArchive) {
      void onEnsureAllRecordsLoaded();
    }
  }, [hasMoreRecords, needsFullArchive, onEnsureAllRecordsLoaded]);

  // Auto-fallback to "全部" once archive is fully loaded and the active preset tab becomes empty
  useEffect(() => {
    if (hasMoreRecords) return;
    if (isDefaultStatusFilter) return;
    if (favoritesOnly && viewPrefs.resolved === 'any' && favoriteCount === 0) {
      setViewPrefs((prev) => ({ ...prev, favorite: 'any' }));
    } else if (
      resolvedOnly &&
      viewPrefs.favorite === 'any' &&
      resolvedCount === 0
    ) {
      setViewPrefs((prev) => ({ ...prev, resolved: 'any' }));
    }
  }, [
    hasMoreRecords,
    isDefaultStatusFilter,
    favoritesOnly,
    resolvedOnly,
    viewPrefs.favorite,
    viewPrefs.resolved,
    favoriteCount,
    resolvedCount,
  ]);

  const timelineThreadRecords = useMemo(() => {
    if (!isTimelineMode || !timelineThreadKey) return [];
    return records
      .filter((r) => getQuestionThreadKey(r) === timelineThreadKey)
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [records, isTimelineMode, timelineThreadKey]);

  const timelineOrdinalMap = useMemo(() => {
    const map = new Map<string, number>();
    timelineThreadRecords.forEach((rec, index) => {
      map.set(rec.id, index + 1);
    });
    return map;
  }, [timelineThreadRecords]);

  const visibleRecords = useMemo(() => {
    if (isTimelineMode && timelineThreadKey) {
      return deferredQuery.trim() || hasDateFilter || !isDefaultStatusFilter
        ? filterAndSortHistoryRecords(timelineThreadRecords, {
            query: deferredQuery,
            favorite: viewPrefs.favorite,
            resolved: viewPrefs.resolved,
            dateRange,
            sort: 'preserve',
          })
        : timelineThreadRecords;
    }
    return filterAndSortHistoryRecords(records, {
      query: deferredQuery,
      favorite: viewPrefs.favorite,
      resolved: viewPrefs.resolved,
      dateRange,
      sort: viewPrefs.sort,
    });
  }, [
    records,
    isTimelineMode,
    timelineThreadKey,
    timelineThreadRecords,
    deferredQuery,
    viewPrefs.favorite,
    viewPrefs.resolved,
    viewPrefs.sort,
    dateRange,
    hasDateFilter,
    isDefaultStatusFilter,
  ]);

  // Build display rows folding multi-echo resolved threads independently under their leading echo
  const displayRows = useMemo(() => {
    if (isTimelineMode) return [];
    const ascending = viewPrefs.sort === 'oldest';
    const resolvedGroups = new Map<string, ReadingRecord[]>();
    for (const rec of visibleRecords) {
      if (rec.resolved && !rec.isSilentQuestion) {
        const key = getQuestionThreadKey(rec);
        if (key) {
          const list = resolvedGroups.get(key);
          if (list) {
            list.push(rec);
          } else {
            resolvedGroups.set(key, [rec]);
          }
        }
      }
    }
    // Order each group along the active sort direction so index 0 is the row header echo
    resolvedGroups.forEach((group) => {
      if (group.length > 1) {
        group.sort((a, b) =>
          ascending ? a.createdAt - b.createdAt : b.createdAt - a.createdAt,
        );
      }
    });

    const emittedKeys = new Set<string>();
    const rows: Array<
      | { kind: 'single'; record: ReadingRecord }
      | { kind: 'resolved-group'; threadKey: string; questionLabel: string; latest: ReadingRecord; children: ReadingRecord[] }
    > = [];

    for (const rec of visibleRecords) {
      if (rec.resolved && !rec.isSilentQuestion) {
        const key = getQuestionThreadKey(rec);
        const group = key ? resolvedGroups.get(key) : undefined;
        if (group && group.length >= 2) {
          if (emittedKeys.has(key)) continue;
          emittedKeys.add(key);
          rows.push({
            kind: 'resolved-group',
            threadKey: key,
            questionLabel: group[0].question.trim(),
            latest: group[0],
            children: group.slice(1),
          });
          continue;
        }
      }
      rows.push({ kind: 'single', record: rec });
    }
    return rows;
  }, [visibleRecords, isTimelineMode, viewPrefs.sort]);

  const visibleIndexById = useMemo(() => {
    const map = new Map<string, number>();
    visibleRecords.forEach((record, index) => {
      map.set(record.id, index);
    });
    return map;
  }, [visibleRecords]);

  const activeIndex = useMemo(() => {
    if (visibleRecords.length === 0) return -1;
    if (!selectedId) return 0;
    const idx = visibleIndexById.get(selectedId);
    return idx !== undefined ? idx : 0;
  }, [visibleRecords.length, selectedId, visibleIndexById]);

  const activeRecord = activeIndex >= 0 ? visibleRecords[activeIndex] : null;
  const hasPrevRecord = activeIndex > 0;
  const hasNextRecord =
    activeIndex >= 0 && (activeIndex < visibleRecords.length - 1 || hasMoreRecords);

  // Virtual scrolling measurements & viewport tracking for left-page lists
  const [listScrollTop, setListScrollTop] = useState(0);
  const [listViewportHeight, setListViewportHeight] = useState(380);
  const [measureVersion, setMeasureVersion] = useState(0);
  const measuredHeightsRef = useRef<Map<string, number>>(new Map());
  const mountedItemElsRef = useRef<Map<string, HTMLLIElement>>(new Map());
  const itemObserverRef = useRef<ResizeObserver | null>(null);
  const virtualOffsetsRef = useRef<number[]>([]);
  const virtualHeightsRef = useRef<number[]>([]);
  const virtualEstimateRef = useRef<number>(62);
  const prevViewModeRef = useRef<string>('');
  const pendingScrollActiveRef = useRef<boolean>(false);

  const getVirtualRowKey = useCallback(
    (index: number) => {
      if (isTimelineMode) {
        return `tl:${visibleRecords[index]?.id ?? index}`;
      }
      const row = displayRows[index];
      if (!row) return `row:${index}`;
      return row.kind === 'resolved-group' ? `rg:${row.threadKey}` : `rec:${row.record.id}`;
    },
    [displayRows, isTimelineMode, visibleRecords],
  );

  const virtualItemCount = isTimelineMode ? visibleRecords.length : displayRows.length;
  const virtualEstimatedItemHeight = isTimelineMode ? 84 : 62;
  const virtualGap = isTimelineMode ? 0 : 2;
  virtualEstimateRef.current = virtualEstimatedItemHeight;

  const virtualMetrics = useMemo(
    () =>
      buildVirtualListMetrics({
        itemCount: virtualItemCount,
        getItemKey: getVirtualRowKey,
        measuredHeights: measuredHeightsRef.current,
        estimatedItemHeight: virtualEstimatedItemHeight,
        gap: virtualGap,
      }),
    [
      getVirtualRowKey,
      measureVersion,
      virtualEstimatedItemHeight,
      virtualGap,
      virtualItemCount,
    ],
  );

  const virtualLayout = useMemo(
    () =>
      sliceVirtualListLayout(virtualMetrics, {
        scrollTop: listScrollTop,
        viewportHeight: listViewportHeight,
        overscanPx: 320,
      }),
    [virtualMetrics, listScrollTop, listViewportHeight],
  );

  virtualOffsetsRef.current = virtualMetrics.offsets;
  virtualHeightsRef.current = virtualMetrics.heights;

  const rowIndexByRecordId = useMemo(() => {
    const map = new Map<string, number>();
    if (isTimelineMode) return map;
    displayRows.forEach((row, index) => {
      if (row.kind === 'single') {
        map.set(row.record.id, index);
      } else {
        map.set(row.latest.id, index);
        for (const child of row.children) {
          map.set(child.id, index);
        }
      }
    });
    return map;
  }, [displayRows, isTimelineMode]);

  const activeVirtualIndex = useMemo(() => {
    if (!activeRecord) return -1;
    if (isTimelineMode) {
      return activeIndex;
    }
    return rowIndexByRecordId.get(activeRecord.id) ?? -1;
  }, [activeIndex, activeRecord, isTimelineMode, rowIndexByRecordId]);

  useLayoutEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      let changed = false;
      let scrollDelta = 0;
      const listEl = listRef.current;
      const currentTop = listEl?.scrollTop ?? 0;

      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        const key = el.dataset.virtualKey;
        if (!key) continue;
        const measured = Math.round(el.getBoundingClientRect().height * 10) / 10;
        if (!Number.isFinite(measured) || measured <= 0) continue;
        const prev = measuredHeightsRef.current.get(key) ?? virtualEstimateRef.current;
        if (Math.abs(measured - prev) >= 0.5) {
          measuredHeightsRef.current.set(key, measured);
          changed = true;
          const idx = Number(el.dataset.virtualIndex);
          if (
            listEl &&
            Number.isFinite(idx) &&
            idx >= 0 &&
            (virtualOffsetsRef.current[idx] ?? Number.POSITIVE_INFINITY) < currentTop - 1
          ) {
            scrollDelta += measured - prev;
          }
        }
      }

      if (changed) {
        if (scrollDelta !== 0 && listEl) {
          listEl.scrollTop += scrollDelta;
          setListScrollTop(listEl.scrollTop);
        }
        setMeasureVersion((v) => v + 1);
      }
    });

    itemObserverRef.current = observer;
    mountedItemElsRef.current.forEach((el) => {
      observer.observe(el);
    });

    return () => {
      observer.disconnect();
      if (itemObserverRef.current === observer) {
        itemObserverRef.current = null;
      }
    };
  }, []);

  const registerVirtualItemRef = useCallback(
    (key: string, el: HTMLLIElement | null) => {
      const prevEl = mountedItemElsRef.current.get(key);
      if (prevEl && prevEl !== el) {
        itemObserverRef.current?.unobserve(prevEl);
        mountedItemElsRef.current.delete(key);
      }
      if (el) {
        mountedItemElsRef.current.set(key, el);
        itemObserverRef.current?.observe(el);
      }
    },
    [],
  );

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const modeKey = `${
      isTimelineMode
        ? `tl:${timelineThreadKey}`
        : `${historyTab}:${viewPrefs.favorite}:${viewPrefs.resolved}`
    }|${dateRange.preset}:${dateRange.from ?? ''}:${dateRange.to ?? ''}|${viewPrefs.sort}|${deferredQuery.trim()}`;
    if (prevViewModeRef.current && prevViewModeRef.current !== modeKey) {
      el.scrollTop = 0;
      setListScrollTop(0);
    }
    prevViewModeRef.current = modeKey;

    const updateHeight = () => {
      const nextH = el.clientHeight;
      if (nextH > 0) {
        setListViewportHeight((prev) => (Math.abs(prev - nextH) >= 1 ? nextH : prev));
      }
    };
    updateHeight();

    if (typeof ResizeObserver === 'undefined') return;
    const viewportObserver = new ResizeObserver(updateHeight);
    viewportObserver.observe(el);
    return () => viewportObserver.disconnect();
  }, [
    historyTab,
    isTimelineMode,
    timelineThreadKey,
    viewPrefs.favorite,
    viewPrefs.resolved,
    viewPrefs.sort,
    dateRange,
    deferredQuery,
    visibleRecords.length === 0,
  ]);

  const handleListScroll = useCallback(
    (event: UIEvent<HTMLDivElement>) => {
      const el = event.currentTarget;
      const nextTop = el.scrollTop;
      setListScrollTop(nextTop);
      if (
        hasMoreRecords &&
        !isLoadingMoreRecords &&
        onLoadMoreRecords &&
        el.scrollHeight - (nextTop + el.clientHeight) <= 420
      ) {
        void onLoadMoreRecords();
      }
    },
    [hasMoreRecords, isLoadingMoreRecords, onLoadMoreRecords],
  );

  // Automatically top up records if deletions leave the scroll viewport shorter than one screen while more exist
  useEffect(() => {
    if (!hasMoreRecords || isLoadingMoreRecords || !onLoadMoreRecords) return;
    const el = listRef.current;
    if (!el) return;
    if (el.clientHeight > 0 && el.scrollHeight <= el.clientHeight + 360) {
      void onLoadMoreRecords();
    }
  }, [
    hasMoreRecords,
    isLoadingMoreRecords,
    onLoadMoreRecords,
    records.length,
    virtualLayout.totalHeight,
  ]);

  // Auto-expand a collapsed resolved group if keyboard/wheel steps onto one of its child records
  useEffect(() => {
    if (!activeRecord || isTimelineMode) return;
    const parentGroup = displayRows.find(
      (row) =>
        row.kind === 'resolved-group' &&
        row.children.some((child) => child.id === activeRecord.id),
    );
    if (parentGroup && parentGroup.kind === 'resolved-group') {
      setExpandedResolvedKeys((prev) => {
        if (prev.has(parentGroup.threadKey)) return prev;
        const next = new Set(prev);
        next.add(parentGroup.threadKey);
        return next;
      });
    }
  }, [activeRecord, displayRows, isTimelineMode]);

  const activePlateAsset = useMemo(
    () =>
      activeRecord
        ? resolvePlateAsset(activeRecord.plateIndex, activeRecord.id, activeRecord)
        : null,
    [activeRecord],
  );

  const activeThreadKey = useMemo(
    () => (activeRecord ? getQuestionThreadKey(activeRecord) : ''),
    [activeRecord],
  );

  const threadCountByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const record of records) {
      const key = getQuestionThreadKey(record);
      if (!key) continue;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [records]);

  const sameQuestionTotalCount = activeThreadKey
    ? (threadCountByKey.get(activeThreadKey) ?? 0)
    : 0;

  const isTimelineResolved = useMemo(
    () => (isTimelineMode ? timelineThreadRecords.some((r) => r.resolved) : false),
    [isTimelineMode, timelineThreadRecords],
  );

  const timelineResolvedAt = useMemo(() => {
    if (!isTimelineMode) return null;
    const match = timelineThreadRecords.find((r) => r.resolved && typeof r.resolvedAt === 'number');
    return match?.resolvedAt ?? null;
  }, [isTimelineMode, timelineThreadRecords]);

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

  // Exit timeline mode automatically if its anchor record was removed
  useEffect(() => {
    if (!timelineAnchorId) return;
    if (!timelineAnchorRecord || !timelineThreadKey) {
      setTimelineAnchorId(null);
    }
  }, [timelineAnchorId, timelineAnchorRecord, timelineThreadKey]);

  // Dismiss popovers & search panel on outside click or Escape
  useEffect(() => {
    if (!confirmClearOpen && !confirmDeleteOpen && !confirmMultiDeleteOpen && !isSearchOpen) {
      return;
    }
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
      if (isSearchOpen && searchWrapRef.current && !searchWrapRef.current.contains(target)) {
        setSearchHistoryOpen(false);
        if (!query.trim() && !hasSearchOnlyFilters) {
          setIsSearchOpen(false);
        }
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmClearOpen(false);
        setConfirmDeleteOpen(false);
        setConfirmMultiDeleteOpen(false);
        setSearchHistoryOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [confirmClearOpen, confirmDeleteOpen, confirmMultiDeleteOpen, isSearchOpen, query, hasSearchOnlyFilters]);

  useEffect(() => {
    return () => {
      if (copyFlashTimerRef.current !== null) window.clearTimeout(copyFlashTimerRef.current);
      if (resolveWashTimerRef.current !== null) window.clearTimeout(resolveWashTimerRef.current);
    };
  }, []);

  const commitSearchHistoryTerm = useCallback((raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    setSearchHistory((prev) => {
      const next = pushSearchHistoryEntry(prev, trimmed, Date.now());
      return searchHistoryEntriesEqual(prev, next) ? prev : next;
    });
  }, []);

  // Remember settled search phrases (debounced), so intermediate IME/typing fragments are not stored
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) return;
    const timer = window.setTimeout(() => {
      commitSearchHistoryTerm(trimmed);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [query, commitSearchHistoryTerm]);

  const flashResolvedIds = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setResolvePopTick((prev) => prev + 1);
    setJustResolvedIds(new Set(ids));
    if (resolveWashTimerRef.current !== null) {
      window.clearTimeout(resolveWashTimerRef.current);
    }
    resolveWashTimerRef.current = window.setTimeout(() => {
      resolveWashTimerRef.current = null;
      setJustResolvedIds(new Set());
    }, 820);
  }, []);

  const handleResolveRecord = useCallback(
    (record: ReadingRecord) => {
      if (!onToggleQuestionResolved || !canResolveRecord(record)) return;
      const threadKey = getQuestionThreadKey(record);
      const willResolve = threadKey
        ? !records.some((r) => getQuestionThreadKey(r) === threadKey && r.resolved)
        : !record.resolved;
      if (willResolve) {
        const affectedIds = threadKey
          ? records
              .filter((r) => getQuestionThreadKey(r) === threadKey)
              .map((r) => r.id)
          : [record.id];
        flashResolvedIds(affectedIds);
      }
      onToggleQuestionResolved(record);
    },
    [flashResolvedIds, onToggleQuestionResolved, records],
  );

  const toggleResolvedGroup = (threadKey: string) => {
    setExpandedResolvedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(threadKey)) {
        next.delete(threadKey);
      } else {
        next.add(threadKey);
      }
      return next;
    });
  };

  const exitMultiSelect = useCallback(() => {
    setIsMultiSelect(false);
    setSelectedIds(new Set());
    setConfirmMultiDeleteOpen(false);
    preMultiSelectIdRef.current = null;
  }, []);

  const handleToggleMultiSelect = () => {
    setConfirmClearOpen(false);
    setConfirmDeleteOpen(false);
    setConfirmMultiDeleteOpen(false);
    if (isMultiSelect) {
      exitMultiSelect();
      return;
    }
    preMultiSelectIdRef.current = activeRecord?.id ?? null;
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

  const resolvableSelectedRecords = useMemo(
    () => selectedMultiRecords.filter((r) => canResolveRecord(r)),
    [selectedMultiRecords],
  );
  const allSelectedAreResolved =
    resolvableSelectedRecords.length > 0 &&
    resolvableSelectedRecords.every((r) => Boolean(r.resolved));

  const handleMultiResolve = () => {
    if (resolvableSelectedRecords.length === 0) return;
    const ids = resolvableSelectedRecords.map((r) => r.id);
    if (!allSelectedAreResolved) {
      const newlyResolved = resolvableSelectedRecords
        .filter((r) => !r.resolved)
        .map((r) => r.id);
      flashResolvedIds(newlyResolved);
    }
    if (onToggleBatchResolved) {
      onToggleBatchResolved(ids);
    } else if (onToggleQuestionResolved) {
      const seenThreads = new Set<string>();
      resolvableSelectedRecords.forEach((rec) => {
        const key = getQuestionThreadKey(rec);
        if (key) {
          if (seenThreads.has(key)) return;
          seenThreads.add(key);
        }
        onToggleQuestionResolved(rec);
      });
    }
    exitMultiSelect();
  };

  const commitBatchDelete = useCallback(
    (
      ids: string[],
      restoreId: string | null,
      nextTimelineAnchorId: string | null,
      captureRightSnapshot: boolean,
    ) => {
      if (captureRightSnapshot && rightPageRef.current) {
        const snapshot = captureElementToCanvas(rightPageRef.current, 'right');
        const nextKey = burnSeqRef.current + 1;
        burnSeqRef.current = nextKey;
        setBurningRight({
          key: nextKey,
          seed: Math.random() * 1000 + (Date.now() % 97),
          snapshot,
          originX: 0.96,
          originY: 0.96,
          durationMs: 2150,
        });
      }
      if (isTimelineMode) {
        setTimelineAnchorId(nextTimelineAnchorId);
      }
      if (onDeleteRecords) {
        onDeleteRecords(ids);
      } else {
        ids.forEach((id) => onDelete(id));
      }
      setSelectedId(restoreId);
      exitMultiSelect();
    },
    [exitMultiSelect, isTimelineMode, onDelete, onDeleteRecords],
  );

  // When batch delete needs to snapshot a record that wasn't on the right page yet,
  // capture it right after React commits that record into rightPageRef before paint.
  useLayoutEffect(() => {
    const pending = pendingBatchBurnRef.current;
    if (!pending) return;
    if (activeRecord?.id !== pending.firstDeletedId) return;
    pendingBatchBurnRef.current = null;
    commitBatchDelete(pending.ids, pending.restoreId, pending.nextTimelineAnchorId, true);
  }, [activeRecord?.id, commitBatchDelete]);

  const handleMultiDeleteConfirm = () => {
    const selectedSet = new Set(selectedMultiRecords.map((r) => r.id));
    setConfirmMultiDeleteOpen(false);
    if (selectedSet.size === 0) return;

    const deletedInListOrder = visibleRecords.filter((r) => selectedSet.has(r.id));
    const ids = deletedInListOrder.map((r) => r.id);
    const firstDeleted = deletedInListOrder[0];
    const remainingRecords = visibleRecords.filter((r) => !selectedSet.has(r.id));
    const preMultiId = preMultiSelectIdRef.current;
    const restoreId =
      preMultiId &&
      !selectedSet.has(preMultiId) &&
      remainingRecords.some((r) => r.id === preMultiId)
        ? preMultiId
        : remainingRecords[0]?.id ?? null;

    const nextTimelineAnchorId = isTimelineMode
      ? timelineAnchorId && !selectedSet.has(timelineAnchorId)
        ? timelineAnchorId
        : remainingRecords[0]?.id ?? null
      : null;

    if (!prefersReducedMotion() && rightPageRef.current && firstDeleted) {
      if (activeRecord?.id === firstDeleted.id) {
        commitBatchDelete(ids, restoreId, nextTimelineAnchorId, true);
        return;
      }
      pendingBatchBurnRef.current = {
        ids,
        restoreId,
        firstDeletedId: firstDeleted.id,
        nextTimelineAnchorId,
      };
      setSelectedId(firstDeleted.id);
      return;
    }

    commitBatchDelete(ids, restoreId, nextTimelineAnchorId, false);
  };

  const handleShareAllVisible = async () => {
    if (!onOpenKeepsake || visibleRecords.length === 0) return;
    if (isTimelineMode && activeRecord) {
      onOpenKeepsake(activeRecord, 'timeline');
      return;
    }
    let sourceRecords = visibleRecords;
    if (
      hasMoreRecords &&
      onEnsureAllRecordsLoaded &&
      isDefaultStatusFilter &&
      !hasDateFilter &&
      !query.trim()
    ) {
      const loaded = await onEnsureAllRecordsLoaded();
      if (Array.isArray(loaded) && loaded.length > 0) {
        sourceRecords = loaded as ReadingRecord[];
      }
    }
    const sorted = [...sourceRecords].sort((a, b) => a.createdAt - b.createdAt);
    if (sorted.length === 1) {
      onOpenKeepsake(sorted[0], 'single');
      return;
    }
    onOpenKeepsake(sorted[sorted.length - 1], 'timeline', sorted);
  };

  const handleToggleTimelineMode = () => {
    if (!activeRecord || !activeThreadKey) return;
    setConfirmClearOpen(false);
    setConfirmDeleteOpen(false);
    setSearchHistoryOpen(false);
    exitMultiSelect();
    if (isTimelineMode && timelineThreadKey === activeThreadKey) {
      setTimelineAnchorId(null);
      setQuery('');
      setDateRange(DEFAULT_HISTORY_DATE_RANGE);
      setIsSearchOpen(false);
      setSelectedId(activeRecord.id);
      return;
    }
    setTimelineAnchorId(activeRecord.id);
    setViewPrefs((prev) => ({ ...prev, favorite: 'any', resolved: 'any' }));
    setDateRange(DEFAULT_HISTORY_DATE_RANGE);
    setQuery('');
    setIsSearchOpen(false);
    setSelectedId(activeRecord.id);
    setEditingNoteId(null);
  };

  const handleSelectRelative = useCallback(
    (delta: -1 | 1) => {
      if (activeIndex < 0) return;
      const nextIdx = activeIndex + delta;
      if (nextIdx < 0) return;
      if (nextIdx >= visibleRecords.length) {
        if (delta > 0 && hasMoreRecords && !isLoadingMoreRecords) {
          void onLoadMoreRecords?.();
        }
        return;
      }
      setSelectedId(visibleRecords[nextIdx].id);
      setEditingNoteId(null);
      setConfirmDeleteOpen(false);
      if (
        delta > 0 &&
        nextIdx >= visibleRecords.length - 12 &&
        hasMoreRecords &&
        !isLoadingMoreRecords
      ) {
        void onLoadMoreRecords?.();
      }
    },
    [activeIndex, hasMoreRecords, isLoadingMoreRecords, onLoadMoreRecords, visibleRecords],
  );

  // Keep the highlighted list item / timeline node visible when stepping (supports offscreen virtualized items)
  useEffect(() => {
    const listEl = listRef.current;
    if (!listEl || !activeRecord?.id) return;
    const activeItem = listEl.querySelector<HTMLElement>('[aria-current="true"]');
    if (activeItem) {
      pendingScrollActiveRef.current = false;
      activeItem.scrollIntoView({ block: 'nearest' });
      if (Math.abs(listEl.scrollTop - listScrollTop) >= 1) {
        setListScrollTop(listEl.scrollTop);
      }
      return;
    }
    if (activeVirtualIndex >= 0) {
      const targetTop = computeScrollTargetForIndex({
        index: activeVirtualIndex,
        offsets: virtualOffsetsRef.current,
        heights: virtualHeightsRef.current,
        currentScrollTop: listEl.scrollTop,
        viewportHeight: listEl.clientHeight || listViewportHeight,
        block: 'nearest',
      });
      if (targetTop !== null) {
        pendingScrollActiveRef.current = true;
        listEl.scrollTop = targetTop;
        setListScrollTop(targetTop);
      }
    }
  }, [activeRecord?.id, isTimelineMode]);

  useEffect(() => {
    if (!pendingScrollActiveRef.current) return;
    const listEl = listRef.current;
    const activeItem = listEl?.querySelector<HTMLElement>('[aria-current="true"]');
    if (listEl && activeItem) {
      pendingScrollActiveRef.current = false;
      activeItem.scrollIntoView({ block: 'nearest' });
      setListScrollTop(listEl.scrollTop);
    }
  }, [measureVersion, virtualLayout.startIndex, virtualLayout.endIndex]);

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
    if (isTimelineMode && record.id === timelineAnchorId) {
      const sibling = visibleRecords.find((r) => r.id !== record.id);
      setTimelineAnchorId(sibling?.id ?? null);
    }
    if (!prefersReducedMotion() && rightPageRef.current) {
      const snapshot = captureElementToCanvas(rightPageRef.current, 'right');
      const nextKey = burnSeqRef.current + 1;
      burnSeqRef.current = nextKey;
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
    if (isTimelineMode && timelineThreadKey) {
      const ids = visibleRecords.map((r) => r.id);
      if (ids.length === 0) return;
      if (!prefersReducedMotion() && spreadRef.current) {
        const nextKey = burnSeqRef.current + 1;
        burnSeqRef.current = nextKey;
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
      setTimelineAnchorId(null);
      return;
    }

    if (historyTab === 'favorites') {
      if (favoriteCount === 0) return;
      if (!prefersReducedMotion() && spreadRef.current) {
        const nextKey = burnSeqRef.current + 1;
        burnSeqRef.current = nextKey;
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

    if (historyTab === 'resolved') {
      const resolvedIds = records.filter((r) => Boolean(r.resolved)).map((r) => r.id);
      if (resolvedIds.length === 0) return;
      if (!prefersReducedMotion() && spreadRef.current) {
        const nextKey = burnSeqRef.current + 1;
        burnSeqRef.current = nextKey;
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
        onDeleteRecords(resolvedIds);
      } else {
        resolvedIds.forEach((id) => onDelete(id));
      }
      return;
    }

    // Default "全部" tab clears ONLY non-bookmarked records
    if (historyTab !== 'all') return;
    if (nonFavoriteCount === 0) return;
    if (!prefersReducedMotion() && spreadRef.current) {
      const nextKey = burnSeqRef.current + 1;
      burnSeqRef.current = nextKey;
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

  const handleCopyAnswer = (text: string, lang: 'zh' | 'en' = 'zh') => {
    if (!onCopyAnswerText) return;
    onCopyAnswerText(text, lang);
    setAnswerCopiedFlash(lang);
    if (copyFlashTimerRef.current !== null) {
      window.clearTimeout(copyFlashTimerRef.current);
    }
    copyFlashTimerRef.current = window.setTimeout(() => {
      copyFlashTimerRef.current = null;
      setAnswerCopiedFlash(null);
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

  const handleClearStatusFilters = () => {
    exitMultiSelect();
    setViewPrefs((prev) => ({ ...prev, favorite: 'any', resolved: 'any' }));
    setDateRange(DEFAULT_HISTORY_DATE_RANGE);
  };

  const applyStatusPreset = (preset: 'all' | 'favorites' | 'resolved') => {
    exitMultiSelect();
    setDateRange(DEFAULT_HISTORY_DATE_RANGE);
    setViewPrefs((prev) => ({
      ...prev,
      favorite: preset === 'favorites' ? 'only' : 'any',
      resolved: preset === 'resolved' ? 'only' : 'any',
    }));
  };

  const toggleFavoriteFilter = (value: 'only' | 'exclude') => {
    exitMultiSelect();
    setViewPrefs((prev) => ({
      ...prev,
      favorite: prev.favorite === value ? 'any' : value,
    }));
  };

  const toggleResolvedFilter = (value: 'only' | 'exclude') => {
    exitMultiSelect();
    setViewPrefs((prev) => ({
      ...prev,
      resolved: prev.resolved === value ? 'any' : value,
    }));
  };

  const selectDatePreset = (preset: Exclude<HistoryDatePreset, 'custom'>) => {
    exitMultiSelect();
    setDateRange((prev) =>
      prev.preset === preset ? DEFAULT_HISTORY_DATE_RANGE : { preset },
    );
  };

  const updateCustomDateBound = (bound: 'from' | 'to', value: string) => {
    exitMultiSelect();
    setDateRange((prev) => {
      const nextFrom = bound === 'from' ? value : prev.preset === 'custom' ? prev.from ?? '' : '';
      const nextTo = bound === 'to' ? value : prev.preset === 'custom' ? prev.to ?? '' : '';
      if (!nextFrom && !nextTo) return DEFAULT_HISTORY_DATE_RANGE;
      return { preset: 'custom', from: nextFrom || undefined, to: nextTo || undefined };
    });
  };

  const handleRemoveLastSearchTag = () => {
    exitMultiSelect();
    if (hasDateFilter) {
      setDateRange(DEFAULT_HISTORY_DATE_RANGE);
    } else if (viewPrefs.resolved !== 'any') {
      setViewPrefs((prev) => ({ ...prev, resolved: 'any' }));
    } else if (viewPrefs.favorite !== 'any') {
      setViewPrefs((prev) => ({ ...prev, favorite: 'any' }));
    }
  };

  const toggleSortOrder = () => {
    exitMultiSelect();
    setViewPrefs((prev) => ({
      ...prev,
      sort: prev.sort === 'newest' ? 'oldest' : 'newest',
    }));
  };

  const applySearchHistoryTerm = (term: string) => {
    setQuery(term);
    setIsSearchOpen(true);
    setSearchHistoryOpen(false);
    commitSearchHistoryTerm(term);
    searchInputRef.current?.focus();
  };

  const handleRemoveSearchHistoryTerm = (term: string) => {
    setSearchHistory((prev) => removeSearchHistoryEntry(prev, term));
  };

  const handleClearSearchHistory = () => {
    setSearchHistory([]);
  };

  const handleCloseSearchAndClear = () => {
    setQuery('');
    setViewPrefs((prev) => ({ ...prev, favorite: 'any', resolved: 'any' }));
    setDateRange(DEFAULT_HISTORY_DATE_RANGE);
    setIsSearchOpen(false);
    setSearchHistoryOpen(false);
  };

  const statusChipClass = (active: boolean) =>
    `cursor-pointer whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982] ${
      active
        ? 'border-[#8d6833]/45 bg-[#c29b5f]/22 font-medium text-[#5f4318] dark:border-[#d7b982]/40 dark:bg-[#d7b982]/20 dark:text-[#f2e2c2]'
        : 'border-[#231d17]/14 bg-transparent text-[#5c5043] hover:border-[#8d6833]/28 hover:text-[#231d17] dark:border-[#d7b982]/16 dark:text-[#9ea7b8] dark:hover:text-[#f2ede2]'
    }`;

  // Determine left-bottom clear button state based on active view mode
  const clearActionConfig = isTimelineMode
    ? {
        available: timelineThreadRecords.length > 0,
        tooltip: '删除此时间线',
        confirmText: `删除此时间线（${toChineseUppercaseNumber(timelineThreadRecords.length)}则）？`,
        confirmBtn: '确认删除',
      }
    : historyTab === 'favorites'
      ? {
          available: favoriteCount > 0,
          tooltip: '清除书签',
          confirmText: `清除全部 ${toChineseUppercaseNumber(favoriteCount)} 则书签？`,
          confirmBtn: '确认清除',
        }
      : historyTab === 'resolved'
        ? {
            available: resolvedCount > 0,
            tooltip: '清除已解决记录',
            confirmText: `清除全部 ${toChineseUppercaseNumber(resolvedCount)} 则已解决记录？`,
            confirmBtn: '确认清除',
          }
        : historyTab === 'all'
          ? {
              available: nonFavoriteCount > 0 || hasMoreRecords,
              tooltip: '清空记录（保留书签）',
              confirmText: hasMoreRecords
                ? '清空未加书签的历史记录，保留书签？'
                : favoriteCount > 0
                  ? `清空 ${toChineseUppercaseNumber(nonFavoriteCount)} 则记录，保留书签？`
                  : `清空全部 ${toChineseUppercaseNumber(nonFavoriteCount)} 则记录？`,
              confirmBtn: '确认清空',
            }
          : {
              available: false,
              tooltip: '筛选状态下不可批量清空',
              confirmText: '',
              confirmBtn: '确认清空',
            };

  const shareAllTooltip = isTimelineMode
    ? '分享时间线'
    : visibleRecords.length === 1
      ? '分享此页'
      : historyTab === 'favorites'
        ? '分享书签合集'
        : historyTab === 'resolved'
          ? '分享已解决合集'
          : historyTab === 'custom'
            ? '分享筛选结果'
            : '分享记录合集';

  const headerStatsText = (() => {
    if (isTimelineMode) {
      if (deferredQuery.trim() || hasDateFilter || !isDefaultStatusFilter) {
        return `筛出 ${toChineseUppercaseNumber(visibleRecords.length)} / ${toChineseUppercaseNumber(timelineThreadRecords.length)} 次回响`;
      }
      return `共 ${toChineseUppercaseNumber(timelineThreadRecords.length)} 次回响`;
    }
    if (deferredQuery.trim() || !isDefaultStatusFilter || hasDateFilter) {
      return `筛出 ${toChineseUppercaseNumber(visibleRecords.length)} / ${toChineseUppercaseNumber(displayTotalRecordCount)}`;
    }
    const parts = [`记录 ${toChineseUppercaseNumber(displayTotalRecordCount)}`];
    if (favoriteCount > 0) parts.push(`书签 ${toChineseUppercaseNumber(favoriteCount)}`);
    if (resolvedCount > 0) parts.push(`已解决 ${toChineseUppercaseNumber(resolvedCount)}`);
    return parts.join(' · ');
  })();

  const renderRecordDetailBody = (record: ReadingRecord) => {
    const originalAnswer =
      record.original || ORACLE_ANSWER_BY_ID[record.answerId]?.original || '';
    return (
      <div className="flex w-full max-w-sm flex-col items-center">
        <p className="text-xs text-[#7c7060] dark:text-[#98a2b4]">
          {CHAPTER_MAP[record.chapterId]?.title}
        </p>
        <div
          className="my-3.5 h-px w-12 bg-[#c29b5f] dark:bg-[#d7b982] [@media(max-height:540px)]:my-2"
          aria-hidden="true"
        />
        <div className="flex flex-col items-center gap-2.5 [@media(max-height:540px)]:gap-1">
          <h2 className="font-oracle text-balance text-[clamp(1.75rem,3vw,2.4rem)] font-semibold leading-[1.45] tracking-[0.04em] text-[#1e1812] dark:text-[#f2ede2] [@media(max-height:540px)]:text-xl [@media(max-height:540px)]:leading-[1.38]">
            <button
              type="button"
              data-testid="history-answer-copy-text"
              onClick={() => handleCopyAnswer(record.answer, 'zh')}
              data-tooltip={answerCopiedFlash === 'zh' ? '已复制' : '轻点复制'}
              data-tooltip-tone={answerCopiedFlash === 'zh' ? 'success' : undefined}
              className={`cursor-pointer rounded-xl px-2.5 py-0.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982] ${
                answerCopiedFlash === 'zh'
                  ? 'bg-[#2f7a44]/10 text-[#235d34] dark:bg-[#78be8a]/16 dark:text-[#a8e0b6]'
                  : 'hover:bg-[#231d17]/[0.06] dark:hover:bg-white/[0.08]'
              }`}
            >
              {record.answer}
            </button>
          </h2>
          {originalAnswer ? (
            <button
              type="button"
              lang="en"
              data-testid="history-original-text"
              onClick={() => handleCopyAnswer(originalAnswer, 'en')}
              data-tooltip={answerCopiedFlash === 'en' ? '已复制' : '轻点复制英文'}
              data-tooltip-tone={answerCopiedFlash === 'en' ? 'success' : undefined}
              className={`font-engraved-italic max-w-[17.5rem] cursor-pointer rounded-lg px-2 py-0.5 text-balance text-[12px] leading-snug tracking-[0.14em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] sm:max-w-[21rem] sm:text-[13px] dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:text-[11px] ${
                answerCopiedFlash === 'en'
                  ? 'bg-[#2f7a44]/10 text-[#235d34] dark:bg-[#78be8a]/16 dark:text-[#a8e0b6]'
                  : 'text-[#8a7860] hover:bg-[#231d17]/[0.05] dark:text-[#a8a394] dark:hover:bg-white/[0.07]'
              }`}
            >
              {originalAnswer}
            </button>
          ) : null}
        </div>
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
      {record.resolved ? (
        <p
          key={`rec-res-${record.id}-${resolvePopTick}`}
          data-testid="record-resolved-timestamp"
          className={`mt-1.5 inline-flex items-center gap-1 text-[10.5px] tabular-nums tracking-[0.03em] text-[#2f6d40] dark:text-[#89cc98] ${
            justResolvedIds.has(record.id) ? 'resolve-ink-settle' : ''
          }`}
        >
          <Check className="h-3 w-3 shrink-0 stroke-[2.5]" aria-hidden="true" />
          <span
            data-tooltip={
              record.resolvedAt
                ? formatDateTooltipByCalendar(record.resolvedAt, calendarFormat)
                : undefined
            }
          >
            {record.resolvedAt
              ? `已解决 · ${formatDateByCalendar(record.resolvedAt, calendarFormat)}`
              : '已解决'}
          </span>
        </p>
      ) : null}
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
            <span
              data-tooltip={formatDateTooltipByCalendar(record.noteUpdatedAt, calendarFormat)}
              className="text-[10px] tracking-[0.06em] opacity-70"
            >
              {formatDateByCalendar(record.noteUpdatedAt, calendarFormat)} 记
            </span>
          ) : null}
        </button>
      ) : null}
      </div>
    );
  };

  return (
    <div
      ref={spreadRef}
      className="relative col-span-2 grid h-full w-full grid-cols-2 grid-rows-[minmax(0,1fr)]"
    >
      {/* LEFT PAGE: Scrollable list / Merged vertical Timeline view */}
      <section
        ref={leftPageRef}
        aria-label="记录左页"
        data-sort-order={sortOrder}
        data-status-filter={`${viewPrefs.favorite}:${viewPrefs.resolved}`}
        className="paper-page-left book-page-pad relative flex h-full min-h-0 flex-1 flex-col justify-between overflow-clip rounded-l-[12px] text-[#231d17] dark:text-[#ece6d9]"
      >
        <div
          ref={searchWrapRef}
          className="book-bar-top relative z-30 flex shrink-0 items-center justify-between gap-2 border-b border-[#231d17]/10 text-xs text-[#5c5043] dark:border-[#d7b982]/14 dark:text-[#98a2b4]"
        >
          {showSearchInput ? (
            /* Active search occupies the entire left-page top bar with inline removable status/date tags */
            <div className="relative flex min-w-0 flex-1 items-center">
              <label htmlFor={searchInputId} className="sr-only">
                {isTimelineMode ? '搜索时间线' : '搜索记录'}
              </label>
              <div
                onClick={() => {
                  setIsSearchOpen(true);
                  setSearchHistoryOpen(true);
                  searchInputRef.current?.focus();
                }}
                className="flex min-h-8 w-full min-w-0 cursor-text items-center gap-1 rounded-full border border-[#8d6833]/35 bg-[#fbf8f1] py-0.5 pr-1 pl-2.5 text-xs text-[#231d17] transition-colors focus-within:border-[#735222] focus-within:ring-2 focus-within:ring-[#735222]/30 dark:border-[#d7b982]/32 dark:bg-[#10151f] dark:text-[#f2ede2] dark:focus-within:border-[#d7b982] dark:focus-within:ring-[#d7b982]/25 [@media(max-height:540px)]:min-h-7"
              >
                <Search
                  className="h-3.5 w-3.5 shrink-0 text-[#807363] dark:text-[#7e889b]"
                  aria-hidden="true"
                />
                <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {viewPrefs.favorite !== 'any' ? (
                    <span
                      data-testid="history-search-tag-favorite"
                      className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[#9d3a36]/32 bg-[#9d3a36]/10 py-px pr-0.5 pl-1.5 text-[10.5px] leading-tight text-[#7c2926] dark:border-[#d2655d]/38 dark:bg-[#d2655d]/16 dark:text-[#f5b4ac]"
                    >
                      <Bookmark className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                      <span>{viewPrefs.favorite === 'only' ? '书签' : '未加书签'}</span>
                      <button
                        type="button"
                        aria-label="移除书签筛选标签"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.stopPropagation();
                          exitMultiSelect();
                          setViewPrefs((prev) => ({ ...prev, favorite: 'any' }));
                        }}
                        className="inline-flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded-full hover:bg-[#9d3a36]/18 dark:hover:bg-[#d2655d]/24"
                      >
                        <X className="h-2.5 w-2.5" aria-hidden="true" />
                      </button>
                    </span>
                  ) : null}
                  {viewPrefs.resolved !== 'any' ? (
                    <span
                      data-testid="history-search-tag-resolved"
                      className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[#3d7a4c]/34 bg-[#3d7a4c]/11 py-px pr-0.5 pl-1.5 text-[10.5px] leading-tight text-[#255731] dark:border-[#78be8a]/38 dark:bg-[#78be8a]/16 dark:text-[#9de0ad]"
                    >
                      <Check className="h-2.5 w-2.5 shrink-0 stroke-[2.5]" aria-hidden="true" />
                      <span>{viewPrefs.resolved === 'only' ? '已解决' : '未解决'}</span>
                      <button
                        type="button"
                        aria-label="移除解决状态筛选标签"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.stopPropagation();
                          exitMultiSelect();
                          setViewPrefs((prev) => ({ ...prev, resolved: 'any' }));
                        }}
                        className="inline-flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded-full hover:bg-[#3d7a4c]/18 dark:hover:bg-[#78be8a]/24"
                      >
                        <X className="h-2.5 w-2.5" aria-hidden="true" />
                      </button>
                    </span>
                  ) : null}
                  {hasDateFilter ? (
                    <span
                      data-testid="history-search-tag-date"
                      className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[#8d6833]/38 bg-[#c29b5f]/16 py-px pr-0.5 pl-1.5 text-[10.5px] leading-tight tabular-nums text-[#5f4318] dark:border-[#d7b982]/38 dark:bg-[#d7b982]/16 dark:text-[#f2e2c2]"
                    >
                      <Calendar className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                      <span>{dateRangeLabel}</span>
                      <button
                        type="button"
                        aria-label="移除时间段筛选标签"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.stopPropagation();
                          exitMultiSelect();
                          setDateRange(DEFAULT_HISTORY_DATE_RANGE);
                        }}
                        className="inline-flex h-3.5 w-3.5 cursor-pointer items-center justify-center rounded-full hover:bg-[#8d6833]/18 dark:hover:bg-[#d7b982]/24"
                      >
                        <X className="h-2.5 w-2.5" aria-hidden="true" />
                      </button>
                    </span>
                  ) : null}
                  <input
                    ref={searchInputRef}
                    id={searchInputId}
                    data-testid="history-search-input"
                    type="text"
                    inputMode="search"
                    value={query}
                    onChange={(e) => {
                      const next = e.target.value;
                      setQuery(next);
                      setIsSearchOpen(true);
                      setSearchHistoryOpen(true);
                    }}
                    onFocus={() => {
                      setIsSearchOpen(true);
                      setSearchHistoryOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Backspace' && query.length === 0 && activeFilterCount > 0) {
                        e.preventDefault();
                        handleRemoveLastSearchTag();
                        return;
                      }
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (query.trim()) {
                          commitSearchHistoryTerm(query);
                        }
                        setSearchHistoryOpen(false);
                        return;
                      }
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        handleCloseSearchAndClear();
                      }
                    }}
                    placeholder={
                      activeFilterCount > 0
                        ? '继续输入关键词…'
                        : isTimelineMode
                          ? '搜答案 / 批注 / 意象…'
                          : '搜问题 / 答案 / 原文 / 批注…'
                    }
                    className="h-6 min-w-[72px] flex-1 bg-transparent text-xs text-[#231d17] placeholder:text-[#7a6b59] focus:outline-none dark:text-[#f2ede2] dark:placeholder:text-[#8a95a8]"
                  />
                </div>
                <button
                  type="button"
                  data-testid="history-search-close"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCloseSearchAndClear();
                  }}
                  aria-label={query || activeFilterCount > 0 ? '清空并收起搜索' : '收起搜索'}
                  data-tooltip={query || activeFilterCount > 0 ? '清空并收起' : '收起搜索'}
                  className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#7a6d5d] transition-colors hover:bg-[#8d6833]/12 hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:text-[#8d98ac] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2] dark:focus-visible:ring-[#d7b982]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {/* Unified Search Dropdown: status tags + date range + recent searches */}
              {showSearchPanel ? (
                <div
                  role="dialog"
                  aria-label="搜索筛选"
                  data-testid="history-search-panel"
                  className="archival-popover-surface absolute top-full right-0 left-0 z-40 mt-1.5 flex flex-col gap-2.5 rounded-xl border px-3 py-2.5 text-[11px]"
                >
                  {/* Status filters */}
                  <div>
                    <p className="mb-1.5 text-[10px] tracking-widest text-[#7c7060] dark:text-[#98a2b4]">
                      状态筛选
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        data-testid="history-filter-favorite-only"
                        aria-pressed={viewPrefs.favorite === 'only'}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => toggleFavoriteFilter('only')}
                        className={statusChipClass(viewPrefs.favorite === 'only')}
                      >
                        书签
                      </button>
                      <button
                        type="button"
                        data-testid="history-filter-favorite-exclude"
                        aria-pressed={viewPrefs.favorite === 'exclude'}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => toggleFavoriteFilter('exclude')}
                        className={statusChipClass(viewPrefs.favorite === 'exclude')}
                      >
                        未加书签
                      </button>
                      <button
                        type="button"
                        data-testid="history-filter-resolved-only"
                        aria-pressed={viewPrefs.resolved === 'only'}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => toggleResolvedFilter('only')}
                        className={statusChipClass(viewPrefs.resolved === 'only')}
                      >
                        已解决
                      </button>
                      <button
                        type="button"
                        data-testid="history-filter-resolved-exclude"
                        aria-pressed={viewPrefs.resolved === 'exclude'}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => toggleResolvedFilter('exclude')}
                        className={statusChipClass(viewPrefs.resolved === 'exclude')}
                      >
                        未解决
                      </button>
                    </div>
                  </div>

                  {/* Date range filter */}
                  <div>
                    <p className="mb-1.5 text-[10px] tracking-widest text-[#7c7060] dark:text-[#98a2b4]">
                      时间段
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'today', label: '今天' },
                          { id: '7d', label: '近柒天' },
                          { id: '30d', label: '近叁拾天' },
                          { id: '1y', label: '近壹年' },
                        ] as const
                      ).map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`history-date-preset-${preset.id}`}
                          aria-pressed={dateRange.preset === preset.id}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => selectDatePreset(preset.id)}
                          className={statusChipClass(dateRange.preset === preset.id)}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <div className="mt-2 flex items-center gap-1.5 text-[10.5px]">
                      <GanzhiDatePicker
                        testId="history-date-from"
                        ariaLabel="起始日期"
                        placeholder="起始日期"
                        calendarFormat={calendarFormat}
                        align="left"
                        value={dateRange.preset === 'custom' ? dateRange.from ?? '' : ''}
                        onChange={(val) => updateCustomDateBound('from', val)}
                      />
                      <span className="shrink-0 text-[#7c7060] dark:text-[#98a2b4]">至</span>
                      <GanzhiDatePicker
                        testId="history-date-to"
                        ariaLabel="结束日期"
                        placeholder="结束日期"
                        calendarFormat={calendarFormat}
                        align="right"
                        value={dateRange.preset === 'custom' ? dateRange.to ?? '' : ''}
                        onChange={(val) => updateCustomDateBound('to', val)}
                      />
                    </div>
                  </div>

                  {/* Recent searches */}
                  {query.trim().length === 0 && searchHistory.length > 0 ? (
                    <div className="border-t border-[#231d17]/10 pt-2 dark:border-[#d7b982]/14">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[10px] tracking-widest text-[#7c7060] dark:text-[#98a2b4]">
                          <History className="h-3 w-3" aria-hidden="true" />
                          最近搜索
                        </span>
                        <button
                          type="button"
                          data-testid="history-search-recent-clear"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={handleClearSearchHistory}
                          className="cursor-pointer rounded-md px-1 py-0.5 text-[10px] text-[#785624] transition-colors hover:bg-[#8d6833]/12 dark:text-[#d7b982] dark:hover:bg-[#d7b982]/14"
                        >
                          清空
                        </button>
                      </div>
                      <div className="flex max-h-[84px] flex-wrap gap-1 overflow-y-auto">
                        {searchHistory.map((entry) => (
                          <span
                            key={entry.term}
                            data-tooltip={
                              entry.searchedAt > 0
                                ? `搜索于 ${formatDateByCalendar(entry.searchedAt, calendarFormat)}`
                                : undefined
                            }
                            className="inline-flex max-w-full items-center gap-0.5 rounded-full border border-[#8d6833]/24 bg-[#fbf7ee]/70 pr-0.5 dark:border-[#d7b982]/22 dark:bg-white/[0.05]"
                          >
                            <button
                              type="button"
                              data-testid="history-search-recent-item"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => applySearchHistoryTerm(entry.term)}
                              className="max-w-[140px] cursor-pointer truncate py-0.5 pl-2 text-[11px] text-[#4a4138] hover:text-[#231d17] dark:text-[#d6d0c4] dark:hover:text-[#f2ede2]"
                            >
                              {entry.term}
                            </button>
                            <button
                              type="button"
                              data-testid="history-search-recent-remove"
                              aria-label={`删除最近搜索 ${entry.term}`}
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handleRemoveSearchHistoryTerm(entry.term)}
                              className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-[#857463] transition-colors hover:bg-[#8d6833]/14 hover:text-[#231d17] dark:text-[#8d98ac] dark:hover:text-[#f2ede2]"
                            >
                              <X className="h-2.5 w-2.5" aria-hidden="true" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between gap-2 border-t border-[#231d17]/10 pt-1.5 dark:border-[#d7b982]/14">
                    <span
                      data-testid="history-filter-result-count"
                      className="tabular-nums text-[#5c5043] dark:text-[#98a2b4]"
                    >
                      筛出 {toChineseUppercaseNumber(visibleRecords.length)} 则
                    </span>
                    <button
                      type="button"
                      data-testid="history-filter-clear"
                      disabled={activeFilterCount === 0 && !query.trim()}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        handleClearStatusFilters();
                        setQuery('');
                      }}
                      className="cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[#785624] transition-colors hover:bg-[#8d6833]/12 disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#d7b982] dark:hover:bg-[#d7b982]/14"
                    >
                      重置筛选
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <>
              <div className="flex min-w-0 items-center gap-1">
                {isTimelineMode ? (
                  <button
                    type="button"
                    data-testid="timeline-back-btn"
                    onClick={() => {
                      exitMultiSelect();
                      setQuery('');
                      setDateRange(DEFAULT_HISTORY_DATE_RANGE);
                      setIsSearchOpen(false);
                      setTimelineAnchorId(null);
                    }}
                    aria-label="返回记录列表"
                    data-tooltip="返回列表"
                    className="-ml-1.5 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#735222] transition-colors hover:bg-[#8d6833]/14 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:text-[#d7b982] dark:hover:bg-[#d7b982]/18"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
                <span className="truncate tracking-widest">
                  {isTimelineMode ? '同问时间线' : '问卜记录'}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="shrink-0 tabular-nums text-[#735222] dark:text-[#d7b982]">
                  {headerStatsText}
                </span>
                {!isTimelineMode && !hasSecondaryTabs && records.length > 0 ? (
                  <button
                    type="button"
                    data-testid="history-sort-toggle"
                    data-sort-order={sortOrder}
                    aria-label={
                      sortOrder === 'newest'
                        ? '当前按最新在前，切换为最旧在前'
                        : '当前按最旧在前，切换为最新在前'
                    }
                    aria-pressed={sortOrder === 'oldest'}
                    data-tooltip={
                      sortOrder === 'newest' ? '最新在前 · 点击切换最旧' : '最旧在前 · 点击切换最新'
                    }
                    onClick={toggleSortOrder}
                    className={`inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982] ${
                      sortOrder === 'oldest'
                        ? 'bg-[#c29b5f]/22 text-[#6e4a18] dark:bg-[#d7b982]/22 dark:text-[#f2e2c2]'
                        : 'text-[#6a5e50] hover:bg-[#8d6833]/10 hover:text-[#231d17] dark:text-[#a8b3c6] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2]'
                    }`}
                  >
                    {sortOrder === 'newest' ? (
                      <ArrowDownWideNarrow className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <ArrowUpNarrowWide className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                ) : null}
                {records.length > 0 ? (
                  <button
                    type="button"
                    data-testid="history-search-toggle"
                    onClick={() => {
                      setConfirmClearOpen(false);
                      setConfirmDeleteOpen(false);
                      setConfirmMultiDeleteOpen(false);
                      setIsSearchOpen(true);
                      setSearchHistoryOpen(true);
                    }}
                    aria-label={isTimelineMode ? '搜索时间线' : '搜索记录'}
                    aria-expanded={false}
                    data-tooltip={isTimelineMode ? '搜索时间线' : '搜索与筛选'}
                    className="relative inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#6a5e50] transition-colors hover:bg-[#8d6833]/10 hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:text-[#a8b3c6] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2]"
                  >
                    <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </>
          )}
        </div>

        <div className="my-3 flex min-h-0 flex-1 flex-col [@media(max-height:540px)]:my-1.5">
          {isTimelineMode && timelineAnchorRecord ? (
            /* Clean editorial timeline heading: enlarged question title + optional resolved date */
            <div
              key={`tl-header-${timelineAnchorId}`}
              data-testid="same-question-timeline-header"
              className="timeline-enter-header mb-3 shrink-0 border-b border-[#8d6833]/20 pb-2.5 pl-1 dark:border-[#d7b982]/18 [@media(max-height:540px)]:mb-2 [@media(max-height:540px)]:pb-1.5"
            >
              <h3 className="font-oracle text-balance text-[17.5px] font-semibold leading-snug tracking-[0.02em] text-[#241c13] sm:text-[19px] dark:text-[#f4ecda] [@media(max-height:540px)]:text-[15px]">
                {timelineQuestion}
              </h3>
              {isTimelineResolved ? (
                <p
                  data-testid="timeline-resolved-timestamp"
                  className="mt-1.5 inline-flex items-center gap-1 text-[10.5px] tabular-nums tracking-[0.03em] text-[#2f6d40]/92 dark:text-[#89cc98]/92"
                >
                  <Check className="h-3 w-3 shrink-0 stroke-[2.5]" aria-hidden="true" />
                  <span
                    data-tooltip={
                      timelineResolvedAt
                        ? formatDateTooltipByCalendar(timelineResolvedAt, calendarFormat)
                        : undefined
                    }
                  >
                    {timelineResolvedAt
                      ? `已于 ${formatDateByCalendar(timelineResolvedAt, calendarFormat)} 解决`
                      : '已解决'}
                  </span>
                </p>
              ) : null}
            </div>
          ) : records.length > 0 && hasSecondaryTabs ? (
            <div className="mb-2.5 flex shrink-0 items-center justify-between gap-1.5 [@media(max-height:540px)]:mb-1.5">
              <div
                data-testid="history-tabs"
                className="inline-flex min-w-0 items-center gap-0.5 rounded-xl border border-[#8d6833]/24 bg-[#fbf7ee]/65 p-0.5 text-xs dark:border-[#d7b982]/22 dark:bg-white/[0.04]"
              >
                <button
                  type="button"
                  data-testid="history-tab-all"
                  aria-pressed={historyTab === 'all'}
                  onClick={() => applyStatusPreset('all')}
                  className={`cursor-pointer whitespace-nowrap rounded-lg border px-2 py-1 transition-all ${
                    historyTab === 'all'
                      ? 'archival-btn-active font-medium'
                      : 'border-transparent text-[#5c5043] hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:text-[#f2ede2]'
                  }`}
                >
                  全部
                </button>
                {showFavoritesTab ? (
                  <button
                    type="button"
                    data-testid="history-tab-favorites"
                    aria-pressed={historyTab === 'favorites'}
                    onClick={() => applyStatusPreset('favorites')}
                    className={`cursor-pointer whitespace-nowrap rounded-lg border px-2 py-1 transition-all ${
                      historyTab === 'favorites'
                        ? 'archival-btn-active font-medium'
                        : 'border-transparent text-[#5c5043] hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:text-[#f2ede2]'
                    }`}
                  >
                    书签
                  </button>
                ) : null}
                {showResolvedTab ? (
                  <button
                    type="button"
                    data-testid="history-tab-resolved"
                    aria-pressed={historyTab === 'resolved'}
                    onClick={() => applyStatusPreset('resolved')}
                    className={`cursor-pointer whitespace-nowrap rounded-lg border px-2 py-1 transition-all ${
                      historyTab === 'resolved'
                        ? 'archival-btn-active font-medium'
                        : 'border-transparent text-[#5c5043] hover:text-[#231d17] dark:text-[#9ea7b8] dark:hover:text-[#f2ede2]'
                    }`}
                  >
                    已解决
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                data-testid="history-sort-toggle"
                data-sort-order={sortOrder}
                aria-label={
                  sortOrder === 'newest'
                    ? '当前按最新在前，切换为最旧在前'
                    : '当前按最旧在前，切换为最新在前'
                }
                aria-pressed={sortOrder === 'oldest'}
                data-tooltip={
                  sortOrder === 'newest' ? '最新在前 · 点击切换最旧' : '最旧在前 · 点击切换最新'
                }
                onClick={toggleSortOrder}
                className={`inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982] ${
                  sortOrder === 'oldest'
                    ? 'bg-[#c29b5f]/22 text-[#6e4a18] dark:bg-[#d7b982]/22 dark:text-[#f2e2c2]'
                    : 'text-[#6a5e50] hover:bg-[#8d6833]/10 hover:text-[#231d17] dark:text-[#a8b3c6] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2]'
                }`}
              >
                {sortOrder === 'newest' ? (
                  <ArrowDownWideNarrow className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ArrowUpNarrowWide className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
              </button>
            </div>
          ) : null}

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
                    : isTimelineMode && deferredQuery.trim()
                      ? '没有找到匹配的回响。'
                      : favoritesOnly && viewPrefs.resolved === 'any' && !deferredQuery.trim()
                        ? '还没有加过书签。'
                        : resolvedOnly && viewPrefs.favorite === 'any' && !deferredQuery.trim()
                          ? '还没有已解决的问题。'
                          : activeFilterCount > 0 && !deferredQuery.trim()
                            ? '没有符合筛选条件的记录。'
                            : '没有找到匹配的记录。'}
                </p>
              </div>
            </div>
          ) : isTimelineMode ? (
            /* Virtualized vertical brass-rail timeline chronicle matching timeline share card */
            <>
              <div
                ref={listRef}
                onScroll={handleListScroll}
                className="paper-scroll relative min-h-0 flex-1 overflow-y-auto pl-5 pr-1"
              >
                <ul
                  key={`tl-list-${timelineThreadKey}`}
                  aria-label="同问时间线节点"
                  style={{
                    paddingTop: virtualLayout.paddingTop,
                    paddingBottom: virtualLayout.paddingBottom,
                  }}
                  className="relative"
                >
                {virtualLayout.endIndex >= virtualLayout.startIndex
                  ? visibleRecords
                      .slice(virtualLayout.startIndex, virtualLayout.endIndex + 1)
                      .map((rec, sliceIdx) => {
                        const idx = virtualLayout.startIndex + sliceIdx;
                        const virtualKey = getVirtualRowKey(idx);
                        const animateEntry = idx < 14 && listScrollTop < 24;
                        const isSelected = isMultiSelect
                          ? selectedIds.has(rec.id)
                          : activeRecord?.id === rec.id;
                        const ordinal = timelineOrdinalMap.get(rec.id) ?? idx + 1;
                        const isLatest = ordinal === timelineThreadRecords.length;
                        const isLast = idx === visibleRecords.length - 1;
                        return (
                          <li
                            key={rec.id}
                            ref={(el) => registerVirtualItemRef(virtualKey, el)}
                            data-virtual-key={virtualKey}
                            data-virtual-index={idx}
                            aria-setsize={visibleRecords.length}
                            aria-posinset={idx + 1}
                            style={
                              animateEntry
                                ? { animationDelay: `${Math.min(idx * 42, 260)}ms` }
                                : undefined
                            }
                            className={`${animateEntry ? 'timeline-enter-node ' : ''}relative pb-2.5 last:pb-1`}
                          >
                            {/* Vertical brass rail segment */}
                            {!isLast ? (
                              <span
                                aria-hidden="true"
                                style={
                                  animateEntry
                                    ? { animationDelay: `${Math.min(idx * 42 + 60, 300)}ms` }
                                    : undefined
                                }
                                className={`${animateEntry ? 'timeline-rail-grow ' : ''}pointer-events-none absolute top-4 -bottom-2 -left-[12px] w-px bg-[#b58c4c]/40 dark:bg-[#d7b982]/32`}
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
                                justResolvedIds.has(rec.id) ? 'resolve-row-wash' : ''
                              } ${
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
                                  <span
                                    data-tooltip={formatDateTooltipByCalendar(rec.createdAt, calendarFormat)}
                                    className="truncate tabular-nums"
                                  >
                                    第{toChineseUppercaseNumber(ordinal)}问 · {formatDateByCalendar(rec.createdAt, calendarFormat)}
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
                      })
                  : null}
                </ul>
              </div>
              {isLoadingMoreRecords ? (
                <p
                  data-testid="history-lazy-loading-status"
                  className="shrink-0 pt-1 text-center text-[10px] tracking-wider text-[#7c7060]/85 dark:text-[#98a2b4]/85"
                >
                  正在补全同问时间线…
                </p>
              ) : null}
            </>
          ) : (
            <>
              <div
                ref={listRef}
                onScroll={handleListScroll}
                className="paper-scroll min-h-0 flex-1 overflow-y-auto pr-1"
              >
                <ul
                  aria-label="历史记录列表"
                  style={{
                    paddingTop: virtualLayout.paddingTop,
                    paddingBottom: virtualLayout.paddingBottom,
                  }}
                  className="space-y-0.5"
                >
                {virtualLayout.endIndex >= virtualLayout.startIndex
                  ? displayRows
                      .slice(virtualLayout.startIndex, virtualLayout.endIndex + 1)
                      .map((row, sliceIdx) => {
                        const rowIndex = virtualLayout.startIndex + sliceIdx;
                        const virtualKey = getVirtualRowKey(rowIndex);
                        if (row.kind === 'resolved-group') {
                          const rec = row.latest;
                          const isExpanded = expandedResolvedKeys.has(row.threadKey);
                          const isSelected = isMultiSelect
                            ? selectedIds.has(rec.id)
                            : activeRecord?.id === rec.id;
                          const hasSelectedChild =
                            isMultiSelect && row.children.some((c) => selectedIds.has(c.id));
                          const useBookmarkAccent = favoritesOnly && rec.isFavorite;
                          const selectLatest = () => {
                            if (isMultiSelect) {
                              handleToggleSelectId(rec.id);
                              return;
                            }
                            setSelectedId(rec.id);
                            setEditingNoteId(null);
                            setConfirmDeleteOpen(false);
                            onFocusDetail?.();
                          };
                          return (
                            <li
                              key={`rg-${row.threadKey}`}
                              ref={(el) => registerVirtualItemRef(virtualKey, el)}
                              data-virtual-key={virtualKey}
                              data-virtual-index={rowIndex}
                              aria-setsize={displayRows.length}
                              aria-posinset={rowIndex + 1}
                              data-testid="resolved-accordion-group"
                            >
                              <div
                                className={`relative flex w-full items-center gap-2 rounded-xl border-b border-[#231d17]/8 px-3 py-2.5 transition-colors dark:border-[#d7b982]/10 [@media(max-height:540px)]:py-1.5 ${
                                  justResolvedIds.has(rec.id) ||
                                  row.children.some((c) => justResolvedIds.has(c.id))
                                    ? 'resolve-row-wash'
                                    : ''
                                } ${
                                  useBookmarkAccent
                                    ? 'border-l-2 border-l-[#9d3a36]/80 dark:border-l-[#d2655d]/80'
                                    : 'border-l-2 border-l-[#3d7a4c]/75 dark:border-l-[#78be8a]/70'
                                } ${
                                  isSelected
                                    ? 'bg-[#c29b5f]/18 text-[#231d17] dark:bg-[#d7b982]/16 dark:text-[#f2ede2]'
                                    : useBookmarkAccent
                                      ? 'bg-[#9d3a36]/[0.035] text-[#2b221a] hover:bg-[#9d3a36]/[0.07] dark:bg-[#d2655d]/[0.05] dark:text-[#e6ddd2] dark:hover:bg-[#d2655d]/[0.09]'
                                      : 'bg-[#3d7a4c]/[0.04] text-[#243028] hover:bg-[#3d7a4c]/[0.08] dark:bg-[#78be8a]/[0.055] dark:text-[#dce6de] dark:hover:bg-[#78be8a]/[0.1]'
                                }`}
                              >
                                <button
                                  type="button"
                                  aria-current={!isMultiSelect && isSelected ? 'true' : undefined}
                                  aria-pressed={isMultiSelect ? isSelected : undefined}
                                  onClick={selectLatest}
                                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:focus-visible:ring-[#d7b982]"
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
                                    <p className="truncate text-[11px] text-[#4c5b50] dark:text-[#98a8a0]">
                                      {rec.question}
                                    </p>
                                  </div>
                                </button>

                                <div className="flex shrink-0 flex-col items-end gap-0.5">
                                  <button
                                    type="button"
                                    onClick={selectLatest}
                                    className="flex cursor-pointer items-center gap-1.5 rounded-md text-[11px] tabular-nums text-[#735222] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:text-[#d7b982] dark:focus-visible:ring-[#d7b982]"
                                  >
                                    <span>{formatRecordPageLabel(rec)}</span>
                                    {rec.isFavorite ? (
                                      <Bookmark
                                        className="h-3 w-3 shrink-0 fill-[#9d3a36] text-[#9d3a36] dark:fill-[#d2655d] dark:text-[#d2655d]"
                                        aria-label="已加书签"
                                      />
                                    ) : null}
                                    <Check
                                      className="h-3.5 w-3.5 shrink-0 stroke-[2.4] text-[#346e42] dark:text-[#78be8a]"
                                      aria-label="已解决"
                                    />
                                  </button>

                                  <button
                                    type="button"
                                    data-testid="resolved-accordion-toggle"
                                    aria-expanded={isExpanded}
                                    aria-label={
                                      isExpanded
                                        ? `收起「${row.questionLabel}」的其余回响`
                                        : `展开「${row.questionLabel}」的其余 ${row.children.length} 次回响`
                                    }
                                    onClick={() => toggleResolvedGroup(row.threadKey)}
                                    className="relative inline-flex cursor-pointer items-center gap-0.5 rounded-md px-1 py-px text-[10px] tabular-nums text-[#346e42]/88 transition-colors hover:bg-[#3d7a4c]/12 hover:text-[#214f2c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3d7a4c] dark:text-[#78be8a]/88 dark:hover:bg-[#78be8a]/14 dark:hover:text-[#a2e2b2]"
                                  >
                                    {hasSelectedChild && !isExpanded ? (
                                      <span
                                        aria-hidden="true"
                                        className="mr-0.5 h-1.5 w-1.5 rounded-full bg-[#8d6833] dark:bg-[#d7b982]"
                                      />
                                    ) : null}
                                    <span>共{toChineseUppercaseNumber(row.children.length + 1)}次回响</span>
                                    <ChevronDown
                                      className={`h-3 w-3 transition-transform duration-200 ${
                                        isExpanded ? 'rotate-180' : ''
                                      }`}
                                      aria-hidden="true"
                                    />
                                  </button>
                                </div>
                              </div>

                              <div
                                className="resolved-accordion-panel"
                                data-expanded={isExpanded ? 'true' : 'false'}
                                aria-hidden={!isExpanded}
                              >
                                <div className="resolved-accordion-inner">
                                  <ul
                                    aria-label={`${row.questionLabel} 的过往回响`}
                                    className="my-0.5 ml-3 space-y-0.5 border-l border-[#3d7a4c]/28 pl-1.5 dark:border-[#78be8a]/28"
                                  >
                                    {row.children.map((child) => {
                                      const childSelected = isMultiSelect
                                        ? selectedIds.has(child.id)
                                        : activeRecord?.id === child.id;
                                      return (
                                        <li key={child.id}>
                                          <button
                                            type="button"
                                            tabIndex={isExpanded ? 0 : -1}
                                            aria-current={!isMultiSelect && childSelected ? 'true' : undefined}
                                            aria-pressed={isMultiSelect ? childSelected : undefined}
                                            onClick={() => {
                                              if (isMultiSelect) {
                                                handleToggleSelectId(child.id);
                                                return;
                                              }
                                              setSelectedId(child.id);
                                              setEditingNoteId(null);
                                              setConfirmDeleteOpen(false);
                                              onFocusDetail?.();
                                            }}
                                            className={`flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3d7a4c] dark:focus-visible:ring-[#78be8a] [@media(max-height:540px)]:py-1 ${
                                              childSelected
                                                ? 'bg-[#c29b5f]/16 text-[#231d17] dark:bg-[#d7b982]/14 dark:text-[#f2ede2]'
                                                : 'text-[#3c4940] hover:bg-[#3d7a4c]/[0.07] dark:text-[#b4c2ba] dark:hover:bg-[#78be8a]/[0.08]'
                                            }`}
                                          >
                                            {isMultiSelect ? (
                                              <span
                                                aria-hidden="true"
                                                className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                                                  childSelected
                                                    ? 'border-[#8d6833] bg-[#8d6833] text-[#fbf7ee] dark:border-[#d7b982] dark:bg-[#d7b982] dark:text-[#141a26]'
                                                    : 'border-[#8d6833]/40 bg-transparent dark:border-[#d7b982]/40'
                                                }`}
                                              >
                                                {childSelected ? <Check className="h-2.5 w-2.5 stroke-[2.75]" /> : null}
                                              </span>
                                            ) : null}
                                            <div className="min-w-0 flex-1">
                                              <p className="font-oracle truncate text-[13px] font-medium">
                                                {child.answer}
                                              </p>
                                              <p
                                                data-tooltip={formatDateTooltipByCalendar(child.createdAt, calendarFormat)}
                                                className="truncate text-[10px] tabular-nums text-[#67736a] dark:text-[#8ea096]"
                                              >
                                                {formatDateByCalendar(child.createdAt, calendarFormat)}
                                              </p>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-1.5 text-[10.5px] tabular-nums text-[#735222]/90 dark:text-[#d7b982]/90">
                                              <span>{formatRecordPageLabel(child)}</span>
                                              {child.isFavorite ? (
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
                                </div>
                              </div>
                            </li>
                          );
                        }

                        const rec = row.record;
                        const isSelected = isMultiSelect
                          ? selectedIds.has(rec.id)
                          : activeRecord?.id === rec.id;
                        const isResolved = Boolean(rec.resolved);
                        const useBookmarkAccent =
                          rec.isFavorite && (favoritesOnly || !isResolved);
                        return (
                          <li
                            key={rec.id}
                            ref={(el) => registerVirtualItemRef(virtualKey, el)}
                            data-virtual-key={virtualKey}
                            data-virtual-index={rowIndex}
                            aria-setsize={displayRows.length}
                            aria-posinset={rowIndex + 1}
                          >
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
                                justResolvedIds.has(rec.id) ? 'resolve-row-wash' : ''
                              } ${
                                useBookmarkAccent
                                  ? 'border-l-2 border-l-[#9d3a36]/80 dark:border-l-[#d2655d]/80'
                                  : isResolved
                                    ? 'border-l-2 border-l-[#3d7a4c]/75 dark:border-l-[#78be8a]/70'
                                    : ''
                              } ${
                                isSelected
                                  ? 'bg-[#c29b5f]/18 text-[#231d17] dark:bg-[#d7b982]/16 dark:text-[#f2ede2]'
                                  : useBookmarkAccent
                                    ? 'bg-[#9d3a36]/[0.035] text-[#2b221a] hover:bg-[#9d3a36]/[0.07] dark:bg-[#d2655d]/[0.05] dark:text-[#e6ddd2] dark:hover:bg-[#d2655d]/[0.09]'
                                    : isResolved
                                      ? 'bg-[#3d7a4c]/[0.04] text-[#243028] hover:bg-[#3d7a4c]/[0.08] dark:bg-[#78be8a]/[0.055] dark:text-[#dce6de] dark:hover:bg-[#78be8a]/[0.1]'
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
                                <p className={`truncate text-[11px] ${isResolved ? 'text-[#4c5b50] dark:text-[#98a8a0]' : 'text-[#5c5043] dark:text-[#98a2b4]'}`}>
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
                                {isResolved ? (
                                  <Check
                                    className="h-3.5 w-3.5 shrink-0 stroke-[2.4] text-[#346e42] dark:text-[#78be8a]"
                                    aria-label="已解决"
                                  />
                                ) : null}
                              </div>
                            </button>
                          </li>
                        );
                      })
                  : null}
                </ul>
              </div>
              {isLoadingMoreRecords || hasMoreRecords ? (
                <p
                  data-testid="history-lazy-loading-status"
                  className="shrink-0 pt-1 text-center text-[10px] tracking-wider text-[#7c7060]/85 dark:text-[#98a2b4]/85"
                >
                  {isLoadingMoreRecords
                    ? '正在续览旧卷…'
                    : `已呈 ${toChineseUppercaseNumber(records.length)} / ${toChineseUppercaseNumber(displayTotalRecordCount)} 则 · 下滑续览`}
                </p>
              ) : null}
            </>
          )}
        </div>

        {/* Left-bottom bar: [Share2] [Trash2] [ListChecks] [Search toggle / input] */}
        <div className="book-bar-bottom relative z-20 flex shrink-0 items-center justify-between gap-2 border-t border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#8993a6]">
          <div className="flex min-w-0 flex-1 items-center gap-1">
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
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#6a5e50] transition-colors hover:bg-[#8d6833]/10 hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:cursor-not-allowed disabled:opacity-35 dark:text-[#a8b3c6] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
                >
                  <Share2 className="h-[15.5px] w-[15.5px] shrink-0" aria-hidden="true" />
                </button>

                {onToggleBatchResolved || onToggleQuestionResolved ? (
                  <button
                    type="button"
                    data-testid="history-multiselect-resolve-btn"
                    disabled={resolvableSelectedRecords.length === 0}
                    onClick={handleMultiResolve}
                    aria-label={allSelectedAreResolved ? '取消所选已解决' : '标记所选已解决'}
                    data-tooltip={
                      selectedMultiRecords.length === 0
                        ? '请先选择记录'
                        : resolvableSelectedRecords.length === 0
                          ? '未附带具体问题，不可标记'
                          : allSelectedAreResolved
                            ? '取消已解决'
                            : `标记所选 ${resolvableSelectedRecords.length} 则为已解决`
                    }
                    className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3d7a4c] disabled:cursor-not-allowed disabled:opacity-35 dark:focus-visible:ring-[#78be8a] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7 ${
                      allSelectedAreResolved
                        ? 'bg-[#3d7a4c]/14 text-[#285a35] dark:bg-[#78be8a]/20 dark:text-[#9de0ad]'
                        : 'text-[#6a5e50] hover:bg-[#3d7a4c]/10 hover:text-[#285a35] dark:text-[#a8b3c6] dark:hover:bg-[#78be8a]/14 dark:hover:text-[#9de0ad]'
                    }`}
                  >
                    <Check
                      className={`h-[16px] w-[16px] shrink-0 ${allSelectedAreResolved ? 'stroke-[2.5]' : ''}`}
                      aria-hidden="true"
                    />
                  </button>
                ) : null}

                <div ref={multiDeletePopoverWrapRef} className="relative flex shrink-0 items-center">
                  <button
                    type="button"
                    data-testid="history-multiselect-delete-btn"
                    disabled={selectedMultiRecords.length === 0}
                    onClick={() => {
                      if (selectedMultiRecords.length === 0) return;
                      setConfirmMultiDeleteOpen((open) => !open);
                    }}
                    aria-label="删除所选记录"
                    aria-expanded={confirmMultiDeleteOpen}
                    data-tooltip={
                      confirmMultiDeleteOpen
                        ? undefined
                        : selectedMultiRecords.length === 0
                          ? '请先选择记录'
                          : '删除所选'
                    }
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#8a5d4f] transition-colors hover:bg-[#8b3827]/10 hover:text-[#6e3628] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:cursor-not-allowed disabled:opacity-35 dark:text-[#d9a093] dark:hover:bg-[#8b3827]/25 dark:hover:text-[#f2bab0] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
                  >
                    <Trash2 className="h-[15.5px] w-[15.5px]" aria-hidden="true" />
                  </button>

                  {confirmMultiDeleteOpen && selectedMultiRecords.length > 0 ? (
                    <div
                      role="dialog"
                      aria-label="确认删除所选记录"
                      data-testid="history-multiselect-delete-popover"
                      className="archival-popover-surface absolute bottom-full left-0 z-40 mb-2 flex w-max max-w-[230px] flex-col gap-2 rounded-xl border px-3 py-2.5 text-[11px]"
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
                  ) : null}
                </div>
              </>
            ) : (
              <>
                {/* Share button: opens KeepsakeDialog with full current list (both 紧凑 & 逐张 modes) */}
                {onOpenKeepsake && visibleRecords.length > 0 ? (
                  <button
                    type="button"
                    data-testid={isTimelineMode ? 'timeline-share-btn' : 'history-batch-export-btn'}
                    onClick={handleShareAllVisible}
                    aria-label={shareAllTooltip}
                    data-tooltip={shareAllTooltip}
                    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#6a5e50] transition-colors hover:bg-[#8d6833]/10 hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:text-[#a8b3c6] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
                  >
                    <Share2 className="h-[15.5px] w-[15.5px] shrink-0" aria-hidden="true" />
                  </button>
                ) : null}

                {clearActionConfig.available ? (
                  <div ref={clearPopoverWrapRef} className="relative flex shrink-0 items-center">
                    <button
                      type="button"
                      data-testid="history-clear-btn"
                      onClick={() => setConfirmClearOpen((open) => !open)}
                      aria-label={clearActionConfig.tooltip}
                      aria-expanded={confirmClearOpen}
                      data-tooltip={confirmClearOpen ? undefined : clearActionConfig.tooltip}
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#8a5d4f] transition-colors hover:bg-[#8b3827]/10 hover:text-[#6e3628] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:text-[#d9a093] dark:hover:bg-[#8b3827]/25 dark:hover:text-[#f2bab0] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7"
                    >
                      <Trash2 className="h-[15.5px] w-[15.5px]" aria-hidden="true" />
                    </button>

                    {confirmClearOpen ? (
                      <div
                        role="dialog"
                        aria-label="确认操作"
                        data-testid="history-clear-popover"
                        className="archival-popover-surface absolute bottom-full left-0 z-40 mb-2 flex w-max max-w-[230px] flex-col gap-2 rounded-xl border px-3 py-2.5 text-[11px]"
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
                className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7 ${
                  isMultiSelect
                    ? 'bg-[#c29b5f]/22 text-[#6e4a18] dark:bg-[#d7b982]/22 dark:text-[#f2e2c2]'
                    : 'text-[#6a5e50] hover:bg-[#8d6833]/10 hover:text-[#231d17] dark:text-[#a8b3c6] dark:hover:bg-[#d7b982]/14 dark:hover:text-[#f2ede2]'
                }`}
              >
                <ListChecks className="h-[16px] w-[16px] shrink-0" aria-hidden="true" />
              </button>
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
          <span
            data-tooltip={
              activeRecord
                ? formatDateTooltipByCalendar(activeRecord.createdAt, calendarFormat)
                : undefined
            }
            className="truncate text-[11px] tabular-nums tracking-[0.04em] [@media(max-height:540px)]:text-[10px]"
          >
            {activeRecord ? formatDateByCalendar(activeRecord.createdAt, calendarFormat) : '页签回看'}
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
                    ? `第 ${toChineseUppercaseNumber(timelineOrdinalMap.get(activeRecord.id) ?? activeIndex + 1)} 问 · 共 ${toChineseUppercaseNumber(sameQuestionTotalCount)} 次回响`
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
              {onToggleQuestionResolved ? (
                (() => {
                  const resolvable = canResolveRecord(activeRecord);
                  return (
                    <button
                      type="button"
                      data-testid="history-resolved-toggle"
                      disabled={!resolvable}
                      onClick={() => handleResolveRecord(activeRecord)}
                      aria-pressed={Boolean(activeRecord.resolved)}
                      aria-label={
                        !resolvable
                          ? '未附带具体问题，不可标记为已解决'
                          : activeRecord.resolved
                            ? '取消已解决'
                            : '标记已解决'
                      }
                      data-tooltip={
                        !resolvable
                          ? '未附带具体问题，不可标记'
                          : activeRecord.resolved
                            ? '取消已解决'
                            : '标记已解决'
                      }
                      className={`relative inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3d7a4c] disabled:cursor-not-allowed disabled:opacity-35 dark:focus-visible:ring-[#78be8a] [@media(max-height:540px)]:h-7 [@media(max-height:540px)]:w-7 ${
                        !resolvable
                          ? 'text-[#615547] dark:text-[#9ea7b8]'
                          : activeRecord.resolved
                            ? 'cursor-pointer bg-[#3d7a4c]/14 text-[#285a35] dark:bg-[#78be8a]/20 dark:text-[#9de0ad]'
                            : 'cursor-pointer text-[#615547] hover:bg-[#3d7a4c]/10 hover:text-[#285a35] dark:text-[#9ea7b8] dark:hover:bg-[#78be8a]/14 dark:hover:text-[#9de0ad]'
                      }`}
                    >
                      {activeRecord.resolved && justResolvedIds.has(activeRecord.id) ? (
                        <span
                          key={`his-ring-${resolvePopTick}`}
                          aria-hidden="true"
                          className="resolve-seal-ring"
                        />
                      ) : null}
                      <Check
                        key={`his-chk-${resolvePopTick}-${activeRecord.resolved ? '1' : '0'}`}
                        className={`h-[16px] w-[16px] [@media(max-height:540px)]:h-[14px] [@media(max-height:540px)]:w-[14px] ${
                          activeRecord.resolved
                            ? `stroke-[2.5] ${justResolvedIds.has(activeRecord.id) ? 'resolve-check-pop' : ''}`
                            : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })()
              ) : null}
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
