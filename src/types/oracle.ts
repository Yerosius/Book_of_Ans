export type ChapterId =
  | 'choice'
  | 'bond'
  | 'timing'
  | 'letting'
  | 'journey'
  | 'reflection';

export interface ChapterMeta {
  id: ChapterId;
  numeral: string;
  title: string;
  subtitle: string;
  description: string;
  pageRange: string;
}

export interface OracleAnswer {
  id: string;
  page: number;
  chapterId: ChapterId;
  answer: string;
  note: string;
  keyword: string;
  omen: string;
}

export interface ReadingRecord {
  id: string;
  question: string;
  isSilentQuestion: boolean;
  answerId: string;
  page: number;
  chapterId: ChapterId;
  answer: string;
  note: string;
  noteUpdatedAt?: number;
  keyword: string;
  omen: string;
  createdAt: number;
  isFavorite: boolean;
  resolved?: boolean;
  resolvedAt?: number;
  resolvedGroupId?: string;
  plateIndex?: number;
}

export type SpreadKind = 'answer' | 'index' | 'history' | 'about';
export type BookPhase = 'closed' | 'opening' | 'open' | 'turning' | 'closing';
export type BookThemeId = 'ivory' | 'celadon' | 'midnight' | 'slate' | 'burgundy';
export type LightThemeId = 'ivory' | 'celadon';
export type DarkThemeId = 'midnight' | 'slate' | 'burgundy';
export type ThemePreference = 'auto' | 'light' | 'dark';
export type ReducedMotionPreference = 'auto' | 'reduce' | 'no-preference';
export type KeepsakeShareMode = 'single' | 'timeline';

