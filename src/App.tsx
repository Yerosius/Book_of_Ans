import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CandleLighting } from './components/CandleLighting';
import { InteractiveBook } from './components/InteractiveBook';
import { KeepsakeDialog } from './components/KeepsakeDialog';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ORACLE_ANSWERS } from './data/answers';
import type {
  BookPhase,
  ChapterId,
  ReadingRecord,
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
  buildPageShareUrl,
  buildShareText,
  computePatinaLevel,
  createReadingRecord,
  loadHistoryFromStorage,
  loadUsageCountFromStorage,
  MAX_HISTORY_RECORDS,
  pickOracleAnswer,
  saveHistoryToStorage,
  saveUsageCountToStorage,
  validateQuestion,
} from './utils/oracle';
import { pickMatchingPlateIndex } from './utils/plates';
import {
  playBookmarkSound,
  playLeatherCoverCloseSound,
  playLeatherCoverOpenSound,
  playPageFlipSound,
  playPaperBurnSound,
} from './utils/sound';
import { startPianoMusic, stopPianoMusic } from './utils/pianoMusic';

const DESK_BACKDROP_SRC = './src/assets/images/desk_overhead_walnut_1798561316141.avif';
const SOUND_PREF_KEY = 'book_of_answers_sound_v1';
const MUSIC_PREF_KEY = 'book_of_answers_music_v1';
const THEME_PREF_KEY = 'book_of_answers_theme_v1';

function isValidThemePreference(val: string | null): val is ThemePreference {
  return val === 'auto' || val === 'light' || val === 'dark';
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
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [keepsakeRecord, setKeepsakeRecord] = useState<ReadingRecord | null>(null);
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

  const [systemIsDark, setSystemIsDark] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const isDarkMode = themePreference === 'auto' ? systemIsDark : themePreference === 'dark';

  const deskStageRef = useRef<HTMLDivElement>(null);
  const phaseTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const linkCopyTimerRef = useRef<number | null>(null);

  const clearPhaseTimer = useCallback(() => {
    if (phaseTimerRef.current !== null) {
      window.clearTimeout(phaseTimerRef.current);
      phaseTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearPhaseTimer();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (linkCopyTimerRef.current !== null) {
        window.clearTimeout(linkCopyTimerRef.current);
      }
    };
  }, [clearPhaseTimer]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemIsDark(mq.matches);
    const handler = (event: MediaQueryListEvent) => setSystemIsDark(event.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    document.documentElement.style.colorScheme = isDarkMode ? 'dark' : 'light';
  }, [isDarkMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_PREF_KEY, themePreference);
    } catch {
      // Ignore storage failures
    }
  }, [themePreference]);

  useEffect(() => {
    saveHistoryToStorage(window.localStorage, history);
  }, [history]);

  useEffect(() => {
    saveUsageCountToStorage(window.localStorage, usageCount);
  }, [usageCount]);

  // Hydrate deep-linked ?page=<num> once on initial mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const raw = new URLSearchParams(window.location.search).get('page');
    if (!raw) return;
    const parsedPage = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsedPage)) return;
    const matchedAnswer = ORACLE_ANSWERS.find((item) => item.page === parsedPage);
    if (!matchedAnswer) return;
    const existing = history.find((item) => item.page === parsedPage);
    const displayRecord =
      existing ??
      createReadingRecord(
        matchedAnswer,
        '同阅此页',
        false,
        Date.now(),
        pickMatchingPlateIndex(matchedAnswer),
      );
    setCurrentRecord(displayRecord);
    setSpreadKind('answer');
    setVirtualPage(matchedAnswer.page);
    setFromPage(matchedAnswer.page);
    setToPage(matchedAnswer.page);
    setPhase('open');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep ?page=<num> in sync gently when viewing an answer or closing the book
  useEffect(() => {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const url = new URL(window.location.href);
    if (phase === 'open' && spreadKind === 'answer' && currentRecord) {
      if (url.searchParams.get('page') !== String(currentRecord.page)) {
        url.searchParams.set('page', String(currentRecord.page));
        window.history.replaceState(null, '', url.toString());
      }
    } else if (phase === 'closed' && url.searchParams.has('page')) {
      url.searchParams.delete('page');
      window.history.replaceState(null, '', url.toString());
    }
  }, [phase, spreadKind, currentRecord]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SOUND_PREF_KEY, String(soundEnabled));
    } catch {
      // Ignore storage failures
    }
  }, [soundEnabled]);

  useEffect(() => {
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

      const reduceMotion =
        typeof window !== 'undefined' &&
        Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

      if (reduceMotion) {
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
    [clearPhaseTimer, soundEnabled, virtualPage],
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

    const reduceMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (reduceMotion) {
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
  }, [announce, clearPhaseTimer, currentRecord, soundEnabled, virtualPage]);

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

  const handleUpdateNote = useCallback(
    (id: string, note: string) => {
      const cleaned = note.trim();
      const nextTimestamp = cleaned ? Date.now() : undefined;
      const applyNote = (item: ReadingRecord): ReadingRecord =>
        item.id === id
          ? { ...item, note: cleaned, noteUpdatedAt: nextTimestamp }
          : item;
      setHistory((prev) => prev.map(applyNote));
      setCurrentRecord((prev) => (prev ? applyNote(prev) : prev));
      setKeepsakeRecord((prev) => (prev ? applyNote(prev) : prev));
      announce(cleaned ? '批注已保存' : '批注已清除');
    },
    [announce],
  );

  // Keyboard navigation: Esc closes book, ArrowRight flips again, ArrowLeft visits previous record
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (keepsakeRecord !== null) return;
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
    keepsakeRecord,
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

    setHistory((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, isFavorite: !item.isFavorite } : item,
      ),
    );
    setCurrentRecord((prev) =>
      prev && prev.id === id ? { ...prev, isFavorite: !prev.isFavorite } : prev,
    );
    setKeepsakeRecord((prev) =>
      prev && prev.id === id ? { ...prev, isFavorite: !prev.isFavorite } : prev,
    );
    announce(nextIsFavorite ? '已加上书签' : '已移出书签');
  };

  const handleDeleteRecord = (id: string) => {
    if (soundEnabled) {
      playPaperBurnSound(2150, false);
    }
    setHistory((prev) => prev.filter((item) => item.id !== id));
    if (currentRecord?.id === id) {
      setCurrentRecord(null);
    }
    if (keepsakeRecord?.id === id) {
      setKeepsakeRecord(null);
    }
    announce('已删除该条记录');
  };

  const handleClearAllHistory = () => {
    if (soundEnabled) {
      playPaperBurnSound(2350, true);
    }
    setHistory([]);
    setCurrentRecord(null);
    setKeepsakeRecord(null);
    announce('已清空所有记录');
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

  const handleCopyRecord = async (record: ReadingRecord) => {
    await writeClipboardText(buildShareText(record));
    setCopiedId(record.id);
    announce('答复文字已复制');
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedId(null);
    }, 2200);
  };

  const handleCopyShareLink = async (record: ReadingRecord) => {
    const shareUrl = buildPageShareUrl(window.location.href, record.page);
    await writeClipboardText(shareUrl);
    setCopiedLinkId(record.id);
    announce('分享链接已复制');
    if (linkCopyTimerRef.current !== null) {
      window.clearTimeout(linkCopyTimerRef.current);
    }
    linkCopyTimerRef.current = window.setTimeout(() => {
      setCopiedLinkId(null);
    }, 2200);
  };

  return (
    <div
      ref={deskStageRef}
      className="relative flex min-h-[100dvh] w-full items-center justify-center overflow-hidden bg-[#140d08] text-[#f0e9dd]"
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

      {/* Blurred overhead walnut reading table with nocturnal vignette */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <img
          src={DESK_BACKDROP_SRC}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full scale-[1.06] object-cover opacity-90 blur-[7px]"
        />
        <div className="desk-ambient-halo absolute inset-0" />
      </div>

      {/* Off-screen upper-left candlelight background wash & dynamic shadow projection */}
      <CandleLighting stageRef={deskStageRef} />

      <PWAInstallButton variant="corner" />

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
          soundEnabled={soundEnabled}
          musicEnabled={musicEnabled}
          themePreference={themePreference}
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
          onUpdateNote={handleUpdateNote}
          onClearChapter={() => setSelectedChapter(null)}
          onOpenSpread={handleOpenSpread}
          onCloseBook={handleCloseBook}
          onDrawFromChapter={handleDrawFromChapter}
          onReopenRecord={handleReopenRecord}
          onToggleFavorite={handleToggleFavorite}
          onOpenKeepsake={setKeepsakeRecord}
          onDeleteRecord={handleDeleteRecord}
          onClearAllHistory={handleClearAllHistory}
          onToggleSound={() => setSoundEnabled((prev) => !prev)}
          onToggleMusic={() => setMusicEnabled((prev) => !prev)}
          onChangeTheme={setThemePreference}
        />
      </main>

      <KeepsakeDialog
        record={keepsakeRecord}
        isDarkMode={isDarkMode}
        isCopied={keepsakeRecord !== null && copiedId === keepsakeRecord.id}
        isLinkCopied={keepsakeRecord !== null && copiedLinkId === keepsakeRecord.id}
        onCopy={handleCopyRecord}
        onCopyLink={handleCopyShareLink}
        onClose={() => setKeepsakeRecord(null)}
      />
    </div>
  );
}
