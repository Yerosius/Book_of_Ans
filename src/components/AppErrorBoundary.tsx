import { Component, type ErrorInfo, type ReactNode } from 'react';
import type { BookThemeId } from '../types/oracle';
import { getAppBasePathname, resolveAppAssetUrl } from '../utils/appBase';
import {
  buildScriptPathname,
  isValidScriptPreference,
  resolveEffectiveScript,
  SCRIPT_PREF_STORAGE_KEY,
} from '../utils/i18n';
import { clearSiteOfflineCaches } from '../utils/storageReset';
import {
  DEFAULT_DARK_THEME_ID,
  DEFAULT_LIGHT_THEME_ID,
  isValidDarkThemeId,
  isValidLightThemeId,
  isValidThemePreference,
  resolveEffectiveTheme,
} from '../utils/themes';
import { BookErrorPage } from './BookErrorPage';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

function readStoredActiveThemeId(): BookThemeId {
  if (typeof window === 'undefined') return DEFAULT_DARK_THEME_ID;
  try {
    const themePrefRaw = window.localStorage.getItem('book_of_answers_theme_v1');
    const lightRaw = window.localStorage.getItem('book_of_answers_light_theme_v1');
    const darkRaw = window.localStorage.getItem('book_of_answers_dark_theme_v1');
    const sysDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
    const resolved = resolveEffectiveTheme({
      themePreference: isValidThemePreference(themePrefRaw) ? themePrefRaw : 'auto',
      lightThemeId: isValidLightThemeId(lightRaw) ? lightRaw : DEFAULT_LIGHT_THEME_ID,
      darkThemeId: isValidDarkThemeId(darkRaw) ? darkRaw : DEFAULT_DARK_THEME_ID,
      systemIsDark: sysDark,
    });
    return resolved.activeThemeId;
  } catch {
    return DEFAULT_DARK_THEME_ID;
  }
}

function getTargetHomeUrl(): string {
  if (typeof window === 'undefined') return '/';
  try {
    const prefRaw = window.localStorage.getItem(SCRIPT_PREF_STORAGE_KEY);
    const pref = isValidScriptPreference(prefRaw) ? prefRaw : 'auto';
    const script = resolveEffectiveScript(pref, undefined, window.location.pathname);
    return buildScriptPathname('/', script, getAppBasePathname());
  } catch {
    return getAppBasePathname();
  }
}

export class AppErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: unknown): State {
    const msg = error instanceof Error ? error.message : String(error ?? '');
    return {
      hasError: true,
      errorMessage: msg.slice(0, 280),
    };
  }

  componentDidCatch(_error: unknown, _info: ErrorInfo) {
    // Error is rendered cleanly via BookErrorPage; no console spam needed
  }

  private handleGoHome = () => {
    window.location.assign(getTargetHomeUrl());
  };

  private handleReload = () => {
    window.location.reload();
  };

  private handleClearCache = async () => {
    await clearSiteOfflineCaches();
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <BookErrorPage
          mode="runtime-error"
          errorMessage={this.state.errorMessage}
          activeThemeId={readStoredActiveThemeId()}
          deskBackdropSrc={resolveAppAssetUrl('./src/assets/images/desk_overhead_walnut_1798561316141.avif')}
          onGoHome={this.handleGoHome}
          onReload={this.handleReload}
          onClearOfflineCache={this.handleClearCache}
        />
      );
    }
    return this.props.children;
  }
}
