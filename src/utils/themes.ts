import type {
  BookThemeId,
  DarkThemeId,
  LightThemeId,
  ReducedMotionPreference,
  ThemePreference,
} from '../types/oracle';

export interface BookThemeSpec {
  id: BookThemeId;
  label: string;
  swatch: string;
  isLight: boolean;
  bg: string;
  glow: string;
  vignette: string;
  frame: string;
  titleInk: string;
  metaInk: string;
  labelInk: string;
  questionInk: string;
  answerInk: string;
  noteInk: string;
  footerInk: string;
  dateInk: string;
  qrInk: string;
  astrolabeRingInk: string;
  astrolabeAccentInk: string;
  plateInkRgb: [number, number, number];
  stackColors: [string, string];
}

export const DEFAULT_LIGHT_THEME_ID: LightThemeId = 'ivory';
export const DEFAULT_DARK_THEME_ID: DarkThemeId = 'midnight';

export const BOOK_THEMES: BookThemeSpec[] = [
  {
    id: 'ivory',
    label: '宣纸米白',
    swatch: '#f6f1e4',
    isLight: true,
    bg: '#f6f1e4',
    glow: 'rgba(255,253,248,0.82)',
    vignette: 'rgba(218,205,182,0.42)',
    frame: '#b08d57',
    titleInk: '#7b6c58',
    metaInk: '#9a8466',
    labelInk: '#8b7f70',
    questionInk: '#3c342b',
    answerInk: '#1e1b18',
    noteInk: '#5e554a',
    footerInk: '#8a7a64',
    dateInk: '#9a8f80',
    qrInk: '#5c4b36',
    astrolabeRingInk: '#8d744a',
    astrolabeAccentInk: '#8d6833',
    plateInkRgb: [108, 84, 52],
    stackColors: ['#d9ccb2', '#ece3d0'],
  },
  {
    id: 'celadon',
    label: '天青青瓷',
    swatch: '#e5ece8',
    isLight: true,
    bg: '#e8eeea',
    glow: 'rgba(248,252,249,0.78)',
    vignette: 'rgba(186,202,193,0.42)',
    frame: '#6d8477',
    titleInk: '#55695f',
    metaInk: '#6d8477',
    labelInk: '#667a70',
    questionInk: '#2c3a34',
    answerInk: '#1b2621',
    noteInk: '#495952',
    footerInk: '#5c7066',
    dateInk: '#71857b',
    qrInk: '#3e5248',
    astrolabeRingInk: '#5d7468',
    astrolabeAccentInk: '#4c6458',
    plateInkRgb: [64, 86, 75],
    stackColors: ['#c1d0c7', '#dce6e0'],
  },
  {
    id: 'midnight',
    label: '曜夜藏蓝',
    swatch: '#151c2a',
    isLight: false,
    bg: '#141a27',
    glow: 'rgba(42,56,84,0.42)',
    vignette: 'rgba(6,9,16,0.62)',
    frame: '#d7b982',
    titleInk: '#a8b1c4',
    metaInk: '#d7b982',
    labelInk: '#8893a8',
    questionInk: '#dce1ec',
    answerInk: '#f6f0e4',
    noteInk: '#aeb7c7',
    footerInk: '#9fa8ba',
    dateInk: '#7f899e',
    qrInk: '#c4ab7c',
    astrolabeRingInk: '#b4c6e6',
    astrolabeAccentInk: '#d7b982',
    plateInkRgb: [204, 188, 152],
    stackColors: ['#1e2534', '#2c364b'],
  },
  {
    id: 'slate',
    label: '松烟墨灰',
    swatch: '#23262c',
    isLight: false,
    bg: '#1e2025',
    glow: 'rgba(72,76,86,0.34)',
    vignette: 'rgba(10,11,14,0.58)',
    frame: '#c9b086',
    titleInk: '#9ea3ad',
    metaInk: '#c9b086',
    labelInk: '#8b909a',
    questionInk: '#d8dce3',
    answerInk: '#f2ede4',
    noteInk: '#aeb3bc',
    footerInk: '#9ea3ad',
    dateInk: '#80858f',
    qrInk: '#bca680',
    astrolabeRingInk: '#aeb6c4',
    astrolabeAccentInk: '#c9b086',
    plateInkRgb: [202, 192, 174],
    stackColors: ['#292c34', '#393d47'],
  },
  {
    id: 'burgundy',
    label: '绛紫檀红',
    swatch: '#2a181e',
    isLight: false,
    bg: '#24141a',
    glow: 'rgba(92,42,56,0.4)',
    vignette: 'rgba(14,6,9,0.65)',
    frame: '#d4ab82',
    titleInk: '#c2a6a0',
    metaInk: '#d4ab82',
    labelInk: '#a88c87',
    questionInk: '#ebd9d1',
    answerInk: '#faf1e6',
    noteInk: '#c9b2aa',
    footerInk: '#b99d96',
    dateInk: '#997f79',
    qrInk: '#c69e7d',
    astrolabeRingInk: '#caa89e',
    astrolabeAccentInk: '#d4ab82',
    plateInkRgb: [216, 186, 166],
    stackColors: ['#341d26', '#482834'],
  },
];

export const BOOK_THEME_MAP: Record<BookThemeId, BookThemeSpec> = BOOK_THEMES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<BookThemeId, BookThemeSpec>,
);

export function isValidThemePreference(val: string | null): val is ThemePreference {
  return val === 'auto' || val === 'light' || val === 'dark';
}

export function isValidLightThemeId(val: string | null): val is LightThemeId {
  return val === 'ivory' || val === 'celadon';
}

export function isValidDarkThemeId(val: string | null): val is DarkThemeId {
  return val === 'midnight' || val === 'slate' || val === 'burgundy';
}

export function isValidReducedMotionPreference(
  val: string | null,
): val is ReducedMotionPreference {
  return val === 'auto' || val === 'reduce' || val === 'no-preference';
}

export function isLightThemeId(id: BookThemeId): id is LightThemeId {
  return BOOK_THEME_MAP[id].isLight;
}

export function resolveEffectiveTheme(params: {
  themePreference: ThemePreference;
  lightThemeId: LightThemeId;
  darkThemeId: DarkThemeId;
  systemIsDark: boolean;
}): { isDarkMode: boolean; activeThemeId: BookThemeId; activeTheme: BookThemeSpec } {
  const isDarkMode =
    params.themePreference === 'auto'
      ? params.systemIsDark
      : params.themePreference === 'dark';
  const activeThemeId: BookThemeId = isDarkMode
    ? params.darkThemeId
    : params.lightThemeId;
  return {
    isDarkMode,
    activeThemeId,
    activeTheme: BOOK_THEME_MAP[activeThemeId],
  };
}

/**
 * Resolves selecting any of the 5 system theme palettes from Settings:
 * updates the user's preferred light or dark palette, and switches light/dark mode
 * automatically only if the current effective polarity differs (so preview is immediate,
 * while preserving `auto` mode when polarity already matches).
 */
export function resolveThemePalettePick(params: {
  pickedThemeId: BookThemeId;
  themePreference: ThemePreference;
  lightThemeId: LightThemeId;
  darkThemeId: DarkThemeId;
  systemIsDark: boolean;
}): {
  themePreference: ThemePreference;
  lightThemeId: LightThemeId;
  darkThemeId: DarkThemeId;
} {
  const currentlyDark =
    params.themePreference === 'auto'
      ? params.systemIsDark
      : params.themePreference === 'dark';

  if (isLightThemeId(params.pickedThemeId)) {
    return {
      themePreference: currentlyDark ? 'light' : params.themePreference,
      lightThemeId: params.pickedThemeId,
      darkThemeId: params.darkThemeId,
    };
  }

  return {
    themePreference: currentlyDark ? params.themePreference : 'dark',
    lightThemeId: params.lightThemeId,
    darkThemeId: params.pickedThemeId,
  };
}

export function resolveReducedMotion(
  pref: ReducedMotionPreference,
  systemPrefersReduced: boolean,
): boolean {
  if (pref === 'reduce') return true;
  if (pref === 'no-preference') return false;
  return systemPrefersReduced;
}
