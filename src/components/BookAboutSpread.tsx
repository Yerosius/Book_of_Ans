import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  Flame,
  Monitor,
  Moon,
  Music,
  RefreshCw,
  RotateCcw,
  Sun,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ORACLE_ANSWERS } from '../data/answers';
import { OMEN_CATALOG_GROUPS } from '../data/omenCatalog';
import type {
  BookThemeId,
  DarkThemeId,
  LightThemeId,
  ReducedMotionPreference,
  ScriptPreference,
  ThemePreference,
} from '../types/oracle';
import type { BackupScope } from '../utils/backup';
import {
  toChineseUppercaseNumber,
  type CalendarDateFormat,
} from '../utils/oracle';
import {
  formatVersionTooltipText,
  getRunningAppVersion,
  type AppUpdateStatus,
  type AppVersionInfo,
} from '../utils/appVersion';
import { BOOK_PLATES } from '../utils/plates';
import { BOOK_THEME_MAP, BOOK_THEMES, type BookThemeSpec } from '../utils/themes';
import { PWAInstallButton } from './PWAInstallButton';

interface BookAboutSpreadProps {
  isPortrait?: boolean;
  soundEnabled: boolean;
  musicEnabled: boolean;
  themePreference: ThemePreference;
  lightThemeId: LightThemeId;
  darkThemeId: DarkThemeId;
  activeThemeId: BookThemeId;
  reducedMotion: boolean;
  reducedMotionPreference?: ReducedMotionPreference;
  calendarFormat?: CalendarDateFormat;
  scriptPreference?: ScriptPreference;
  onToggleSound: () => void;
  onToggleMusic: () => void;
  onChangeTheme: (pref: ThemePreference) => void;
  onSelectThemePalette: (themeId: BookThemeId) => void;
  onToggleReducedMotion: () => void;
  onChangeReducedMotionPreference?: (pref: ReducedMotionPreference) => void;
  onChangeCalendarFormat?: (format: CalendarDateFormat) => void;
  onChangeScriptPreference?: (pref: ScriptPreference) => void;
  recordCount?: number;
  bookmarkCount?: number;
  hasMoreRecords?: boolean;
  onEnsureAllRecordsLoaded?: () => Promise<unknown>;
  onExportBackup?: (
    scope: BackupScope,
  ) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  onImportBackup?: (file: File, scope: BackupScope) => Promise<{ ok: boolean; message: string }>;
  onForceClearCache?: () => Promise<{ ok: boolean; message: string }>;
  onRequestResetAll?: () => void;
  localVersion?: AppVersionInfo;
  remoteVersion?: AppVersionInfo | null;
  updateStatus?: AppUpdateStatus;
  onCheckOrApplyUpdate?: () => void;
}

const THEME_OPTIONS: Array<{ id: ThemePreference; label: string; Icon: typeof Monitor }> = [
  { id: 'auto', label: '自动', Icon: Monitor },
  { id: 'light', label: '浅色', Icon: Sun },
  { id: 'dark', label: '深色', Icon: Moon },
];

const CALENDAR_OPTIONS: Array<{ id: CalendarDateFormat; label: string }> = [
  { id: 'ganzhi', label: '干支纪年' },
  { id: 'gregorian', label: '公元纪年' },
];

const SCRIPT_OPTIONS: Array<{ id: ScriptPreference; label: string; noConvert?: boolean }> = [
  { id: 'auto', label: '自动' },
  { id: 'zh-hans', label: '简体中文', noConvert: true },
  { id: 'zh-hant', label: '繁體中文', noConvert: true },
];

const REDUCED_MOTION_OPTIONS: Array<{ id: ReducedMotionPreference; label: string }> = [
  { id: 'auto', label: '自动' },
  { id: 'reduce', label: '开启' },
  { id: 'no-preference', label: '关闭' },
];

const LIGHT_THEMES = BOOK_THEMES.filter((t) => t.isLight);
const DARK_THEMES = BOOK_THEMES.filter((t) => !t.isLight);

type OpenThemeMenu = 'light' | 'dark' | null;
type OpenSettingMenu = 'calendar' | 'script' | 'motion' | null;

export function BookAboutSpread({
  isPortrait = false,
  soundEnabled,
  musicEnabled,
  themePreference,
  lightThemeId,
  darkThemeId,
  activeThemeId,
  reducedMotion,
  reducedMotionPreference = 'auto',
  calendarFormat = 'ganzhi',
  scriptPreference = 'auto',
  onToggleSound,
  onToggleMusic,
  onChangeTheme,
  onSelectThemePalette,
  onToggleReducedMotion,
  onChangeReducedMotionPreference,
  onChangeCalendarFormat,
  onChangeScriptPreference,
  recordCount = 0,
  bookmarkCount = 0,
  hasMoreRecords = false,
  onEnsureAllRecordsLoaded,
  onExportBackup,
  onImportBackup,
  onForceClearCache,
  onRequestResetAll,
  localVersion,
  remoteVersion = null,
  updateStatus = 'idle',
  onCheckOrApplyUpdate,
}: BookAboutSpreadProps) {
  const [leftTab, setLeftTab] = useState<'colophon' | 'catalog'>('colophon');
  const [openMenu, setOpenMenu] = useState<OpenThemeMenu>(null);
  const [openSettingMenu, setOpenSettingMenu] = useState<OpenSettingMenu>(null);
  const [backupScope, setBackupScope] = useState<BackupScope>('all');
  const [backupStatus, setBackupStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [isImportingBackup, setIsImportingBackup] = useState(false);
  const [isClearingCache, setIsClearingCache] = useState(false);
  const [cacheStatus, setCacheStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const themeGroupRef = useRef<HTMLDivElement>(null);
  const calendarMenuWrapRef = useRef<HTMLDivElement>(null);
  const scriptMenuWrapRef = useRef<HTMLDivElement>(null);
  const motionMenuWrapRef = useRef<HTMLDivElement>(null);
  const lightTriggerRef = useRef<HTMLButtonElement>(null);
  const darkTriggerRef = useRef<HTMLButtonElement>(null);
  const lightMenuRef = useRef<HTMLDivElement>(null);
  const darkMenuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const backupStatusTimerRef = useRef<number | null>(null);
  const cacheStatusTimerRef = useRef<number | null>(null);

  const lightTheme = BOOK_THEME_MAP[lightThemeId];
  const darkTheme = BOOK_THEME_MAP[darkThemeId];

  useEffect(() => {
    return () => {
      if (backupStatusTimerRef.current !== null) {
        window.clearTimeout(backupStatusTimerRef.current);
      }
    };
  }, []);

  const showBackupStatus = (status: { ok: boolean; message: string }) => {
    setBackupStatus(status);
    if (backupStatusTimerRef.current !== null) {
      window.clearTimeout(backupStatusTimerRef.current);
    }
    backupStatusTimerRef.current = window.setTimeout(() => {
      backupStatusTimerRef.current = null;
      setBackupStatus(null);
    }, 4500);
  };

  const handleExportClick = async () => {
    if (!onExportBackup || isExportingBackup) return;
    setIsExportingBackup(true);
    try {
      const result = await onExportBackup(backupScope);
      showBackupStatus(result);
    } finally {
      setIsExportingBackup(false);
    }
  };

  const handleImportFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !onImportBackup) return;
    setIsImportingBackup(true);
    try {
      const result = await onImportBackup(file, backupScope);
      showBackupStatus(result);
    } finally {
      setIsImportingBackup(false);
    }
  };

  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        themeGroupRef.current &&
        event.target instanceof Node &&
        !themeGroupRef.current.contains(event.target)
      ) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        const closing = openMenu;
        setOpenMenu(null);
        (closing === 'light' ? lightTriggerRef : darkTriggerRef).current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  useEffect(() => {
    if (!openSettingMenu) return;
    const activeWrap =
      openSettingMenu === 'calendar'
        ? calendarMenuWrapRef
        : openSettingMenu === 'script'
          ? scriptMenuWrapRef
          : motionMenuWrapRef;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        activeWrap.current &&
        event.target instanceof Node &&
        !activeWrap.current.contains(event.target)
      ) {
        setOpenSettingMenu(null);
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpenSettingMenu(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openSettingMenu]);

  useEffect(() => {
    if (!openMenu) return;
    const menuEl = openMenu === 'light' ? lightMenuRef.current : darkMenuRef.current;
    const currentItem =
      menuEl?.querySelector<HTMLButtonElement>('[role="menuitemradio"][aria-checked="true"]') ??
      menuEl?.querySelector<HTMLButtonElement>('[role="menuitemradio"]');
    currentItem?.focus();
  }, [openMenu]);

  const handleToggleMenu = (menu: 'light' | 'dark') => {
    setOpenMenu((prev) => (prev === menu ? null : menu));
  };

  const handleTriggerKeyDown = (menu: 'light' | 'dark', event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpenMenu(menu);
    }
  };

  const handleMenuKeyDown = (menu: 'light' | 'dark', event: KeyboardEvent<HTMLDivElement>) => {
    const menuEl = menu === 'light' ? lightMenuRef.current : darkMenuRef.current;
    if (!menuEl) return;
    const items = Array.from(menuEl.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'));
    if (items.length === 0) return;
    const activeIndex = items.indexOf(document.activeElement as HTMLButtonElement);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(activeIndex + 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(activeIndex - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      setOpenMenu(null);
    }
  };

  const handlePickPalette = (theme: BookThemeSpec) => {
    onSelectThemePalette(theme.id);
    onChangeTheme(theme.isLight ? 'light' : 'dark');
    setOpenMenu(null);
    (theme.isLight ? lightTriggerRef : darkTriggerRef).current?.focus();
  };

  const renderPaletteMenu = (menu: 'light' | 'dark', items: BookThemeSpec[]) => {
    const selectedId = menu === 'light' ? lightThemeId : darkThemeId;
    const menuId = menu === 'light' ? 'theme-menu-light' : 'theme-menu-dark';
    const menuLabel = menu === 'light' ? '选择浅色主题' : '选择深色主题';
    const alignClass = menu === 'light' ? 'left-0 sm:left-1/2 sm:-translate-x-1/2' : 'right-0';

    return (
      <div
        ref={menu === 'light' ? lightMenuRef : darkMenuRef}
        id={menuId}
        role="menu"
        aria-label={menuLabel}
        data-testid={`theme-dropdown-${menu}`}
        onKeyDown={(e) => handleMenuKeyDown(menu, e)}
        className={`theme-dropdown-panel absolute top-full z-30 mt-1.5 min-w-[144px] rounded-xl border p-1.5 ${alignClass} [@media(max-height:540px)]:min-w-[132px] [@media(max-height:540px)]:p-1`}
      >
        {items.map((theme) => {
          const isSelected = selectedId === theme.id;
          const isCurrent = activeThemeId === theme.id;
          return (
            <button
              key={theme.id}
              type="button"
              role="menuitemradio"
              aria-checked={isSelected}
              data-testid={`theme-palette-${theme.id}`}
              data-current={isCurrent ? 'true' : 'false'}
              onClick={() => handlePickPalette(theme)}
              className="theme-dropdown-item flex min-h-[34px] w-full cursor-pointer items-center justify-between gap-2.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:min-h-[29px] [@media(max-height:540px)]:px-2 [@media(max-height:540px)]:py-1 [@media(max-height:540px)]:text-[11px]"
            >
              <span className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  style={{
                    backgroundColor: theme.swatch,
                    borderColor: theme.frame,
                  }}
                  className="h-3.5 w-3.5 shrink-0 rounded-full border-[1.5px] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08)]"
                />
                <span>{theme.label}</span>
              </span>
              {isSelected ? (
                <Check
                  className="h-3.5 w-3.5 shrink-0 text-[#8d6833] dark:text-[#d7b982]"
                  aria-hidden="true"
                />
              ) : (
                <span className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="contents">
      {/* LEFT PAGE: Colophon / Pure-taxonomy Omen Catalog */}
      <section
        aria-label="关于左页"
        className="paper-page-left book-page-pad flex h-full min-h-0 flex-1 flex-col justify-between overflow-clip rounded-l-[12px] text-[#231d17] dark:text-[#ece6d9]"
      >
        <div className="book-bar-top flex shrink-0 items-center justify-between border-b border-[#231d17]/10 text-xs text-[#5c5043] dark:border-[#d7b982]/14 dark:text-[#98a2b4]">
          <span className="tracking-widest">
            {leftTab === 'colophon' ? '关于此書' : '意象图录'}
          </span>
          <div role="tablist" aria-label="关于页切换" className="flex items-center gap-2.5">
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === 'colophon'}
              onClick={() => setLeftTab('colophon')}
              className={`cursor-pointer rounded px-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:focus-visible:ring-[#d7b982] ${
                leftTab === 'colophon'
                  ? 'font-medium text-[#735222] dark:text-[#d7b982]'
                  : 'text-[#5c5043] hover:text-[#231d17] dark:text-[#98a2b4] dark:hover:text-[#f2ede2]'
              }`}
            >
              著作权与隐私
            </button>
            <span aria-hidden="true" className="opacity-35">/</span>
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === 'catalog'}
              onClick={() => setLeftTab('catalog')}
              className={`cursor-pointer rounded px-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:focus-visible:ring-[#d7b982] ${
                leftTab === 'catalog'
                  ? 'font-medium text-[#735222] dark:text-[#d7b982]'
                  : 'text-[#5c5043] hover:text-[#231d17] dark:text-[#98a2b4] dark:hover:text-[#f2ede2]'
              }`}
            >
              图录
            </button>
          </div>
        </div>

        {leftTab === 'colophon' ? (
          <div className="paper-scroll my-2 flex min-h-0 flex-1 flex-col overflow-y-auto pr-1 text-[13px] leading-[1.65] text-[#3a332a] dark:text-[#cfd5e0] [@media(max-height:540px)]:my-1.5 [@media(max-height:540px)]:text-xs [@media(max-height:540px)]:leading-relaxed">
            <div className="my-auto w-full space-y-2.5 [@media(max-height:540px)]:space-y-1.5">
              <h2 className="font-oracle text-2xl font-semibold tracking-wider text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-lg">
                答案之書
              </h2>
              <p>
                内页收录卡罗尔·博尔特《解答之書》共{' '}
                <span className="font-medium text-[#231d17] dark:text-[#f2ede2]">
                  {toChineseUppercaseNumber(ORACLE_ANSWERS.length)}
                </span>{' '}
                则答复，每则均附英文原版（<em className="font-engraved-italic tracking-wide">The Book of Answers</em>）对应页原文；按主题重编陆卷，页码与原书对应；每次翻页皆为独立随机抽取，如实还原实体书翻阅之感。
              </p>
              <p>
                在封面写下心中所问或直接点{isPortrait ? '下方' : '右侧'}书签「翻开」见答；内页亦可点「再问壹题」合卷重问，或点「再翻壹页」续占此问。
              </p>
              <div className="space-y-1.5 border-t border-[#231d17]/10 pt-2 text-[11.5px] leading-[1.58] text-[#5c5043] dark:border-[#d7b982]/14 dark:text-[#98a2b4] [@media(max-height:540px)]:space-y-1 [@media(max-height:540px)]:pt-1.5 [@media(max-height:540px)]:text-[11px]">
                <p>
                  <span className="font-medium text-[#3a332a] dark:text-[#cfd5e0]">著作权与许可：</span>
                  原著《解答之書》（<em className="font-engraved-italic tracking-wide">The Book of Answers</em>）著作权归原作者卡罗尔·博尔特（Carol Bolt）及原出版方所有，本页内容仅作个人研习与灵感启发，禁止用于任何商业用途；本项目源代码遵循{' '}
                  <a
                    href="https://github.com/Yerosius/Book_of_Ans/blob/main/LICENSE"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-[#735222]/40 underline-offset-2 transition-colors hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:decoration-[#d7b982]/40 dark:hover:text-[#f2ede2] dark:focus-visible:ring-[#d7b982]"
                  >
                    MIT 协议
                  </a>
                  （不含原书正文与图像资源）。若有著作权问题或权利主张，请联系
                  <a
                    href="https://github.com/Yerosius/Book_of_Ans/issues"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-[#735222]/40 underline-offset-2 transition-colors hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:decoration-[#d7b982]/40 dark:hover:text-[#f2ede2] dark:focus-visible:ring-[#d7b982]"
                  >
                    本项目作者
                  </a>
                  。
                </p>
                <p>
                  <span className="font-medium text-[#3a332a] dark:text-[#cfd5e0]">免责声明：</span>
                  本书内容为随机抽取，仅供参考，不构成医疗、心理、法律、财务或其他任何专业建议；如遇重要抉择或困扰，请咨询相关领域专业人士。
                </p>
                <p>
                  <span className="font-medium text-[#3a332a] dark:text-[#cfd5e0]">隐私政策：</span>
                  纯前端离线运行，不设账号、Cookie 或第三方追踪；字体与资源全部本地自托管，不向外部字体服务器发送请求或暴露 IP（符合欧盟 GDPR 原则）。提问记录、书签与批注仅保存在当前浏览器本地，可随时删除或清空。
                </p>
                <p>
                  <span className="font-medium text-[#3a332a] dark:text-[#cfd5e0]">无障碍：</span>
                  参照欧盟 EAA / EN 301 549 与 WCAG 2.1 AA 适配键盘、读屏与减弱动态效果；竖屏单页平移并配底部切换。详见{' '}
                  <a
                    href="https://github.com/Yerosius/Book_of_Ans/blob/main/ACCESSIBILITY.md"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-[#735222]/40 underline-offset-2 transition-colors hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:decoration-[#d7b982]/40 dark:hover:text-[#f2ede2] dark:focus-visible:ring-[#d7b982]"
                  >
                    无障碍声明
                  </a>
                  。
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div
            data-testid="omen-catalog"
            className="paper-scroll my-2.5 flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto pr-1.5 text-left [@media(max-height:540px)]:my-1.5 [@media(max-height:540px)]:gap-2.5"
          >
            {OMEN_CATALOG_GROUPS.map((group) => (
              <div key={group.id} className="space-y-1">
                <p className="flex items-baseline justify-between border-b border-[#231d17]/10 pb-0.5 text-[11px] tracking-[0.16em] text-[#735222] dark:border-[#d7b982]/14 dark:text-[#d7b982]">
                  <span>{group.title}</span>
                  <span className="opacity-85">{toChineseUppercaseNumber(group.items.length)}</span>
                </p>
                <p className="font-oracle text-[12px] leading-[1.85] tracking-wider text-[#3e352b] dark:text-[#cfd5e0] [@media(max-height:540px)]:text-[11px]">
                  {group.items.join(' · ')}
                </p>
              </div>
            ))}
            <div className="space-y-1 pt-1">
              <p className="flex items-baseline justify-between border-b border-[#231d17]/10 pb-0.5 text-[11px] tracking-[0.16em] text-[#735222] dark:border-[#d7b982]/14 dark:text-[#d7b982]">
                <span>铜版图目</span>
                <span className="opacity-85">{toChineseUppercaseNumber(BOOK_PLATES.length)}</span>
              </p>
              <p className="font-oracle text-[12px] leading-[1.85] tracking-wider text-[#5b4d3e] dark:text-[#aeb8ca] [@media(max-height:540px)]:text-[11px]">
                {BOOK_PLATES.map((p) => p.title).join(' · ')}
              </p>
            </div>
          </div>
        )}

        <div className="book-bar-bottom flex shrink-0 items-center justify-between border-t border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#8993a6]">
          <div className="flex items-center gap-2">
            <span className="tracking-wider opacity-80">答案之書</span>
            <a
              href="https://github.com/Yerosius/Book_of_Ans"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="访问 GitHub 仓库"
              data-tooltip="GitHub"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#8d6833]/25 bg-[#fbf7ee]/70 text-[#5a4b38] transition-colors hover:border-[#8d6833]/60 hover:bg-[#efe0be] hover:text-[#3b270e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:border-[#d7b982]/22 dark:bg-transparent dark:text-[#c5cddb] dark:hover:border-[#d7b982]/60 dark:hover:bg-[#d7b982]/15 dark:hover:text-[#f2ede2]"
            >
              <svg
                viewBox="0 0 24 24"
                fill="currentColor"
                className="h-3.5 w-3.5"
                aria-hidden="true"
              >
                <path d="M12 0.297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
              </svg>
            </a>
            {(() => {
              const resolvedLocal = localVersion ?? getRunningAppVersion();
              const versionTooltip = formatVersionTooltipText(
                resolvedLocal,
                remoteVersion,
                updateStatus,
              );
              const isChecking = updateStatus === 'checking';
              const hasUpdate = updateStatus === 'update-available';
              return (
                <div className="inline-flex items-center gap-1">
                  <span
                    data-testid="app-version-label"
                    data-tooltip={versionTooltip}
                    className="cursor-default whitespace-nowrap text-[11px] tabular-nums tracking-[0.04em] opacity-75 transition-opacity hover:opacity-100"
                  >
                    v{resolvedLocal.version}
                  </span>
                  {onCheckOrApplyUpdate ? (
                    <button
                      type="button"
                      data-testid="app-version-refresh-btn"
                      aria-label={hasUpdate ? '更新至最新版本' : '检查版本更新'}
                      data-tooltip={hasUpdate ? '点击更新至最新版本' : versionTooltip}
                      disabled={isChecking}
                      onClick={onCheckOrApplyUpdate}
                      className={`relative inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:opacity-60 dark:focus-visible:ring-[#d7b982] ${
                        hasUpdate
                          ? 'border-[#b58c4c]/65 bg-[#c29b5f]/18 text-[#735222] hover:bg-[#c29b5f]/28 dark:border-[#d7b982]/60 dark:bg-[#d7b982]/16 dark:text-[#efd5a1] dark:hover:bg-[#d7b982]/26'
                          : 'border-[#8d6833]/20 text-[#6a5e50] hover:border-[#8d6833]/50 hover:bg-[#efe0be]/70 hover:text-[#3b270e] dark:border-[#d7b982]/18 dark:text-[#98a2b4] dark:hover:border-[#d7b982]/48 dark:hover:bg-[#d7b982]/12 dark:hover:text-[#f2ede2]'
                      }`}
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${isChecking ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      {hasUpdate ? (
                        <span
                          aria-hidden="true"
                          className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-[#b86d24] dark:bg-[#f0c06c]"
                        />
                      ) : null}
                    </button>
                  ) : null}
                </div>
              );
            })()}
          </div>
          <span>跋 · 壹</span>
        </div>
      </section>

      {/* RIGHT PAGE: Reading Preferences (Theme, Flip Sound, Background Music) */}
      <section
        aria-label="设置右页"
        className="paper-page-right book-page-pad flex h-full min-h-0 flex-1 flex-col justify-between overflow-clip rounded-r-[12px] text-[#231d17] dark:text-[#ece6d9]"
      >
        <div className="book-bar-top flex shrink-0 items-center justify-between border-b border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#98a2b4]">
          <span className="tracking-widest">阅读设置</span>
          <span className="text-[#8d6833] dark:text-[#d7b982]">偏好</span>
        </div>

        <div className="paper-scroll my-2 flex min-h-0 flex-1 flex-col overflow-y-auto pr-1 [@media(max-height:540px)]:my-1">
          <div className="my-auto w-full space-y-4 [@media(max-height:540px)]:space-y-2.5">
          {/* Theme Mode: Auto + custom dropdown menus for Light & Dark palettes */}
          <div
            ref={themeGroupRef}
            className={`relative space-y-2.5 border-b border-[#231d17]/10 pb-4 dark:border-[#d7b982]/14 [@media(max-height:540px)]:space-y-1.5 [@media(max-height:540px)]:pb-2.5 ${
              openMenu ? 'z-20' : ''
            }`}
          >
            <p className="text-sm font-medium text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-xs">
              外观主题
            </p>
            <div
              role="group"
              aria-label="选择外观模式"
              className="grid grid-cols-3 gap-2 [@media(max-height:540px)]:gap-1.5"
            >
              {THEME_OPTIONS.map(({ id, label, Icon }) => {
                const isActive = themePreference === id;
                const baseBtnClass = `inline-flex min-h-[38px] w-full cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-2 text-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:min-h-[30px] [@media(max-height:540px)]:gap-1 [@media(max-height:540px)]:px-1.5 [@media(max-height:540px)]:text-[11px] ${
                  isActive
                    ? 'archival-btn-active font-medium'
                    : 'archival-btn-surface'
                }`;

                if (id === 'auto') {
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setOpenMenu(null);
                        onChangeTheme('auto');
                      }}
                      className={baseBtnClass}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                }

                const isMenuOpen = openMenu === id;
                const activePalette = id === 'light' ? lightTheme : darkTheme;

                return (
                  <div key={id} className="relative">
                    <button
                      ref={id === 'light' ? lightTriggerRef : darkTriggerRef}
                      type="button"
                      data-testid={`theme-trigger-${id}`}
                      data-active={isActive ? 'true' : 'false'}
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpen}
                      aria-controls={id === 'light' ? 'theme-menu-light' : 'theme-menu-dark'}
                      aria-label={`${label}主题，当前${activePalette.label}`}
                      onClick={() => handleToggleMenu(id)}
                      onKeyDown={(e) => handleTriggerKeyDown(id, e)}
                      className={baseBtnClass}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                      <ChevronDown
                        className={`h-3 w-3 shrink-0 opacity-75 transition-transform duration-150 ${
                          isMenuOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {isMenuOpen
                      ? renderPaletteMenu(id, id === 'light' ? LIGHT_THEMES : DARK_THEMES)
                      : null}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Sound effects & looping piano music */}
          <div className="space-y-2.5 border-b border-[#231d17]/10 pb-4 dark:border-[#d7b982]/14 [@media(max-height:540px)]:space-y-1.5 [@media(max-height:540px)]:pb-2.5">
            <p className="text-sm font-medium text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-xs">
              声音与伴奏
            </p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onToggleSound}
                aria-pressed={soundEnabled}
                className={`flex min-h-[38px] cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left text-xs transition-all [@media(max-height:540px)]:min-h-[30px] [@media(max-height:540px)]:py-1 [@media(max-height:540px)]:text-[11px] ${
                  soundEnabled ? 'archival-chip-active font-medium' : 'archival-btn-surface'
                }`}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  {soundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>音效</span>
                </span>
                <span className="text-[11px] opacity-80">{soundEnabled ? '开' : '关'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleMusic}
                aria-pressed={musicEnabled}
                className={`flex min-h-[38px] cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-left text-xs transition-all [@media(max-height:540px)]:min-h-[30px] [@media(max-height:540px)]:py-1 [@media(max-height:540px)]:text-[11px] ${
                  musicEnabled ? 'archival-chip-active font-medium' : 'archival-btn-surface'
                }`}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <Music className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>背景乐</span>
                </span>
                <span className="text-[11px] opacity-80">{musicEnabled ? '开' : '关'}</span>
              </button>
            </div>
          </div>

          {/* Calendar format & display script */}
          <div
            className={`relative space-y-2.5 border-b border-[#231d17]/10 pb-4 dark:border-[#d7b982]/14 [@media(max-height:540px)]:space-y-1.5 [@media(max-height:540px)]:pb-2.5 ${
              openSettingMenu === 'calendar' || openSettingMenu === 'script' ? 'z-20' : ''
            }`}
          >
            <p className="text-sm font-medium text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-xs">
              历法与语言
            </p>
            <div className="space-y-2 [@media(max-height:540px)]:space-y-1.5">
              {/* Default Calendar Format Row */}
              <div
                className={`flex items-center justify-between gap-3 rounded-xl border border-[#8d6833]/20 bg-[#fbf7ee]/55 px-3 py-2 dark:border-[#d7b982]/18 dark:bg-transparent [@media(max-height:540px)]:py-1.5 ${
                  openSettingMenu === 'calendar' ? 'relative z-20' : ''
                }`}
              >
                <p className="text-xs font-medium text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-[11px]">
                  默认纪年法
                </p>
                <div ref={calendarMenuWrapRef} className="relative shrink-0">
                  <button
                    type="button"
                    data-testid="calendar-format-trigger"
                    aria-haspopup="menu"
                    aria-expanded={openSettingMenu === 'calendar'}
                    aria-label="默认纪年法"
                    onClick={() => {
                      setOpenMenu(null);
                      setOpenSettingMenu((prev) => (prev === 'calendar' ? null : 'calendar'));
                    }}
                    className="archival-btn-surface inline-flex min-w-[104px] cursor-pointer items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
                  >
                    <span className="truncate font-medium">
                      {CALENDAR_OPTIONS.find((opt) => opt.id === calendarFormat)?.label ?? '干支纪年'}
                    </span>
                    <ChevronDown
                      className={`h-3 w-3 shrink-0 opacity-75 transition-transform duration-150 ${
                        openSettingMenu === 'calendar' ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {openSettingMenu === 'calendar' ? (
                    <div
                      role="menu"
                      aria-label="选择默认纪年法"
                      data-testid="calendar-format-menu"
                      className="theme-dropdown-panel absolute top-full right-0 z-30 mt-1.5 min-w-[116px] rounded-xl border p-1.5"
                    >
                      {CALENDAR_OPTIONS.map((opt) => {
                        const isSelected = calendarFormat === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={isSelected}
                            data-testid={`calendar-format-option-${opt.id}`}
                            onClick={() => {
                              onChangeCalendarFormat?.(opt.id);
                              setOpenSettingMenu(null);
                            }}
                            className="theme-dropdown-item flex min-h-[30px] w-full cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-lg px-2.5 py-1 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
                          >
                            <span>{opt.label}</span>
                            {isSelected ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-[#8d6833] dark:text-[#d7b982]" aria-hidden="true" />
                            ) : (
                              <span className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Display Script Language Row */}
              <div
                className={`flex items-center justify-between gap-3 rounded-xl border border-[#8d6833]/20 bg-[#fbf7ee]/55 px-3 py-2 dark:border-[#d7b982]/18 dark:bg-transparent [@media(max-height:540px)]:py-1.5 ${
                  openSettingMenu === 'script' ? 'relative z-20' : ''
                }`}
              >
                <p className="text-xs font-medium text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-[11px]">
                  显示语言
                </p>
                <div ref={scriptMenuWrapRef} className="relative shrink-0">
                  <button
                    type="button"
                    data-testid="script-preference-trigger"
                    aria-haspopup="menu"
                    aria-expanded={openSettingMenu === 'script'}
                    aria-label="显示语言"
                    onClick={() => {
                      setOpenMenu(null);
                      setOpenSettingMenu((prev) => (prev === 'script' ? null : 'script'));
                    }}
                    className="archival-btn-surface inline-flex min-w-[104px] cursor-pointer items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
                  >
                    <span
                      data-no-convert={
                        SCRIPT_OPTIONS.find((opt) => opt.id === scriptPreference)?.noConvert
                          ? 'true'
                          : undefined
                      }
                      className="truncate font-medium"
                    >
                      {SCRIPT_OPTIONS.find((opt) => opt.id === scriptPreference)?.label ?? '自动'}
                    </span>
                    <ChevronDown
                      className={`h-3 w-3 shrink-0 opacity-75 transition-transform duration-150 ${
                        openSettingMenu === 'script' ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {openSettingMenu === 'script' ? (
                    <div
                      role="menu"
                      aria-label="选择显示语言"
                      data-testid="script-preference-menu"
                      className="theme-dropdown-panel absolute top-full right-0 z-30 mt-1.5 min-w-[116px] rounded-xl border p-1.5"
                    >
                      {SCRIPT_OPTIONS.map((opt) => {
                        const isSelected = scriptPreference === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={isSelected}
                            data-testid={`script-preference-option-${opt.id}`}
                            onClick={() => {
                              onChangeScriptPreference?.(opt.id);
                              setOpenSettingMenu(null);
                            }}
                            className="theme-dropdown-item flex min-h-[30px] w-full cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-lg px-2.5 py-1 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
                          >
                            <span data-no-convert={opt.noConvert ? 'true' : undefined}>
                              {opt.label}
                            </span>
                            {isSelected ? (
                              <Check className="h-3.5 w-3.5 shrink-0 text-[#8d6833] dark:text-[#d7b982]" aria-hidden="true" />
                            ) : (
                              <span className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          {/* Performance options */}
          <div
            className={`relative space-y-2.5 border-b border-[#231d17]/10 pb-4 dark:border-[#d7b982]/14 [@media(max-height:540px)]:space-y-1.5 [@media(max-height:540px)]:pb-2.5 ${
              openSettingMenu === 'motion' ? 'z-20' : ''
            }`}
          >
            <p className="text-sm font-medium text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-xs">
              性能选项
            </p>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#8d6833]/20 bg-[#fbf7ee]/55 px-3 py-2 dark:border-[#d7b982]/18 dark:bg-transparent [@media(max-height:540px)]:py-1.5">
              <p className="text-xs font-medium text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-[11px]">
                精简动效
              </p>
              <div ref={motionMenuWrapRef} className="relative shrink-0">
                <button
                  type="button"
                  data-testid="performance-mode-toggle"
                  aria-haspopup="menu"
                  aria-expanded={openSettingMenu === 'motion'}
                  aria-label="精简动效"
                  data-tooltip={
                    reducedMotionPreference === 'auto'
                      ? reducedMotion
                        ? '当前自动开启'
                        : '当前自动关闭'
                      : undefined
                  }
                  onClick={() => {
                    setOpenMenu(null);
                    setOpenSettingMenu((prev) => (prev === 'motion' ? null : 'motion'));
                  }}
                  className="archival-btn-surface inline-flex min-w-[78px] cursor-pointer items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
                >
                  <span>
                    {REDUCED_MOTION_OPTIONS.find((opt) => opt.id === reducedMotionPreference)?.label ?? '自动'}
                  </span>
                  <ChevronDown
                    className={`h-3 w-3 shrink-0 opacity-75 transition-transform duration-150 ${
                      openSettingMenu === 'motion' ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {openSettingMenu === 'motion' ? (
                  <div
                    role="menu"
                    aria-label="选择精简动效模式"
                    data-testid="performance-mode-menu"
                    className="theme-dropdown-panel absolute top-full right-0 z-30 mt-1.5 min-w-[104px] rounded-xl border p-1.5"
                  >
                    {REDUCED_MOTION_OPTIONS.map((opt) => {
                      const isSelected = reducedMotionPreference === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          data-testid={`performance-mode-option-${opt.id}`}
                          onClick={() => {
                            if (onChangeReducedMotionPreference) {
                              onChangeReducedMotionPreference(opt.id);
                            } else if (
                              (opt.id === 'reduce' && !reducedMotion) ||
                              (opt.id === 'no-preference' && reducedMotion)
                            ) {
                              onToggleReducedMotion();
                            }
                            setOpenSettingMenu(null);
                          }}
                          className="theme-dropdown-item flex min-h-[30px] w-full cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-lg px-2.5 py-1 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:focus-visible:ring-[#d7b982]"
                        >
                          <span>{opt.label}</span>
                          {isSelected ? (
                            <Check className="h-3.5 w-3.5 shrink-0 text-[#8d6833] dark:text-[#d7b982]" aria-hidden="true" />
                          ) : (
                            <span className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {/* Local JSON backup & restore */}
          {onExportBackup || onImportBackup ? (
            <div className="space-y-2.5 [@media(max-height:540px)]:space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-xs">
                  记录备份
                </p>
                <div
                  role="group"
                  aria-label="备份范围"
                  className="inline-flex items-center gap-0.5 rounded-lg border border-[#8d6833]/24 bg-[#fbf7ee]/55 p-0.5 text-[11px] dark:border-[#d7b982]/22 dark:bg-white/[0.04]"
                >
                  <button
                    type="button"
                    aria-pressed={backupScope === 'all'}
                    data-testid="backup-scope-all"
                    onClick={() => setBackupScope('all')}
                    className={`cursor-pointer rounded-md px-2 py-0.5 transition-all ${
                      backupScope === 'all'
                        ? 'archival-btn-active border font-medium'
                        : 'border border-transparent text-[#6a5e50] hover:text-[#231d17] dark:text-[#98a2b4] dark:hover:text-[#f2ede2]'
                    }`}
                  >
                    全部 · {toChineseUppercaseNumber(recordCount)}
                  </button>
                  <button
                    type="button"
                    aria-pressed={backupScope === 'bookmarks'}
                    data-testid="backup-scope-bookmarks"
                    onClick={() => {
                      setBackupScope('bookmarks');
                      if (hasMoreRecords) {
                        void onEnsureAllRecordsLoaded?.();
                      }
                    }}
                    className={`cursor-pointer rounded-md px-2 py-0.5 transition-all ${
                      backupScope === 'bookmarks'
                        ? 'archival-btn-active border font-medium'
                        : 'border border-transparent text-[#6a5e50] hover:text-[#231d17] dark:text-[#98a2b4] dark:hover:text-[#f2ede2]'
                    }`}
                  >
                    仅书签 · {toChineseUppercaseNumber(bookmarkCount)}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="backup-export-btn"
                  disabled={isExportingBackup}
                  onClick={handleExportClick}
                  className="archival-btn-surface flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:cursor-not-allowed disabled:opacity-55 dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:min-h-[30px] [@media(max-height:540px)]:py-1 [@media(max-height:540px)]:text-[11px]"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {isExportingBackup
                      ? '导出中…'
                      : backupScope === 'bookmarks'
                        ? '导出书签'
                        : '导出备份'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="backup-import-btn"
                  disabled={isImportingBackup}
                  onClick={() => fileInputRef.current?.click()}
                  className="archival-btn-surface flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:cursor-not-allowed disabled:opacity-55 dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:min-h-[30px] [@media(max-height:540px)]:py-1 [@media(max-height:540px)]:text-[11px]"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {isImportingBackup
                      ? '导入中…'
                      : backupScope === 'bookmarks'
                        ? '导入书签'
                        : '导入备份'}
                  </span>
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                data-testid="backup-file-input"
                onChange={handleImportFileChange}
                className="sr-only"
                aria-label="选择备份 JSON 文件"
              />

              {backupStatus ? (
                <p
                  role="status"
                  aria-live="polite"
                  data-testid="backup-status"
                  className={`text-[11px] leading-snug ${
                    backupStatus.ok
                      ? 'text-[#31633d] dark:text-[#86c796]'
                      : 'text-[#8b3827] dark:text-[#f2aa9a]'
                  }`}
                >
                  {backupStatus.message}
                </p>
              ) : null}
            </div>
          ) : null}

          {onRequestResetAll || onForceClearCache ? (
            <div className="space-y-2 border-t border-[#231d17]/10 pt-4 dark:border-[#d7b982]/14 [@media(max-height:540px)]:space-y-1.5 [@media(max-height:540px)]:pt-2.5">
              <p className="text-sm font-medium text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-xs">
                缓存与重置
              </p>
              <div className="grid grid-cols-2 gap-2">
                {onForceClearCache ? (
                  <button
                    type="button"
                    data-testid="force-clear-cache-btn"
                    disabled={isClearingCache}
                    onClick={async () => {
                      if (isClearingCache) return;
                      setIsClearingCache(true);
                      if (cacheStatusTimerRef.current !== null) {
                        window.clearTimeout(cacheStatusTimerRef.current);
                      }
                      try {
                        const res = await onForceClearCache();
                        setCacheStatus(res);
                      } catch {
                        setCacheStatus({
                          ok: false,
                          message: '清空缓存失败，请重试',
                        });
                      } finally {
                        setIsClearingCache(false);
                        cacheStatusTimerRef.current = window.setTimeout(() => {
                          setCacheStatus(null);
                        }, 6000);
                      }
                    }}
                    className="archival-btn-surface flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] disabled:cursor-not-allowed disabled:opacity-55 dark:focus-visible:ring-[#d7b982] [@media(max-height:540px)]:min-h-[30px] [@media(max-height:540px)]:py-1 [@media(max-height:540px)]:text-[11px]"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{isClearingCache ? '清空中…' : '强制清空缓存'}</span>
                  </button>
                ) : null}

                {onRequestResetAll ? (
                  <button
                    type="button"
                    data-testid="factory-reset-open-btn"
                    onClick={onRequestResetAll}
                    className="flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#9d3a36]/32 bg-[#9d3a36]/[0.05] px-2.5 py-1.5 text-xs font-medium text-[#8b2f2a] transition-colors hover:border-[#9d3a36]/55 hover:bg-[#9d3a36]/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9d3a36] dark:border-[#d2655d]/35 dark:bg-[#d2655d]/[0.08] dark:text-[#f3afa5] dark:hover:border-[#e08176]/60 dark:hover:bg-[#d2655d]/16 dark:focus-visible:ring-[#e08176] [@media(max-height:540px)]:min-h-[30px] [@media(max-height:540px)]:py-1 [@media(max-height:540px)]:text-[11px]"
                  >
                    <Flame className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>一键清除所有内容</span>
                  </button>
                ) : null}
              </div>

              {cacheStatus ? (
                <p
                  role="status"
                  aria-live="polite"
                  data-testid="force-cache-status"
                  className={`text-[11px] leading-snug ${
                    cacheStatus.ok
                      ? 'text-[#31633d] dark:text-[#86c796]'
                      : 'text-[#8b3827] dark:text-[#f2aa9a]'
                  }`}
                >
                  {cacheStatus.message}
                </p>
              ) : null}
            </div>
          ) : null}

          <PWAInstallButton />
          </div>
        </div>

        <div className="book-bar-bottom flex shrink-0 items-center justify-end border-t border-[#231d17]/10 text-xs text-[#7b7164] dark:border-[#d7b982]/14 dark:text-[#8993a6]">
          <span>跋 · 贰</span>
        </div>
      </section>
    </div>
  );
}
