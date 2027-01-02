import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import { ArchivalTooltipHost } from './components/ArchivalTooltipHost';
import { BookErrorPage } from './components/BookErrorPage';
import { CandleLighting } from './components/CandleLighting';
import { CornerAudioButton } from './components/CornerAudioButton';
import { InteractiveBook } from './components/InteractiveBook';
import { KeepsakeDialog } from './components/KeepsakeDialog';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ResetAllConfirmDialog } from './components/ResetAllConfirmDialog';
import {
  ResetInterludeOverlay,
  type ResetInterludeStage,
  type ResetSequencePhase,
} from './components/ResetInterludeOverlay';
import { ORACLE_ANSWERS } from './data/answers';
import type {
  BookPhase,
  BookThemeId,
  ChapterId,
  DarkThemeId,
  KeepsakeShareMode,
  LightThemeId,
  ReadingRecord,
  ReducedMotionPreference,
  ScriptPreference,
  SpreadKind,
  ThemePreference,
} from './types/oracle';
import {
  computeFlipPlan,
  COVER_ANIM_MS,
  resolveVirtualPage,
  type FlipPlan,
} from './utils/bookPhysics';
import {
  ACTIVE_RECORD_ID_SESSION_KEY,
  CALENDAR_FORMAT_STORAGE_KEY,
  canResolveRecord,
  canShareQuestionInLink,
  computePatinaLevel,
  createReadingRecord,
  getQuestionThreadKey,
  isValidCalendarDateFormat,
  loadHistoryFromStorage,
  loadUsageCountFromStorage,
  MAX_HISTORY_RECORDS,
  parseSharedLinkParams,
  pickOracleAnswer,
  resolveSharedDeepLinkRecord,
  validateQuestion,
  type CalendarDateFormat,
} from './utils/oracle';
import {
  buildBackupFilename,
  filterRecordsForImportScope,
  MAX_BACKUP_FILE_BYTES,
  mergeReadingRecords,
  parseAndValidateBackup,
  serializeBackup,
  type BackupScope,
} from './utils/backup';
import {
  canvasToPngBytes,
  renderSingleKeepsakeCardToCanvas,
} from './utils/keepsakeCanvas';
import {
  detectStaticPerformanceReason,
  getPerformanceAutoNoticeMessage,
  readStaticDeviceSignals,
  startFrameRateProbe,
  subscribeBatteryLowPower,
  subscribePowerSaveSignal,
  type PerformanceAutoReason,
} from './utils/performance';
import {
  pickMatchingPlateIndex,
  preloadAllBookPlates,
  resolvePlateAsset,
} from './utils/plates';
import {
  checkForAppUpdate,
  getRunningAppVersion,
  saveStoredAppVersion,
  type AppUpdateStatus,
  type AppVersionInfo,
} from './utils/appVersion';
import type { CapturedPageSnapshot } from './utils/capturePageCanvas';
import {
  createZipArchive,
  sanitizeArchiveFilename,
  type ZipArchiveEntry,
} from './utils/zip';
import {
  playBookmarkSound,
  playLeatherCoverCloseSound,
  playLeatherCoverOpenSound,
  playPageFlipSound,
  playPaperBurnSound,
} from './utils/sound';
import {
  hydrateHistoryStore,
  loadAllHistoryRecords,
  loadMoreHistoryRecords,
  syncHistoryRecords,
  syncUsageCount,
} from './utils/historyStorage';
import {
  clearAllSiteLocalData,
  clearSiteOfflineCaches,
  loadCycleCount,
  loadCycleStartedAt,
  saveCycleCount,
  saveCycleStartedAt,
} from './utils/storageReset';
import { startPianoMusic, stopPianoMusic } from './utils/pianoMusic';
import {
  BOOK_THEME_MAP,
  DEFAULT_DARK_THEME_ID,
  DEFAULT_LIGHT_THEME_ID,
  isValidDarkThemeId,
  isValidLightThemeId,
  isValidReducedMotionPreference,
  isValidThemePreference,
  resolveEffectiveTheme,
  resolveReducedMotion,
  resolveThemePalettePick,
} from './utils/themes';
import { getAppBasePathname, resolveAppAssetUrl } from './utils/appBase';
import {
  buildScriptPathname,
  createDomScriptController,
  isValidScriptPreference,
  resolveEffectiveScript,
  SCRIPT_PREF_STORAGE_KEY,
  stripScriptFromPathname,
} from './utils/i18n';
import { classifyAppRoute, type RouteCheckResult } from './utils/routeMatch';

const VALID_ORACLE_PAGES = new Set(ORACLE_ANSWERS.map((item) => item.page));
const DESK_BACKDROP_SRC = resolveAppAssetUrl('./src/assets/images/desk_overhead_walnut_1798561316141.avif');
const SOUND_PREF_KEY = 'book_of_answers_sound_v1';
const MUSIC_PREF_KEY = 'book_of_answers_music_v1';
const THEME_PREF_KEY = 'book_of_answers_theme_v1';
const LIGHT_THEME_KEY = 'book_of_answers_light_theme_v1';
const DARK_THEME_KEY = 'book_of_answers_dark_theme_v1';
const REDUCED_MOTION_KEY = 'book_of_answers_reduced_motion_v1';
const PERF_NOTICE_DISMISSED_KEY = 'book_of_answers_perf_notice_dismissed_v1';

const KEEPSAKE_QR_PREF_KEY = 'book_of_answers_keepsake_qr_v1';
const KEEPSAKE_HIDE_QUESTION_PREF_KEY = 'book_of_answers_keepsake_hide_question_v1';
const KEEPSAKE_HIDE_TIME_PREF_KEY = 'book_of_answers_keepsake_hide_time_v1';
const KEEPSAKE_TIME_FORMAT_PREF_KEY = 'book_of_answers_keepsake_time_format_v1';
const KEEPSAKE_SHOW_NOTE_PREF_KEY = 'book_of_answers_keepsake_show_note_v1';
const KEEPSAKE_SHOW_STATUS_PREF_KEY = 'book_of_answers_keepsake_show_status_v1';

function loadImageOptional(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
    if (img.complete && img.naturalWidth > 0) {
      resolve(img);
    }
  });
}

export default function App() {
  const [phase, setPhase] = useState<BookPhase>('closed');
  const [spreadKind, setSpreadKind] = useState<SpreadKind>('answer');
  const [virtualPage, setVirtualPage] = useState<number>(174);
  const [fromPage, setFromPage] = useState<number>(1);
  const [toPage, setToPage] = useState<number>(174);
  const [flipPlan, setFlipPlan] = useState<FlipPlan>(() => computeFlipPlan(1, 174));
  const [flipTick, setFlipTick] = useState<number>(0);

  const [question, setQuestion] = useState('');
  const [questionError, setQuestionError] = useState<string | null>(null);
  const [selectedChapter, setSelectedChapter] = useState<ChapterId | null>(null);
  const [currentRecord, setCurrentRecord] = useState<ReadingRecord | null>(null);
  const [keepsakeState, setKeepsakeState] = useState<{
    record: ReadingRecord;
    mode: KeepsakeShareMode;
    customSeries?: ReadingRecord[];
  } | null>(null);
  const [srAnnouncement, setSrAnnouncement] = useState<string>('');

  const announce = useCallback((message: string) => {
    setSrAnnouncement('');
    window.requestAnimationFrame(() => {
      setSrAnnouncement(message);
    });
  }, []);

  const [history, setHistory] = useState<ReadingRecord[]>(() => {
    if (typeof window === 'undefined') return [];
    return loadHistoryFromStorage(window.localStorage);
  });

  const [usageCount, setUsageCount] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    const savedHistory = loadHistoryFromStorage(window.localStorage);
    return loadUsageCountFromStorage(window.localStorage, savedHistory.length);
  });
  const [totalHistoryCount, setTotalHistoryCount] = useState<number>(() => history.length);
  const [hasMoreHistory, setHasMoreHistory] = useState<boolean>(false);
  const [isLoadingMoreHistory, setIsLoadingMoreHistory] = useState<boolean>(false);
  const [hasAnyFavoriteArchive, setHasAnyFavoriteArchive] = useState<boolean>(() =>
    history.some((r) => r.isFavorite),
  );
  const [hasAnyResolvedArchive, setHasAnyResolvedArchive] = useState<boolean>(() =>
    history.some((r) => Boolean(r.resolved)),
  );
  const [isHistoryHydrated, setIsHistoryHydrated] = useState<boolean>(false);
  const patinaLevel = computePatinaLevel(usageCount);
  const [afterglow, setAfterglow] = useState<boolean>(false);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem(SOUND_PREF_KEY);
    return saved === null ? true : saved === 'true';
  });

  const [musicEnabled, setMusicEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = window.localStorage.getItem(MUSIC_PREF_KEY);
    return saved === null ? true : saved === 'true';
  });

  const [themePreference, setThemePreference] = useState<ThemePreference>(() => {
    if (typeof window === 'undefined') return 'auto';
    const saved = window.localStorage.getItem(THEME_PREF_KEY);
    return isValidThemePreference(saved) ? saved : 'auto';
  });

  const [lightThemeId, setLightThemeId] = useState<LightThemeId>(() => {
    if (typeof window === 'undefined') return DEFAULT_LIGHT_THEME_ID;
    const saved = window.localStorage.getItem(LIGHT_THEME_KEY);
    return isValidLightThemeId(saved) ? saved : DEFAULT_LIGHT_THEME_ID;
  });

  const [darkThemeId, setDarkThemeId] = useState<DarkThemeId>(() => {
    if (typeof window === 'undefined') return DEFAULT_DARK_THEME_ID;
    const saved = window.localStorage.getItem(DARK_THEME_KEY);
    return isValidDarkThemeId(saved) ? saved : DEFAULT_DARK_THEME_ID;
  });

  const [reducedMotionPreference, setReducedMotionPreference] =
    useState<ReducedMotionPreference>(() => {
      if (typeof window === 'undefined') return 'auto';
      const saved = window.localStorage.getItem(REDUCED_MOTION_KEY);
      return isValidReducedMotionPreference(saved) ? saved : 'auto';
    });

  const [calendarFormat, setCalendarFormat] = useState<CalendarDateFormat>(() => {
    if (typeof window === 'undefined') return 'ganzhi';
    const saved = window.localStorage.getItem(CALENDAR_FORMAT_STORAGE_KEY);
    return isValidCalendarDateFormat(saved) ? saved : 'ganzhi';
  });

  const [scriptPreference, setScriptPreference] = useState<ScriptPreference>(() => {
    if (typeof window === 'undefined') return 'auto';
    const saved = window.localStorage.getItem(SCRIPT_PREF_STORAGE_KEY);
    return isValidScriptPreference(saved) ? saved : 'auto';
  });

  const [routeCheck, setRouteCheck] = useState<RouteCheckResult>(() => {
    if (typeof window === 'undefined') return { kind: 'ok', script: null };
    const win = window as Window & {
      __BOOK_INITIAL_PATH__?: string;
      __BOOK_INITIAL_SEARCH__?: string;
    };
    const initialPath = win.__BOOK_INITIAL_PATH__ ?? window.location.pathname;
    const initialSearch = win.__BOOK_INITIAL_SEARCH__ ?? window.location.search;
    return classifyAppRoute(
      initialPath,
      initialSearch,
      getAppBasePathname(),
      VALID_ORACLE_PAGES,
    );
  });

  const domScriptControllerRef = useRef<ReturnType<typeof createDomScriptController> | null>(null);
  const effectiveScript = resolveEffectiveScript(
    scriptPreference,
    undefined,
    typeof window !== 'undefined' ? window.location.pathname : undefined,
  );

  const [systemIsDark, setSystemIsDark] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const [systemReducedMotion, setSystemReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [autoPerfReason, setAutoPerfReason] = useState<PerformanceAutoReason | null>(null);
  const [perfNoticeVisible, setPerfNoticeVisible] = useState<boolean>(false);

  const { isDarkMode, activeThemeId } = resolveEffectiveTheme({
    themePreference,
    lightThemeId,
    darkThemeId,
    systemIsDark,
  });
  const reducedMotion =
    reducedMotionPreference === 'auto'
      ? resolveReducedMotion('auto', systemReducedMotion) || autoPerfReason !== null
      : resolveReducedMotion(reducedMotionPreference, systemReducedMotion);

  const deskStageRef = useRef<HTMLDivElement>(null);
  const suppressPersistRef = useRef(false);
  const historyHydratedRef = useRef(false);
  const historyRef = useRef<ReadingRecord[]>(history);
  historyRef.current = history;
  const hasMoreHistoryRef = useRef<boolean>(hasMoreHistory);
  hasMoreHistoryRef.current = hasMoreHistory;
  const loadingMorePromiseRef = useRef<Promise<ReadingRecord[]> | null>(null);
  const loadingAllPromiseRef = useRef<Promise<ReadingRecord[]> | null>(null);
  const [deepLinkChecked, setDeepLinkChecked] = useState(false);
  const resetEpochRef = useRef(0);
  const resetRebirthTimerRef = useRef<number | null>(null);
  const resetInterludeTimerRef = useRef<number | null>(null);
  const resetStageTimerRef = useRef<number | null>(null);
  const captureBookSnapshotRef = useRef<
    | (() => (CapturedPageSnapshot & {
        bounds: { left: number; top: number; width: number; height: number };
      }) | null)
    | null
  >(null);
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const [resetAnimState, setResetAnimState] = useState<ResetSequencePhase>('idle');
  const [resetInterludeStage, setResetInterludeStage] = useState<ResetInterludeStage>('ending');
  const [resetBurnSnapshot, setResetBurnSnapshot] = useState<CapturedPageSnapshot | null>(null);
  const [resetBurnSeed, setResetBurnSeed] = useState<number>(1);
  const [cycleNumber, setCycleNumber] = useState<number>(() => loadCycleCount());
  const [endingCycleStartedAt, setEndingCycleStartedAt] = useState<number>(
    () => loadCycleStartedAt() ?? Date.now(),
  );
  const [nextCycleStartedAt, setNextCycleStartedAt] = useState<number>(() => Date.now());
  const [resetUpdateText, setResetUpdateText] = useState<string | null>(null);
  const [localVersion] = useState<AppVersionInfo>(() => getRunningAppVersion());
  const [remoteVersion, setRemoteVersion] = useState<AppVersionInfo | null>(null);
  const [updateStatus, setUpdateStatus] = useState<AppUpdateStatus>('idle');
  const [copiedToast, setCopiedToast] = useState<{ message: string; tick: number } | null>(null);
  const copiedToastTimerRef = useRef<number | null>(null);
  const [deskBackdropSrc, setDeskBackdropSrc] = useState<string>(DESK_BACKDROP_SRC);
  const [isDeskBackdropBaked, setIsDeskBackdropBaked] = useState<boolean>(false);
  const deskImgRef = useRef<HTMLImageElement>(null);
  const phaseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled) return;
      try {
        const w = 144;
        const h = 96;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        if (!iw || !ih) return;
        ctx.drawImage(img, iw * 0.03, ih * 0.03, iw * 0.94, ih * 0.94, 0, 0, w, h);
        const baked = canvas.toDataURL('image/jpeg', 0.84);
        canvas.width = 0;
        canvas.height = 0;
        if (!cancelled && baked.startsWith('data:image/')) {
          setDeskBackdropSrc(baked);
          setIsDeskBackdropBaked(true);
        }
      } catch {
        // Keep original DESK_BACKDROP_SRC fallback
      }
    };
    img.src = DESK_BACKDROP_SRC;
    return () => {
      cancelled = true;
    };
  }, []);

  const clearPhaseTimer = useCallback(() => {
    if (phaseTimerRef.current !== null) {
      window.clearTimeout(phaseTimerRef.current);
      phaseTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearPhaseTimer();
      if (resetRebirthTimerRef.current !== null) {
        window.clearTimeout(resetRebirthTimerRef.current);
      }
      if (resetInterludeTimerRef.current !== null) {
        window.clearTimeout(resetInterludeTimerRef.current);
      }
      if (copiedToastTimerRef.current !== null) {
        window.clearTimeout(copiedToastTimerRef.current);
      }
    };
  }, [clearPhaseTimer]);

  // Preload all 17 copperplates immediately after mount so page flips never stall waiting for images
  useEffect(() => {
    const prioritySrc = currentRecord
      ? resolvePlateAsset(currentRecord.plateIndex, currentRecord.id, currentRecord).src
      : undefined;
    preloadAllBookPlates(prioritySrc);
    // Run once on initial boot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Save running version and ensure the current cycle has a persisted start timestamp on entry
  useEffect(() => {
    if (typeof window === 'undefined') return;
    saveStoredAppVersion(window.localStorage, localVersion);
    if (loadCycleStartedAt(window.localStorage) === null) {
      saveCycleStartedAt(Date.now(), window.localStorage);
    }

    // If reloaded right after a reset-triggered version update, play the rebirth entrance once
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('rebirth')) {
        url.searchParams.delete('rebirth');
        window.history.replaceState(null, '', url.toString());
        setResetAnimState('rebirth');
        resetRebirthTimerRef.current = window.setTimeout(() => {
          resetRebirthTimerRef.current = null;
          setResetAnimState('idle');
        }, 1200);
      }
    } catch {
      // Ignore URL errors
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setUpdateStatus('checking');
      void checkForAppUpdate({ local: localVersion }).then((res) => {
        if (cancelled) return;
        if (res.remote) setRemoteVersion(res.remote);
        setUpdateStatus(res.status);
        saveStoredAppVersion(window.localStorage, localVersion, res.checkedAt);
        if (res.status === 'update-available' && res.remote) {
          announce(`发现新版本 v${res.remote.version}`);
        }
      });
    }, 800);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [announce, localVersion]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemIsDark(mq.matches);
    const handler = (event: MediaQueryListEvent) => setSystemIsDark(event.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setSystemReducedMotion(mq.matches);
    const handler = (event: MediaQueryListEvent) => setSystemReducedMotion(event.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Auto-detect reduced-motion preference, power/data-save signals, low battery (<=20% unplugged),
  // low hardware specs, or sluggish runtime FPS when the user has not saved a manual preference.
  useEffect(() => {
    if (reducedMotionPreference !== 'auto') {
      setAutoPerfReason(null);
      setPerfNoticeVisible(false);
      return;
    }

    const showAutoNotice = (reason: PerformanceAutoReason) => {
      setAutoPerfReason(reason);
      let dismissed = false;
      try {
        dismissed = window.sessionStorage.getItem(PERF_NOTICE_DISMISSED_KEY) === 'true';
      } catch {
        // Ignore storage failures
      }
      if (!dismissed) {
        setPerfNoticeVisible(true);
      }
      announce(getPerformanceAutoNoticeMessage(reason));
    };

    const staticReason = detectStaticPerformanceReason(readStaticDeviceSignals());
    let batteryReason: PerformanceAutoReason | null = null;
    let powerSaveActive = staticReason === 'power-save';
    let fpsLowDetected = false;

    const syncDynamicReason = () => {
      const nextStatic = detectStaticPerformanceReason(readStaticDeviceSignals());
      const nextReason =
        (nextStatic && nextStatic !== 'power-save' ? nextStatic : null) ??
        batteryReason ??
        (powerSaveActive ? 'power-save' : null) ??
        (fpsLowDetected ? 'low-fps' : null);

      if (nextReason) {
        showAutoNotice(nextReason);
      } else {
        setAutoPerfReason(null);
        setPerfNoticeVisible(false);
      }
    };

    if (staticReason) {
      showAutoNotice(staticReason);
      if (staticReason !== 'power-save') {
        return;
      }
    }

    const cleanupPowerSave = subscribePowerSaveSignal({
      onChange: (enabled) => {
        if (enabled === powerSaveActive) return;
        powerSaveActive = enabled;
        syncDynamicReason();
      },
    });

    const cleanupBattery = subscribeBatteryLowPower({
      onChange: (reason) => {
        if (reason === batteryReason) return;
        batteryReason = reason;
        syncDynamicReason();
      },
    });

    const cleanupFps = staticReason
      ? () => {}
      : startFrameRateProbe({
          onSlowDetected: () => {
            fpsLowDetected = true;
            syncDynamicReason();
          },
        });

    return () => {
      cleanupPowerSave();
      cleanupBattery();
      cleanupFps();
    };
  }, [announce, reducedMotionPreference]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDarkMode);
    root.dataset.theme = activeThemeId;
    root.style.colorScheme = isDarkMode ? 'dark' : 'light';
  }, [isDarkMode, activeThemeId]);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = reducedMotion ? 'reduce' : 'no-preference';
  }, [reducedMotion]);

  useEffect(() => {
    if (suppressPersistRef.current) return;
    try {
      window.localStorage.setItem(THEME_PREF_KEY, themePreference);
    } catch {
      // Ignore storage failures
    }
  }, [themePreference]);

  useEffect(() => {
    if (suppressPersistRef.current) return;
    try {
      window.localStorage.setItem(LIGHT_THEME_KEY, lightThemeId);
    } catch {
      // Ignore storage failures
    }
  }, [lightThemeId]);

  useEffect(() => {
    if (suppressPersistRef.current) return;
    try {
      window.localStorage.setItem(DARK_THEME_KEY, darkThemeId);
    } catch {
      // Ignore storage failures
    }
  }, [darkThemeId]);

  useEffect(() => {
    if (suppressPersistRef.current) return;
    try {
      window.localStorage.setItem(REDUCED_MOTION_KEY, reducedMotionPreference);
    } catch {
      // Ignore storage failures
    }
  }, [reducedMotionPreference]);

  useEffect(() => {
    if (suppressPersistRef.current) return;
    try {
      window.localStorage.setItem(CALENDAR_FORMAT_STORAGE_KEY, calendarFormat);
    } catch {
      // Ignore storage failures
    }
  }, [calendarFormat]);

  useEffect(() => {
    if (suppressPersistRef.current) return;
    try {
      window.localStorage.setItem(SCRIPT_PREF_STORAGE_KEY, scriptPreference);
    } catch {
      // Ignore storage failures
    }
  }, [scriptPreference]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const controller = createDomScriptController();
    domScriptControllerRef.current = controller;
    controller.apply(effectiveScript);
    return () => {
      controller.dispose();
      domScriptControllerRef.current = null;
    };
    // Initial mount creates controller; updates handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      setRouteCheck(
        classifyAppRoute(
          window.location.pathname,
          window.location.search,
          getAppBasePathname(),
          VALID_ORACLE_PAGES,
        ),
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    domScriptControllerRef.current?.apply(effectiveScript);
    try {
      if (window.history?.replaceState) {
        if (routeCheck.kind === 'not-found') {
          const win = window as Window & {
            __BOOK_INITIAL_PATH__?: string;
            __BOOK_INITIAL_SEARCH__?: string;
          };
          if (win.__BOOK_INITIAL_PATH__ && win.__BOOK_INITIAL_PATH__ !== window.location.pathname) {
            const restored = `${win.__BOOK_INITIAL_PATH__}${win.__BOOK_INITIAL_SEARCH__ ?? window.location.search}${window.location.hash}`;
            window.history.replaceState(window.history.state, '', restored);
          }
          return;
        }
        const nextPathname = buildScriptPathname(window.location.pathname, effectiveScript);
        if (window.location.pathname !== nextPathname) {
          const nextUrl = `${nextPathname}${window.location.search}${window.location.hash}`;
          window.history.replaceState(window.history.state, '', nextUrl);
        }
      }
    } catch {
      // Ignore history API errors in restricted contexts
    }
  }, [effectiveScript, routeCheck.kind]);

  const handleSelectThemePalette = useCallback(
    (pickedThemeId: BookThemeId) => {
      const next = resolveThemePalettePick({
        pickedThemeId,
        themePreference,
        lightThemeId,
        darkThemeId,
        systemIsDark,
      });
      setThemePreference(next.themePreference);
      setLightThemeId(next.lightThemeId);
      setDarkThemeId(next.darkThemeId);
      announce(`已切换至${BOOK_THEME_MAP[pickedThemeId].label}主题`);
    },
    [announce, darkThemeId, lightThemeId, systemIsDark, themePreference],
  );

  const dismissPerfNotice = useCallback(() => {
    setPerfNoticeVisible(false);
    try {
      window.sessionStorage.setItem(PERF_NOTICE_DISMISSED_KEY, 'true');
    } catch {
      // Ignore storage failures
    }
  }, []);

  const handleToggleReducedMotion = useCallback(() => {
    const nextPref: ReducedMotionPreference = reducedMotion ? 'no-preference' : 'reduce';
    setReducedMotionPreference(nextPref);
    dismissPerfNotice();
    announce(nextPref === 'reduce' ? '已开启精简动效' : '已关闭精简动效');
  }, [announce, dismissPerfNotice, reducedMotion]);

  const handleChangeReducedMotionPreference = useCallback(
    (pref: ReducedMotionPreference) => {
      setReducedMotionPreference(pref);
      dismissPerfNotice();
      announce(
        pref === 'auto'
          ? '精简动效已设为自动'
          : pref === 'reduce'
            ? '已开启精简动效'
            : '已关闭精简动效',
      );
    },
    [announce, dismissPerfNotice],
  );

  const handleChangeCalendarFormat = useCallback(
    (format: CalendarDateFormat) => {
      setCalendarFormat(format);
      announce(format === 'gregorian' ? '默认纪年法已切换为公元纪年' : '默认纪年法已切换为干支纪年');
    },
    [announce],
  );

  const handleChangeScriptPreference = useCallback(
    (pref: ScriptPreference) => {
      if (pref === 'auto' && typeof window !== 'undefined') {
        try {
          if (window.history?.replaceState) {
            const nextPath = stripScriptFromPathname(window.location.pathname);
            if (nextPath !== window.location.pathname) {
              window.history.replaceState(
                window.history.state,
                '',
                `${nextPath}${window.location.search}${window.location.hash}`,
              );
            }
          }
        } catch {
          // Ignore URL update errors
        }
      }
      setScriptPreference(pref);
      announce(
        pref === 'auto'
          ? '显示语言已设为自动'
          : pref === 'zh-hant'
            ? '已切换为繁體中文'
            : '已切换为简体中文',
      );
    },
    [announce],
  );

  const handleDisablePerfModeFromNotice = useCallback(() => {
    setReducedMotionPreference('no-preference');
    dismissPerfNotice();
    announce('已关闭精简动效');
  }, [announce, dismissPerfNotice]);

  // Hydrate initial page of reading history & usageCount from IndexedDB (migrating legacy localStorage losslessly)
  useEffect(() => {
    if (typeof window === 'undefined') {
      historyHydratedRef.current = true;
      setIsHistoryHydrated(true);
      return;
    }
    const startEpoch = resetEpochRef.current;
    let cancelled = false;
    void hydrateHistoryStore()
      .then((snapshot) => {
        if (cancelled || startEpoch !== resetEpochRef.current) return;
        historyHydratedRef.current = true;
        historyRef.current = snapshot.records;
        hasMoreHistoryRef.current = snapshot.hasMore;
        setHistory(snapshot.records);
        setUsageCount(snapshot.usageCount);
        setTotalHistoryCount(snapshot.totalCount);
        setHasMoreHistory(snapshot.hasMore);
        setHasAnyFavoriteArchive(snapshot.hasAnyFavorite);
        setHasAnyResolvedArchive(snapshot.hasAnyResolved);
        setIsHistoryHydrated(true);
      })
      .catch(() => {
        if (cancelled || startEpoch !== resetEpochRef.current) return;
        historyHydratedRef.current = true;
        setIsHistoryHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleLoadMoreHistory = useCallback(async (): Promise<ReadingRecord[]> => {
    if (!historyHydratedRef.current || suppressPersistRef.current) {
      return historyRef.current;
    }
    if (!hasMoreHistoryRef.current) {
      return historyRef.current;
    }
    if (loadingMorePromiseRef.current) {
      return loadingMorePromiseRef.current;
    }
    const startEpoch = resetEpochRef.current;
    setIsLoadingMoreHistory(true);
    const task = loadMoreHistoryRecords(historyRef.current)
      .then((chunk) => {
        if (startEpoch !== resetEpochRef.current) return historyRef.current;
        historyRef.current = chunk.records;
        hasMoreHistoryRef.current = chunk.hasMore;
        setHistory(chunk.records);
        setTotalHistoryCount(chunk.totalCount);
        setHasMoreHistory(chunk.hasMore);
        setHasAnyFavoriteArchive((prev) => prev || chunk.hasAnyFavorite);
        setHasAnyResolvedArchive((prev) => prev || chunk.hasAnyResolved);
        return chunk.records;
      })
      .finally(() => {
        loadingMorePromiseRef.current = null;
        if (startEpoch === resetEpochRef.current) {
          setIsLoadingMoreHistory(false);
        }
      });
    loadingMorePromiseRef.current = task;
    return task;
  }, []);

  const ensureAllHistoryLoaded = useCallback(async (): Promise<ReadingRecord[]> => {
    if (!historyHydratedRef.current || suppressPersistRef.current) {
      return historyRef.current;
    }
    if (!hasMoreHistoryRef.current) {
      return historyRef.current;
    }
    if (loadingAllPromiseRef.current) {
      return loadingAllPromiseRef.current;
    }
    const startEpoch = resetEpochRef.current;
    setIsLoadingMoreHistory(true);
    const task = loadAllHistoryRecords(historyRef.current)
      .then((chunk) => {
        if (startEpoch !== resetEpochRef.current) return historyRef.current;
        historyRef.current = chunk.records;
        hasMoreHistoryRef.current = false;
        setHistory(chunk.records);
        setTotalHistoryCount(chunk.records.length);
        setHasMoreHistory(false);
        setHasAnyFavoriteArchive(chunk.hasAnyFavorite);
        setHasAnyResolvedArchive(chunk.hasAnyResolved);
        return chunk.records;
      })
      .finally(() => {
        loadingAllPromiseRef.current = null;
        if (startEpoch === resetEpochRef.current) {
          setIsLoadingMoreHistory(false);
        }
      });
    loadingAllPromiseRef.current = task;
    return task;
  }, []);

  useEffect(() => {
    if (!historyHydratedRef.current || suppressPersistRef.current) return;
    historyRef.current = history;
    void syncHistoryRecords(history);
    if (!hasMoreHistory) {
      setTotalHistoryCount(history.length);
      setHasAnyFavoriteArchive(history.some((r) => r.isFavorite));
      setHasAnyResolvedArchive(history.some((r) => Boolean(r.resolved)));
    }
  }, [hasMoreHistory, history]);

  useEffect(() => {
    if (!historyHydratedRef.current || suppressPersistRef.current) return;
    void syncUsageCount(usageCount);
  }, [usageCount]);

  // Hydrate deep-linked ?page=<num>&q=<utf8-question> once history finishes hydrating
  useEffect(() => {
    if (typeof window === 'undefined' || !isHistoryHydrated || deepLinkChecked) {
      return;
    }

    const { page: parsedPage, question: parsedQuestion } = parseSharedLinkParams(
      window.location.search,
    );
    if (!parsedPage) {
      setDeepLinkChecked(true);
      return;
    }
    const matchedAnswer = ORACLE_ANSWERS.find((item) => item.page === parsedPage);
    if (!matchedAnswer) {
      setDeepLinkChecked(true);
      return;
    }

    let cancelled = false;
    const runResolve = async () => {
      let sessionActiveRecordId: string | null = null;
      try {
        sessionActiveRecordId = window.sessionStorage.getItem(ACTIVE_RECORD_ID_SESSION_KEY);
      } catch {
        sessionActiveRecordId = null;
      }

      let candidateHistory = historyRef.current;
      let resolved = resolveSharedDeepLinkRecord({
        page: parsedPage,
        question: parsedQuestion,
        history: candidateHistory,
        sessionActiveRecordId,
        matchedAnswer,
        nowMs: Date.now(),
        plateIndex: pickMatchingPlateIndex(matchedAnswer),
      });

      // If more older records exist in IndexedDB and we didn't find a match yet, check full archive before creating a new entry
      if (resolved.isNew && hasMoreHistoryRef.current) {
        candidateHistory = await ensureAllHistoryLoaded();
        if (cancelled) return;
        resolved = resolveSharedDeepLinkRecord({
          page: parsedPage,
          question: parsedQuestion,
          history: candidateHistory,
          sessionActiveRecordId,
          matchedAnswer,
          nowMs: Date.now(),
          plateIndex: pickMatchingPlateIndex(matchedAnswer),
        });
      }

      if (cancelled) return;
      if (resolved.isNew) {
        setHistory((prev) => {
          if (prev.some((item) => item.id === resolved.record.id)) return prev;
          return [resolved.record, ...prev].slice(0, MAX_HISTORY_RECORDS);
        });
        setTotalHistoryCount((prev) => prev + 1);
        setUsageCount((prev) => prev + 1);
      }

      setCurrentRecord(resolved.record);
      setSpreadKind('answer');
      setVirtualPage(matchedAnswer.page);
      setFromPage(matchedAnswer.page);
      setToPage(matchedAnswer.page);
      setPhase('open');
      setDeepLinkChecked(true);
    };

    void runResolve();
    return () => {
      cancelled = true;
    };
  }, [deepLinkChecked, ensureAllHistoryLoaded, isHistoryHydrated]);

  // Keep ?page=<num> (and valid shared &q=) + same-tab active record ID in sync once deep-link check completes
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !isHistoryHydrated ||
      !deepLinkChecked ||
      routeCheck.kind !== 'ok'
    ) {
      return;
    }
    try {
      if (phase === 'open' && currentRecord) {
        window.sessionStorage.setItem(ACTIVE_RECORD_ID_SESSION_KEY, currentRecord.id);
      } else if (phase === 'closed') {
        window.sessionStorage.removeItem(ACTIVE_RECORD_ID_SESSION_KEY);
      }
    } catch {
      // Ignore sessionStorage failures
    }

    if (!window.history?.replaceState) return;
    const url = new URL(window.location.href);
    if (phase === 'open' && spreadKind === 'answer' && currentRecord) {
      let changed = false;
      if (url.searchParams.get('page') !== String(currentRecord.page)) {
        url.searchParams.set('page', String(currentRecord.page));
        changed = true;
      }
      if (url.searchParams.has('q')) {
        const parsedCurrent = parseSharedLinkParams(url.search).question;
        const keepCurrentQ =
          canShareQuestionInLink(currentRecord) &&
          parsedCurrent === currentRecord.question.trim();
        if (!keepCurrentQ) {
          url.searchParams.delete('q');
          changed = true;
        }
      }
      if (changed) {
        window.history.replaceState(null, '', url.toString());
      }
    } else if (phase === 'closed' && (url.searchParams.has('page') || url.searchParams.has('q'))) {
      url.searchParams.delete('page');
      url.searchParams.delete('q');
      window.history.replaceState(null, '', url.toString());
    }
  }, [phase, spreadKind, currentRecord, isHistoryHydrated, deepLinkChecked]);

  useEffect(() => {
    if (suppressPersistRef.current) return;
    try {
      window.localStorage.setItem(SOUND_PREF_KEY, String(soundEnabled));
    } catch {
      // Ignore storage failures
    }
  }, [soundEnabled]);

  useEffect(() => {
    if (suppressPersistRef.current) return;
    try {
      window.localStorage.setItem(MUSIC_PREF_KEY, String(musicEnabled));
    } catch {
      // Ignore storage failures
    }
  }, [musicEnabled]);

  // Hardcoded looping piano music: start immediately if allowed, otherwise unlock seamlessly on first gesture
  useEffect(() => {
    if (!musicEnabled) {
      stopPianoMusic();
      return;
    }
    const unlocked = startPianoMusic();
    if (unlocked) {
      return () => {
        stopPianoMusic();
      };
    }
    const handleUnlock = () => {
      startPianoMusic();
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
      stopPianoMusic();
    };
  }, [musicEnabled]);

  const triggerPageTurn = useCallback(
    (params: {
      nextSpread: SpreadKind;
      targetPage: number;
      isFromCover: boolean;
      onSettled?: () => void;
    }) => {
      clearPhaseTimer();
      const startPage = params.isFromCover ? 1 : virtualPage;
      const plan = computeFlipPlan(startPage, params.targetPage, params.isFromCover);

      setFromPage(startPage);
      setToPage(params.targetPage);
      setFlipPlan(plan);
      setSpreadKind(params.nextSpread);
      setVirtualPage(params.targetPage);
      setFlipTick((prev) => prev + 1);
      setPhase(params.isFromCover ? 'opening' : 'turning');

      if (soundEnabled) {
        if (params.isFromCover) {
          playLeatherCoverOpenSound();
        } else {
          playPageFlipSound(Math.min(4, Math.max(2, plan.leafCount - 1)));
        }
      }

      if (reducedMotion) {
        setPhase('open');
        params.onSettled?.();
      } else {
        phaseTimerRef.current = window.setTimeout(() => {
          phaseTimerRef.current = null;
          setPhase('open');
          params.onSettled?.();
        }, plan.durationMs);
      }
    },
    [clearPhaseTimer, reducedMotion, soundEnabled, virtualPage],
  );

  const executeBookFlip = useCallback(
    (
      rawQuestion: string,
      isSilentQuestion: boolean,
      chapterOverride?: ChapterId | null,
      excludeIds: string[] = [],
    ) => {
      setQuestionError(null);

      const effectiveChapter =
        chapterOverride !== undefined ? chapterOverride : selectedChapter;

      const chosen = pickOracleAnswer(ORACLE_ANSWERS, {
        chapterId: effectiveChapter,
        excludeIds,
        questionText: isSilentQuestion ? '' : rawQuestion,
      });

      const nextRecord = createReadingRecord(
        chosen,
        rawQuestion,
        isSilentQuestion,
        Date.now(),
        pickMatchingPlateIndex(chosen),
      );

      setCurrentRecord(nextRecord);
      setAfterglow(false);
      setUsageCount((prev) => prev + 1);
      triggerPageTurn({
        nextSpread: 'answer',
        targetPage: chosen.page,
        isFromCover: phase === 'closed' || phase === 'closing',
        onSettled: () => {
          setHistory((prev) => [nextRecord, ...prev].slice(0, MAX_HISTORY_RECORDS));
          setTotalHistoryCount((prev) => prev + 1);
          announce(`已翻至第 ${chosen.page} 页，答案：${chosen.answer}`);
        },
      });
    },
    [announce, phase, selectedChapter, triggerPageTurn],
  );

  const handleSubmitFlip = (e?: FormEvent) => {
    e?.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) {
      setSelectedChapter(null);
      executeBookFlip('', true, null);
      return;
    }
    const validation = validateQuestion(trimmed);
    if (!validation.valid) {
      setQuestionError(validation.error);
      return;
    }
    setSelectedChapter(null);
    executeBookFlip(validation.trimmed, false, null);
  };

  const handleRandomFlip = () => {
    setSelectedChapter(null);
    executeBookFlip('', true, null);
  };

  const resetRouteToHome = () => {
    const win = window as Window & {
      __BOOK_INITIAL_PATH__?: string;
      __BOOK_INITIAL_SEARCH__?: string;
    };
    delete win.__BOOK_INITIAL_PATH__;
    delete win.__BOOK_INITIAL_SEARCH__;
    const targetPath = buildScriptPathname('/', effectiveScript);
    try {
      if (window.history?.replaceState) {
        window.history.replaceState(null, '', targetPath);
      }
    } catch {
      // Ignore history failures
    }
    setRouteCheck({ kind: 'ok', script: effectiveScript });
    setDeepLinkChecked(true);
  };

  const handleReturnHomeFromError = () => {
    resetRouteToHome();
    setPhase('closed');
    setSpreadKind('answer');
    announce('已回到《答案之書》封面');
  };

  const handleRandomFlipFromError = () => {
    resetRouteToHome();
    setPhase('closed');
    setSpreadKind('answer');
    setSelectedChapter(null);
    executeBookFlip('', true, null);
  };

  const handleOpenFromCover = () => {
    if (phase === 'opening' || phase === 'turning' || phase === 'closing') return;
    if (question.trim() || !currentRecord) {
      handleSubmitFlip();
      return;
    }
    triggerPageTurn({
      nextSpread: 'answer',
      targetPage: resolveVirtualPage('answer', currentRecord.page),
      isFromCover: true,
    });
  };

  const handleFlipAgain = () => {
    const excludeIds = currentRecord ? [currentRecord.answerId] : [];
    if (currentRecord && !currentRecord.isSilentQuestion) {
      executeBookFlip(currentRecord.question, false, undefined, excludeIds);
    } else if (question.trim()) {
      executeBookFlip(question.trim(), false, undefined, excludeIds);
    } else {
      executeBookFlip('', true, undefined, excludeIds);
    }
  };

  const handleCloseToAskAgain = () => {
    setQuestion('');
    setQuestionError(null);
    handleCloseBook();
  };

  const handleOpenSpread = (kind: SpreadKind) => {
    if (phase === 'opening' || phase === 'turning' || phase === 'closing') return;
    const isFromCover = phase === 'closed';
    if (!isFromCover && kind === spreadKind) return;

    if (kind === 'answer' && (!currentRecord || (isFromCover && question.trim().length > 0))) {
      handleSubmitFlip();
      return;
    }

    const targetPage =
      kind === 'answer'
        ? resolveVirtualPage('answer', currentRecord?.page)
        : resolveVirtualPage(kind, null);

    triggerPageTurn({
      nextSpread: kind,
      targetPage,
      isFromCover,
    });
  };

  const handleCloseBook = useCallback(() => {
    clearPhaseTimer();
    const hadReading = Boolean(currentRecord);
    const plan = computeFlipPlan(virtualPage, 1);
    setFromPage(virtualPage);
    setToPage(1);
    setFlipPlan(plan);
    setFlipTick((prev) => prev + 1);
    setPhase('closing');

    if (soundEnabled) {
      playLeatherCoverCloseSound();
    }

    if (reducedMotion) {
      setPhase('closed');
      if (hadReading) {
        setAfterglow(true);
      }
      announce('已合上书本');
    } else {
      phaseTimerRef.current = window.setTimeout(() => {
        phaseTimerRef.current = null;
        setPhase('closed');
        if (hadReading) {
          setAfterglow(true);
        }
        announce('已合上书本');
      }, COVER_ANIM_MS);
    }
  }, [announce, clearPhaseTimer, currentRecord, reducedMotion, soundEnabled, virtualPage]);

  const handleDrawFromChapter = (chapterId: ChapterId | null) => {
    setSelectedChapter(chapterId);
    executeBookFlip(question.trim(), !question.trim(), chapterId);
  };

  const handleReopenRecord = useCallback(
    (record: ReadingRecord) => {
      setCurrentRecord(record);
      setAfterglow(false);
      triggerPageTurn({
        nextSpread: 'answer',
        targetPage: resolveVirtualPage('answer', record.page),
        isFromCover: phase === 'closed',
      });
    },
    [phase, triggerPageTurn],
  );

  const handlePrevRecord = useCallback(() => {
    if (phase === 'opening' || phase === 'turning' || phase === 'closing') return;
    if (history.length === 0) return;
    if (!currentRecord) {
      handleReopenRecord(history[0]);
      return;
    }
    const idx = history.findIndex((item) => item.id === currentRecord.id);
    const nextIdx = idx === -1 ? 0 : idx + 1;
    if (nextIdx < history.length) {
      handleReopenRecord(history[nextIdx]);
    }
  }, [currentRecord, handleReopenRecord, history, phase]);

  const handleNextRecord = useCallback(() => {
    if (phase === 'opening' || phase === 'turning' || phase === 'closing') return;
    if (history.length === 0 || !currentRecord) return;
    const idx = history.findIndex((item) => item.id === currentRecord.id);
    if (idx > 0) {
      handleReopenRecord(history[idx - 1]);
    }
  }, [currentRecord, handleReopenRecord, history, phase]);

  const handleUpdateNote = useCallback(
    (id: string, note: string) => {
      const cleaned = note.trim();
      const nextTimestamp = cleaned ? Date.now() : undefined;
      const applyNote = (item: ReadingRecord): ReadingRecord =>
        item.id === id
          ? { ...item, note: cleaned, noteUpdatedAt: nextTimestamp }
          : item;
      setHistory((prev) => {
        if (prev.some((item) => item.id === id)) {
          return prev.map(applyNote);
        }
        if (currentRecord?.id === id) {
          return [applyNote(currentRecord), ...prev].slice(0, MAX_HISTORY_RECORDS);
        }
        return prev;
      });
      setCurrentRecord((prev) => (prev ? applyNote(prev) : prev));
      setKeepsakeState((prev) => (prev ? { ...prev, record: applyNote(prev.record) } : prev));
      announce(cleaned ? '批注已保存' : '批注已清除');
    },
    [announce, currentRecord],
  );

  const handleToggleAllAudio = useCallback(() => {
    const nextEnabled = !(musicEnabled || soundEnabled);
    setMusicEnabled(nextEnabled);
    setSoundEnabled(nextEnabled);
    announce(nextEnabled ? '已开启背景音乐与翻页音效' : '已静音背景音乐与翻页音效');
  }, [announce, musicEnabled, soundEnabled]);

  // Keyboard navigation: Esc closes book, ArrowRight flips again, ArrowLeft visits previous record
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (keepsakeState !== null) return;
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
      if (event.key === 'Escape' && phase === 'open') {
        event.preventDefault();
        handleCloseBook();
        return;
      }
      if (phase === 'open' && spreadKind === 'answer') {
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          const excludeIds = currentRecord ? [currentRecord.answerId] : [];
          if (currentRecord && !currentRecord.isSilentQuestion) {
            executeBookFlip(currentRecord.question, false, undefined, excludeIds);
          } else if (question.trim()) {
            executeBookFlip(question.trim(), false, undefined, excludeIds);
          } else {
            executeBookFlip('', true, undefined, excludeIds);
          }
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          handlePrevRecord();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentRecord,
    executeBookFlip,
    handleCloseBook,
    handlePrevRecord,
    keepsakeState,
    phase,
    question,
    spreadKind,
  ]);

  const handleToggleFavorite = (id: string) => {
    const existing =
      history.find((item) => item.id === id) ??
      (currentRecord?.id === id ? currentRecord : undefined);
    const nextIsFavorite = existing ? !existing.isFavorite : true;

    if (soundEnabled) {
      playBookmarkSound(nextIsFavorite);
    }

    setHistory((prev) => {
      if (prev.some((item) => item.id === id)) {
        return prev.map((item) =>
          item.id === id ? { ...item, isFavorite: nextIsFavorite } : item,
        );
      }
      if (currentRecord?.id === id) {
        return [{ ...currentRecord, isFavorite: nextIsFavorite }, ...prev].slice(
          0,
          MAX_HISTORY_RECORDS,
        );
      }
      return prev;
    });
    setCurrentRecord((prev) =>
      prev && prev.id === id ? { ...prev, isFavorite: nextIsFavorite } : prev,
    );
    setKeepsakeState((prev) =>
      prev && prev.record.id === id
        ? { ...prev, record: { ...prev.record, isFavorite: nextIsFavorite } }
        : prev,
    );
    announce(nextIsFavorite ? '已加上书签' : '已移出书签');
  };

  const handleDeleteRecord = (id: string) => {
    if (soundEnabled) {
      playPaperBurnSound(2150, false);
    }
    setHistory((prev) => prev.filter((item) => item.id !== id));
    setTotalHistoryCount((prev) => Math.max(0, prev - 1));
    if (currentRecord?.id === id) {
      setCurrentRecord(null);
    }
    if (keepsakeState?.record.id === id) {
      setKeepsakeState(null);
    }
    announce('已删除该条记录');
  };

  const handleDeleteRecords = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    if (soundEnabled) {
      playPaperBurnSound(2250, ids.length > 1);
    }
    setHistory((prev) => prev.filter((item) => !idSet.has(item.id)));
    setTotalHistoryCount((prev) => Math.max(0, prev - idSet.size));
    if (currentRecord && idSet.has(currentRecord.id)) {
      setCurrentRecord(null);
    }
    if (keepsakeState && idSet.has(keepsakeState.record.id)) {
      setKeepsakeState(null);
    }
    announce(ids.length === 1 ? '已删除该条记录' : `已删除 ${ids.length} 条记录`);
  };

  const handleClearAllHistory = async () => {
    if (soundEnabled) {
      playPaperBurnSound(2350, true);
    }
    const fullHistory = await ensureAllHistoryLoaded();
    const nonBookmarkedCount = fullHistory.filter((item) => !item.isFavorite).length;
    setHistory((prev) => prev.filter((item) => item.isFavorite));
    if (currentRecord && !currentRecord.isFavorite) {
      setCurrentRecord(null);
    }
    if (keepsakeState && !keepsakeState.record.isFavorite) {
      setKeepsakeState(null);
    }
    announce(
      nonBookmarkedCount > 0 ? '已清空未加书签的记录，书签已保留' : '当前无未加书签的记录',
    );
  };

  const handleClearBookmarks = async () => {
    if (soundEnabled) {
      playPaperBurnSound(2350, true);
    }
    await ensureAllHistoryLoaded();
    setHistory((prev) => prev.filter((item) => !item.isFavorite));
    if (currentRecord?.isFavorite) {
      setCurrentRecord(null);
    }
    if (keepsakeState?.record.isFavorite) {
      setKeepsakeState(null);
    }
    announce('已清除所有书签');
  };

  const handleRequestResetAll = useCallback(() => {
    setIsResetDialogOpen(true);
  }, []);

  const handleForceClearCache = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    try {
      const { deletedCaches, unregisteredWorkers } = await clearSiteOfflineCaches();
      const summaryParts: string[] = [];
      if (deletedCaches > 0) summaryParts.push(`${deletedCaches} 项离线缓存`);
      if (unregisteredWorkers > 0) summaryParts.push(`${unregisteredWorkers} 个离线服务`);
      const detail =
        summaryParts.length > 0
          ? `已清空 ${summaryParts.join('与')}（提问记录与书签已保留），即将刷新…`
          : '已清空本站缓存（提问记录与书签已保留），即将刷新…';
      announce(detail);
      window.setTimeout(() => {
        window.location.reload();
      }, 720);
      return { ok: true, message: detail };
    } catch {
      const errMsg = '清空缓存时出现异常，请刷新页面后重试';
      announce(errMsg);
      return { ok: false, message: errMsg };
    }
  }, [announce]);

  const handleCheckOrApplyUpdate = useCallback(async () => {
    if (updateStatus === 'checking') return;
    if (updateStatus === 'update-available') {
      announce('正在清除旧缓存并更新至最新版本…');
      await clearSiteOfflineCaches();
      if (remoteVersion) {
        saveStoredAppVersion(window.localStorage, remoteVersion);
      }
      window.location.reload();
      return;
    }
    setUpdateStatus('checking');
    const res = await checkForAppUpdate({ local: localVersion });
    if (res.remote) setRemoteVersion(res.remote);
    setUpdateStatus(res.status);
    saveStoredAppVersion(window.localStorage, localVersion, res.checkedAt);
    if (res.status === 'update-available' && res.remote) {
      announce(`发现新版本 v${res.remote.version}，请再次点击刷新更新`);
    } else if (res.status === 'up-to-date') {
      announce(`当前已是最新版本 v${localVersion.version}`);
    } else {
      announce('暂时无法读取远端版本信息');
    }
  }, [announce, localVersion, remoteVersion, updateStatus]);

  const buildFullViewportBurnSnapshot = useCallback((): CapturedPageSnapshot | null => {
    if (typeof window === 'undefined') return null;
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const maxW = 760;
    const scale = Math.min(1, maxW / vw);
    const cw = Math.max(1, Math.round(vw * scale));
    const ch = Math.max(1, Math.round(vh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // 1. Base walnut desk backdrop matching object-cover
    ctx.fillStyle = '#140d08';
    ctx.fillRect(0, 0, cw, ch);
    const deskImg = deskImgRef.current;
    if (deskImg && deskImg.complete && deskImg.naturalWidth > 0) {
      const iw = deskImg.naturalWidth;
      const ih = deskImg.naturalHeight;
      const imgRatio = iw / ih;
      const boxRatio = cw / ch;
      let sx = 0;
      let sy = 0;
      let sw = iw;
      let sh = ih;
      if (imgRatio > boxRatio) {
        sw = ih * boxRatio;
        sx = (iw - sw) * 0.5;
      } else {
        sh = iw / boxRatio;
        sy = (ih - sh) * 0.5;
      }
      ctx.globalAlpha = 0.9;
      ctx.drawImage(deskImg, sx, sy, sw, sh, 0, 0, cw, ch);
      ctx.globalAlpha = 1;
    }

    // 2. Soft nocturnal vignette matching desk-ambient-halo
    const grad = ctx.createRadialGradient(
      cw * 0.5,
      ch * 0.48,
      Math.min(cw, ch) * 0.14,
      cw * 0.5,
      ch * 0.5,
      Math.max(cw, ch) * 0.72,
    );
    grad.addColorStop(0, 'rgba(20, 13, 8, 0.08)');
    grad.addColorStop(1, 'rgba(8, 5, 3, 0.62)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cw, ch);

    // 3. Composite the live captured book assembly at its exact screen rect
    const bookShot = captureBookSnapshotRef.current?.();
    if (bookShot) {
      ctx.drawImage(
        bookShot.canvas,
        bookShot.bounds.left * scale,
        bookShot.bounds.top * scale,
        bookShot.bounds.width * scale,
        bookShot.bounds.height * scale,
      );
    }

    return {
      canvas,
      width: cw,
      height: ch,
      isDark: isDarkMode,
    };
  }, [isDarkMode]);

  const handleConfirmResetAll = useCallback(() => {
    setIsResetDialogOpen(false);
    const nextCycle = loadCycleCount() + 1;
    const storedStart = loadCycleStartedAt();
    const earliestRecordTs = historyRef.current.reduce<number | null>(
      (min, rec) => (min === null || rec.createdAt < min ? rec.createdAt : min),
      null,
    );
    const now = Date.now();
    setEndingCycleStartedAt(storedStart ?? earliestRecordTs ?? now);
    setNextCycleStartedAt(now);
    setCycleNumber(nextCycle);
    setResetInterludeStage('ending');
    setResetUpdateText(null);
    if (soundEnabled) {
      playPaperBurnSound(2450, true);
    }
    clearPhaseTimer();
    setKeepsakeState(null);

    if (reducedMotion) {
      setResetBurnSnapshot(null);
      setResetAnimState('interlude');
      return;
    }

    // Paint the burn overlay immediately on the next frame with zero pre-clearing
    // (storage wipe & update check happen strictly during the 本回终 → X周目 interlude)
    const snapshot = buildFullViewportBurnSnapshot();
    setResetBurnSeed(Math.random() * 1000 + (Date.now() % 97));
    setResetBurnSnapshot(snapshot);
    setResetAnimState(snapshot ? 'burning' : 'interlude');
  }, [buildFullViewportBurnSnapshot, clearPhaseTimer, reducedMotion, soundEnabled]);

  const handleResetBurnFinished = useCallback(() => {
    setResetBurnSnapshot(null);
    setResetAnimState('interlude');
  }, []);

  // Run data wipe + cycle persistence + version update check during the sequential 本回终 -> X周目 interlude
  useEffect(() => {
    if (resetAnimState !== 'interlude') return;
    let cancelled = false;
    const targetCycle = cycleNumber;
    const targetStartedAt = nextCycleStartedAt;
    const startedAt = Date.now();
    const endingStageMs = reducedMotion ? 1200 : 2300;
    const totalInterludeMs = reducedMotion ? 2600 : 5300;

    setResetInterludeStage('ending');
    if (resetStageTimerRef.current !== null) {
      window.clearTimeout(resetStageTimerRef.current);
    }
    resetStageTimerRef.current = window.setTimeout(() => {
      resetStageTimerRef.current = null;
      if (!cancelled) {
        setResetInterludeStage('starting');
      }
    }, endingStageMs);

    suppressPersistRef.current = true;
    resetEpochRef.current += 1;
    clearPhaseTimer();

    // Reset all in-memory state to brand-new initial defaults
    historyRef.current = [];
    hasMoreHistoryRef.current = false;
    loadingMorePromiseRef.current = null;
    loadingAllPromiseRef.current = null;
    setHistory([]);
    setUsageCount(0);
    setTotalHistoryCount(0);
    setHasMoreHistory(false);
    setIsLoadingMoreHistory(false);
    setHasAnyFavoriteArchive(false);
    setHasAnyResolvedArchive(false);
    setCurrentRecord(null);
    setQuestion('');
    setQuestionError(null);
    setSelectedChapter(null);
    setKeepsakeState(null);
    setAfterglow(false);
    setSoundEnabled(true);
    setMusicEnabled(true);
    setThemePreference('auto');
    setLightThemeId(DEFAULT_LIGHT_THEME_ID);
    setDarkThemeId(DEFAULT_DARK_THEME_ID);
    setReducedMotionPreference('auto');
    setCalendarFormat('ganzhi');
    setScriptPreference('auto');
    setPerfNoticeVisible(false);
    setSpreadKind('answer');
    setPhase('closed');

    try {
      if (window.history?.replaceState) {
        const url = new URL(window.location.href);
        const nextPath = stripScriptFromPathname(url.pathname);
        const hasQuery = url.searchParams.has('page') || url.searchParams.has('q');
        if (nextPath !== url.pathname || hasQuery) {
          url.pathname = nextPath;
          url.searchParams.delete('page');
          url.searchParams.delete('q');
          window.history.replaceState(null, '', url.toString());
        }
      }
    } catch {
      // Ignore URL update errors
    }

    const finalize = async () => {
      // Show a calm hint only if clearing/checking runs past the normal X周目 dwell time
      const slowClearTimer = window.setTimeout(() => {
        if (!cancelled) {
          setResetUpdateText('正在清点并开启新卷…');
        }
      }, totalInterludeMs + 350);

      let updateCheck: Awaited<ReturnType<typeof checkForAppUpdate>>;
      try {
        const [, checkRes] = await Promise.all([
          clearAllSiteLocalData(),
          checkForAppUpdate({ local: localVersion, timeoutMs: 2200 }),
        ]);
        updateCheck = checkRes;
      } finally {
        window.clearTimeout(slowClearTimer);
      }

      // Preserve the incremented cycle count, new cycle start time, and version info across reset
      saveCycleCount(targetCycle);
      saveCycleStartedAt(targetStartedAt);
      saveStoredAppVersion(
        window.localStorage,
        updateCheck.remote ?? localVersion,
        updateCheck.checkedAt,
      );
      if (cancelled) return;
      setResetUpdateText(null);

      if (updateCheck.status === 'update-available' && updateCheck.remote) {
        setResetUpdateText(`正在更新至 v${updateCheck.remote.version}…`);
        await clearSiteOfflineCaches();
        const elapsed = Date.now() - startedAt;
        const waitMs = Math.max(400, totalInterludeMs - 400 - elapsed);
        resetInterludeTimerRef.current = window.setTimeout(() => {
          try {
            const url = new URL(window.location.href);
            url.searchParams.set('rebirth', '1');
            window.location.replace(url.toString());
          } catch {
            window.location.reload();
          }
        }, waitMs);
        return;
      }

      if (updateCheck.remote) {
        setRemoteVersion(updateCheck.remote);
      }
      setUpdateStatus(updateCheck.status);

      const remaining = Math.max(0, totalInterludeMs - (Date.now() - startedAt));
      resetInterludeTimerRef.current = window.setTimeout(() => {
        if (cancelled) return;
        suppressPersistRef.current = false;
        setResetAnimState('rebirth');
        announce(`本回终，已开启全新《答案之書》`);
        if (resetRebirthTimerRef.current !== null) {
          window.clearTimeout(resetRebirthTimerRef.current);
        }
        resetRebirthTimerRef.current = window.setTimeout(() => {
          resetRebirthTimerRef.current = null;
          setResetAnimState('idle');
          setResetUpdateText(null);
        }, 1200);
      }, remaining);
    };

    void finalize();
    return () => {
      cancelled = true;
      if (resetStageTimerRef.current !== null) {
        window.clearTimeout(resetStageTimerRef.current);
        resetStageTimerRef.current = null;
      }
      if (resetInterludeTimerRef.current !== null) {
        window.clearTimeout(resetInterludeTimerRef.current);
        resetInterludeTimerRef.current = null;
      }
    };
  }, [
    resetAnimState,
    cycleNumber,
    nextCycleStartedAt,
    localVersion,
    reducedMotion,
    announce,
    clearPhaseTimer,
  ]);

  const handleToggleQuestionResolved = useCallback(
    async (anchorRecord: ReadingRecord) => {
      if (!canResolveRecord(anchorRecord)) {
        announce('无具体问题记录，不可标记为已解决');
        return;
      }
      const sourceHistory = hasMoreHistoryRef.current
        ? await ensureAllHistoryLoaded()
        : historyRef.current;
      const targetThreadKey = getQuestionThreadKey(anchorRecord);
      const now = Date.now();
      const applyResolved = targetThreadKey
        ? (() => {
            const group = sourceHistory.filter(
              (item) => getQuestionThreadKey(item) === targetThreadKey,
            );
            const nextResolved = !group.some((item) => item.resolved);
            const nextGroupId = nextResolved
              ? `res-${now}-${Math.random().toString(36).slice(2, 7)}`
              : undefined;
            return {
              nextResolved,
              fn: (item: ReadingRecord): ReadingRecord =>
                getQuestionThreadKey(item) === targetThreadKey
                  ? {
                      ...item,
                      resolved: nextResolved,
                      resolvedAt: nextResolved ? now : undefined,
                      resolvedGroupId: nextGroupId,
                    }
                  : item,
            };
          })()
        : (() => {
            const current =
              sourceHistory.find((item) => item.id === anchorRecord.id) ?? anchorRecord;
            const nextResolved = !current.resolved;
            return {
              nextResolved,
              fn: (item: ReadingRecord): ReadingRecord =>
                item.id === anchorRecord.id
                  ? {
                      ...item,
                      resolved: nextResolved,
                      resolvedAt: nextResolved ? now : undefined,
                      resolvedGroupId: undefined,
                    }
                  : item,
            };
          })();

      setHistory((prev) => {
        const exists = prev.some((item) => item.id === anchorRecord.id);
        if (exists) {
          return prev.map(applyResolved.fn);
        }
        // Persist a newly resolved deep-linked shared record into history
        return [applyResolved.fn(anchorRecord), ...prev].slice(0, MAX_HISTORY_RECORDS);
      });
      setCurrentRecord((prev) => (prev ? applyResolved.fn(prev) : prev));
      setKeepsakeState((prev) =>
        prev
          ? {
              ...prev,
              record: applyResolved.fn(prev.record),
              customSeries: prev.customSeries
                ? prev.customSeries.map(applyResolved.fn)
                : undefined,
            }
          : prev,
      );
      announce(applyResolved.nextResolved ? '已标记该问题为已解决' : '已取消已解决标记');
    },
    [announce, ensureAllHistoryLoaded],
  );

  const handleToggleBatchResolved = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const matched = history.filter((item) => idSet.has(item.id) && canResolveRecord(item));
      if (matched.length === 0) {
        announce('无具体问题记录，不可标记为已解决');
        return;
      }
      const allowedSet = new Set(matched.map((item) => item.id));
      const nextResolved = !matched.every((item) => Boolean(item.resolved));
      const now = Date.now();
      const groupIdByThread = new Map<string, string>();
      const suffix = Math.random().toString(36).slice(2, 7);

      const applyItem = (item: ReadingRecord): ReadingRecord => {
        if (!allowedSet.has(item.id)) return item;
        if (!nextResolved) {
          return {
            ...item,
            resolved: false,
            resolvedAt: undefined,
            resolvedGroupId: undefined,
          };
        }
        // Keep already-resolved items untouched if mixed selection is being marked resolved
        if (item.resolved) return item;
        const threadKey = getQuestionThreadKey(item);
        let groupId: string | undefined;
        if (threadKey) {
          groupId = groupIdByThread.get(threadKey);
          if (!groupId) {
            groupId = `res-${now}-${groupIdByThread.size + 1}-${suffix}`;
            groupIdByThread.set(threadKey, groupId);
          }
        }
        return {
          ...item,
          resolved: true,
          resolvedAt: now,
          resolvedGroupId: groupId,
        };
      };

      setHistory((prev) => prev.map(applyItem));
      setCurrentRecord((prev) => (prev ? applyItem(prev) : prev));
      setKeepsakeState((prev) =>
        prev
          ? {
              ...prev,
              record: applyItem(prev.record),
              customSeries: prev.customSeries
                ? prev.customSeries.map(applyItem)
                : undefined,
            }
          : prev,
      );
      announce(
        nextResolved
          ? `已将 ${matched.length} 则记录标记为已解决`
          : `已取消 ${matched.length} 则记录的已解决标记`,
      );
    },
    [announce, history],
  );

  const handleBatchExportKeepsakes = async (
    records: ReadingRecord[],
    label: string,
    onProgress?: (done: number, total: number) => void,
  ): Promise<{ ok: boolean; message: string }> => {
    if (records.length === 0) {
      return { ok: false, message: '暂无可导出的签卡。' };
    }
    try {
      const readBool = (key: string, fallback: boolean): boolean => {
        try {
          const val = window.localStorage.getItem(key);
          return val === null ? fallback : val === 'true';
        } catch {
          return fallback;
        }
      };
      const showQr = readBool(KEEPSAKE_QR_PREF_KEY, true);
      const hideQuestion = readBool(KEEPSAKE_HIDE_QUESTION_PREF_KEY, false);
      const hideTime = readBool(KEEPSAKE_HIDE_TIME_PREF_KEY, false);
      let timeFormat: 'ganzhi' | 'gregorian' = 'ganzhi';
      try {
        if (window.localStorage.getItem(KEEPSAKE_TIME_FORMAT_PREF_KEY) === 'gregorian') {
          timeFormat = 'gregorian';
        }
      } catch {
        timeFormat = 'ganzhi';
      }
      const showNote = readBool(KEEPSAKE_SHOW_NOTE_PREF_KEY, false);
      const showStatus = readBool(KEEPSAKE_SHOW_STATUS_PREF_KEY, true);
      const theme = BOOK_THEME_MAP[activeThemeId];
      const offCanvas = document.createElement('canvas');
      const entries: ZipArchiveEntry[] = [];

      for (let idx = 0; idx < records.length; idx += 1) {
        const item = records[idx];
        const asset = resolvePlateAsset(item.plateIndex, item.id, item);
        const plateImg = await loadImageOptional(asset.src);
        renderSingleKeepsakeCardToCanvas(offCanvas, {
          record: item,
          theme,
          showQr,
          hideQuestion,
          hideTime,
          showNote,
          showStatus,
          timeFormat,
          loadedPlateImg: plateImg,
          plateAsset: asset,
        });
        const seq = String(idx + 1).padStart(String(records.length).length < 2 ? 2 : String(records.length).length, '0');
        const pageStr = String(item.page).padStart(3, '0');
        entries.push({
          filename: `${seq}-第${pageStr}页-${sanitizeArchiveFilename(item.answer, 14)}.png`,
          data: await canvasToPngBytes(offCanvas),
          modifiedAt: new Date(item.createdAt),
        });
        onProgress?.(idx + 1, records.length);
      }

      offCanvas.width = 0;
      offCanvas.height = 0;

      const zipBytes = createZipArchive(entries);
      const blob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `答案之書-${sanitizeArchiveFilename(label, 12)}签卡-${records.length}张.zip`;
      link.href = url;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1200);
      const message = `已打包导出 ${records.length} 张${label}签卡`;
      announce(message);
      return { ok: true, message };
    } catch {
      return { ok: false, message: '批量导出失败，请重试。' };
    }
  };

  const handleExportBackup = async (
    scope: BackupScope = 'all',
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      const fullHistory = await ensureAllHistoryLoaded();
      const targetRecords =
        scope === 'bookmarks' ? fullHistory.filter((rec) => rec.isFavorite) : fullHistory;
      if (scope === 'bookmarks' && targetRecords.length === 0) {
        return { ok: false, message: '暂无书签可导出。' };
      }
      const json = serializeBackup({
        history: fullHistory,
        usageCount,
        scope,
        preferences:
          scope === 'all'
            ? {
                soundEnabled,
                musicEnabled,
                themePreference,
                lightThemeId,
                darkThemeId,
                reducedMotionPreference,
              }
            : undefined,
      });
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = buildBackupFilename(Date.now(), scope);
      link.href = url;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      const message =
        scope === 'bookmarks'
          ? `已导出 ${targetRecords.length} 条书签备份`
          : fullHistory.length > 0
            ? `已导出 ${fullHistory.length} 条记录及偏好设置`
            : '已导出偏好设置备份';
      announce(message);
      return { ok: true, message };
    } catch {
      return { ok: false, message: '导出失败，请重试。' };
    }
  };

  const handleImportBackup = async (
    file: File,
    scope: BackupScope = 'all',
  ): Promise<{ ok: boolean; message: string }> => {
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      return { ok: false, message: '备份文件过大，无法导入。' };
    }
    let text = '';
    try {
      text = await file.text();
    } catch {
      return { ok: false, message: '读取备份文件失败。' };
    }
    const parsed = parseAndValidateBackup(text);
    if (!parsed.ok) {
      return { ok: false, message: parsed.error };
    }

    const scopedIncoming = filterRecordsForImportScope(parsed.data.history, scope);
    if (scope === 'bookmarks' && scopedIncoming.length === 0) {
      return { ok: false, message: '备份文件中未包含书签记录。' };
    }

    const fullHistory = await ensureAllHistoryLoaded();
    const merged = mergeReadingRecords(fullHistory, scopedIncoming, MAX_HISTORY_RECORDS);
    setHistory(merged.records);
    setTotalHistoryCount(merged.records.length);
    setUsageCount((prev) =>
      Math.max(prev, scope === 'all' ? parsed.data.usageCount : prev, merged.records.length),
    );

    const prefs = scope === 'all' ? parsed.data.preferences : {};
    if (typeof prefs.soundEnabled === 'boolean') setSoundEnabled(prefs.soundEnabled);
    if (typeof prefs.musicEnabled === 'boolean') setMusicEnabled(prefs.musicEnabled);
    if (prefs.themePreference) setThemePreference(prefs.themePreference);
    if (prefs.lightThemeId) setLightThemeId(prefs.lightThemeId);
    if (prefs.darkThemeId) setDarkThemeId(prefs.darkThemeId);
    if (prefs.reducedMotionPreference) {
      setReducedMotionPreference(prefs.reducedMotionPreference);
    }

    const parts: string[] = [];
    if (merged.addedCount > 0) parts.push(`新增 ${merged.addedCount} 条`);
    if (merged.updatedCount > 0) parts.push(`更新 ${merged.updatedCount} 条`);
    if (parts.length === 0 && scopedIncoming.length > 0) {
      parts.push(scope === 'bookmarks' ? '书签已是最新' : '记录已是最新');
    }
    if (Object.keys(prefs).length > 0 && parts.length === 0) parts.push('已恢复偏好设置');
    if (parsed.skippedCount > 0) parts.push(`跳过 ${parsed.skippedCount} 条异常记录`);

    const prefix = scope === 'bookmarks' ? '已导入书签：' : '已导入：';
    const message = `${prefix}${parts.join('，')}`;
    announce(message);
    return { ok: true, message };
  };

  const writeClipboardText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
  };

  const handleCopyAnswerText = async (text: string, lang: 'zh' | 'en' = 'zh') => {
    const cleaned = text.trim();
    if (!cleaned) return;
    await writeClipboardText(cleaned);
    const msg = lang === 'en' ? '已复制英文原文' : '已复制中文答案';
    announce(msg);
    setCopiedToast((prev) => ({ message: msg, tick: (prev?.tick ?? 0) + 1 }));
    if (copiedToastTimerRef.current !== null) {
      window.clearTimeout(copiedToastTimerRef.current);
    }
    copiedToastTimerRef.current = window.setTimeout(() => {
      copiedToastTimerRef.current = null;
      setCopiedToast(null);
    }, 1800);
  };

  if (routeCheck.kind === 'not-found') {
    return (
      <>
        <BookErrorPage
          mode="not-found"
          reason={routeCheck.reason}
          requestedPath={routeCheck.requestedPath}
          requestedPage={routeCheck.requestedPage}
          activeThemeId={activeThemeId}
          deskBackdropSrc={deskBackdropSrc}
          onGoHome={handleReturnHomeFromError}
          onRandomFlip={handleRandomFlipFromError}
        />
        <ArchivalTooltipHost />
      </>
    );
  }

  return (
    <div
      ref={deskStageRef}
      className="relative flex min-h-[100dvh] w-full items-center justify-center overflow-clip bg-[#140d08] text-[#f0e9dd]"
    >
      <a href="#main-content" className="skip-link">
        跳至正文内容
      </a>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {srAnnouncement}
      </div>

      {/* Pre-softened overhead walnut reading table with nocturnal vignette (avoids live full-screen CSS blur tiles) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-clip">
        <img
          ref={deskImgRef}
          src={deskBackdropSrc}
          alt=""
          referrerPolicy="no-referrer"
          className={`h-full w-full object-cover opacity-90 ${
            isDeskBackdropBaked
              ? ''
              : 'scale-[1.06] [@media(hover:hover)_and_(pointer:fine)]:blur-[7px]'
          }`}
        />
        <div className="desk-ambient-halo absolute inset-0" />
      </div>

      {/* Off-screen upper-left candlelight background wash & dynamic shadow projection */}
      <CandleLighting stageRef={deskStageRef} reducedMotion={reducedMotion} />

      <PWAInstallButton variant="corner" />
      <CornerAudioButton
        musicEnabled={musicEnabled}
        soundEnabled={soundEnabled}
        onToggleAllAudio={handleToggleAllAudio}
      />

      {/* Single centered antique leather book */}
      <main
        id="main-content"
        tabIndex={-1}
        aria-label="答案之書主阅读区"
        className="book-main relative z-10 flex w-full flex-1 items-center justify-center px-3 py-3 focus:outline-none sm:px-6 md:px-14 md:py-6 [@media(max-height:540px)]:py-1.5"
      >
        <InteractiveBook
          isDarkMode={isDarkMode}
          phase={phase}
          spreadKind={spreadKind}
          flipPlan={flipPlan}
          fromPage={fromPage}
          toPage={toPage}
          virtualPage={virtualPage}
          flipTick={flipTick}
          question={question}
          questionError={questionError}
          selectedChapter={selectedChapter}
          currentRecord={currentRecord}
          history={history}
          totalHistoryCount={totalHistoryCount}
          hasMoreHistory={hasMoreHistory}
          isLoadingMoreHistory={isLoadingMoreHistory}
          hasAnyFavoriteArchive={hasAnyFavoriteArchive}
          hasAnyResolvedArchive={hasAnyResolvedArchive}
          onLoadMoreHistory={handleLoadMoreHistory}
          onEnsureAllHistoryLoaded={ensureAllHistoryLoaded}
          soundEnabled={soundEnabled}
          musicEnabled={musicEnabled}
          themePreference={themePreference}
          lightThemeId={lightThemeId}
          darkThemeId={darkThemeId}
          activeThemeId={activeThemeId}
          reducedMotion={reducedMotion}
          reducedMotionPreference={reducedMotionPreference}
          calendarFormat={calendarFormat}
          scriptPreference={scriptPreference}
          patinaLevel={patinaLevel}
          afterglow={afterglow}
          onChangeQuestion={(val) => {
            setQuestion(val);
            if (questionError) setQuestionError(null);
          }}
          onSubmitFlip={handleSubmitFlip}
          onRandomFlip={handleRandomFlip}
          onOpenFromCover={handleOpenFromCover}
          onAskNext={handleCloseToAskAgain}
          onFlipAgain={handleFlipAgain}
          onPrevRecord={handlePrevRecord}
          onNextRecord={handleNextRecord}
          onCopyAnswerText={handleCopyAnswerText}
          onUpdateNote={handleUpdateNote}
          onClearChapter={() => setSelectedChapter(null)}
          onOpenSpread={handleOpenSpread}
          onCloseBook={handleCloseBook}
          onDrawFromChapter={handleDrawFromChapter}
          onReopenRecord={handleReopenRecord}
          onToggleFavorite={handleToggleFavorite}
          onOpenKeepsake={(record, mode = 'single', customSeries) =>
            setKeepsakeState({ record, mode, customSeries })
          }
          onDeleteRecord={handleDeleteRecord}
          onDeleteRecords={handleDeleteRecords}
          onClearAllHistory={handleClearAllHistory}
          onClearBookmarks={handleClearBookmarks}
          onToggleQuestionResolved={handleToggleQuestionResolved}
          onToggleBatchResolved={handleToggleBatchResolved}
          onBatchExportKeepsakes={handleBatchExportKeepsakes}
          onToggleSound={() => setSoundEnabled((prev) => !prev)}
          onToggleMusic={() => setMusicEnabled((prev) => !prev)}
          onChangeTheme={setThemePreference}
          onSelectThemePalette={handleSelectThemePalette}
          onToggleReducedMotion={handleToggleReducedMotion}
          onChangeReducedMotionPreference={handleChangeReducedMotionPreference}
          onChangeCalendarFormat={handleChangeCalendarFormat}
          onChangeScriptPreference={handleChangeScriptPreference}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onForceClearCache={handleForceClearCache}
          resetAnimState={resetAnimState}
          resetDialogOpen={isResetDialogOpen}
          onRequestResetAll={handleRequestResetAll}
          captureBookSnapshotRef={captureBookSnapshotRef}
          localVersion={localVersion}
          remoteVersion={remoteVersion}
          updateStatus={updateStatus}
          onCheckOrApplyUpdate={handleCheckOrApplyUpdate}
        />
      </main>

      {perfNoticeVisible && autoPerfReason ? (
        <div
          role="status"
          data-testid="performance-auto-notice"
          className="theme-dropdown-panel fixed bottom-4 left-1/2 z-40 flex w-[min(92vw,440px)] -translate-x-1/2 items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs [@media(max-height:540px)]:bottom-2 [@media(max-height:540px)]:py-2"
        >
          <span className="min-w-0 leading-snug">
            {getPerformanceAutoNoticeMessage(autoPerfReason)}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleDisablePerfModeFromNotice}
              className="cursor-pointer whitespace-nowrap rounded-lg border border-current/25 px-2.5 py-1 text-[11px] font-medium transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
            >
              关闭
            </button>
            <button
              type="button"
              aria-label="知道了"
              data-tooltip="知道了"
              onClick={dismissPerfNotice}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      <KeepsakeDialog
        record={keepsakeState?.record ?? null}
        history={history}
        customSeries={keepsakeState?.customSeries}
        initialMode={keepsakeState?.mode ?? 'single'}
        defaultThemeId={activeThemeId}
        onClose={() => setKeepsakeState(null)}
      />

      <ResetAllConfirmDialog
        isOpen={isResetDialogOpen}
        onCancel={() => setIsResetDialogOpen(false)}
        onConfirm={handleConfirmResetAll}
      />

      <ResetInterludeOverlay
        phase={resetAnimState}
        interludeStage={resetInterludeStage}
        snapshot={resetBurnSnapshot}
        burnSeed={resetBurnSeed}
        isDarkTheme={isDarkMode}
        backdropColor={BOOK_THEME_MAP[activeThemeId].bg}
        cycleNumber={cycleNumber}
        endingCycleStartedAt={endingCycleStartedAt}
        nextCycleStartedAt={nextCycleStartedAt}
        calendarFormat={calendarFormat}
        reducedMotion={reducedMotion}
        updateStatusText={resetUpdateText}
        onBurnComplete={handleResetBurnFinished}
      />

      {copiedToast ? (
        <div
          key={copiedToast.tick}
          role="status"
          aria-live="polite"
          data-testid="copy-feedback-toast"
          className="copy-toast-enter pointer-events-none fixed bottom-6 left-1/2 z-[80] inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#8d6833]/35 bg-[#f7f2e8]/95 px-4 py-2 text-xs font-medium tracking-[0.08em] text-[#2c5c39] shadow-[0_10px_28px_rgba(0,0,0,0.22)] dark:border-[#d7b982]/32 dark:bg-[#141a26]/95 dark:text-[#98d8a6] dark:shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
        >
          <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.6]" aria-hidden="true" />
          <span>{copiedToast.message}</span>
        </div>
      ) : null}

      <ArchivalTooltipHost />
    </div>
  );
}
