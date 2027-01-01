import { resolveAppAssetUrl } from './appBase';

export const APP_VERSION_STORAGE_KEY = 'book_of_answers_app_version_v1';

declare const __APP_VERSION__: string | undefined;
declare const __APP_BUILD_ID__: string | undefined;
declare const __APP_BUILT_AT__: string | undefined;

export interface AppVersionInfo {
  version: string;
  buildId: string;
  builtAt: string;
}

export interface StoredAppVersion extends AppVersionInfo {
  checkedAt: number;
}

export type AppUpdateStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'update-available'
  | 'error';

export interface AppUpdateCheckResult {
  status: Exclude<AppUpdateStatus, 'idle' | 'checking'>;
  local: AppVersionInfo;
  remote: AppVersionInfo | null;
  checkedAt: number;
}

type MinimalStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function getRunningAppVersion(): AppVersionInfo {
  const version =
    typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim()
      ? __APP_VERSION__.trim()
      : '1.0.0';
  const buildId =
    typeof __APP_BUILD_ID__ === 'string' && __APP_BUILD_ID__.trim()
      ? __APP_BUILD_ID__.trim()
      : `${version}-dev`;
  const builtAt =
    typeof __APP_BUILT_AT__ === 'string' && __APP_BUILT_AT__.trim()
      ? __APP_BUILT_AT__.trim()
      : '';
  return { version, buildId, builtAt };
}

export function normalizeVersionInfo(input: unknown): AppVersionInfo | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const version = typeof raw.version === 'string' ? raw.version.trim() : '';
  if (!version) return null;
  const buildId =
    typeof raw.buildId === 'string' && raw.buildId.trim()
      ? raw.buildId.trim()
      : version;
  const builtAt = typeof raw.builtAt === 'string' ? raw.builtAt.trim() : '';
  return { version, buildId, builtAt };
}

export function isRemoteVersionNewer(
  local: AppVersionInfo,
  remote: AppVersionInfo,
): boolean {
  if (!remote.version) return false;
  if (remote.version !== local.version) return true;
  if (
    remote.buildId &&
    local.buildId &&
    remote.buildId !== local.buildId &&
    !local.buildId.endsWith('-dev') &&
    !remote.buildId.endsWith('-dev')
  ) {
    return true;
  }
  return false;
}

export function loadStoredAppVersion(
  storage: MinimalStorage | null | undefined,
): StoredAppVersion | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(APP_VERSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const info = normalizeVersionInfo(parsed);
    if (!info) return null;
    const checkedAt =
      typeof parsed.checkedAt === 'number' && Number.isFinite(parsed.checkedAt)
        ? parsed.checkedAt
        : 0;
    return { ...info, checkedAt };
  } catch {
    return null;
  }
}

export function saveStoredAppVersion(
  storage: MinimalStorage | null | undefined,
  info: AppVersionInfo,
  checkedAt: number = Date.now(),
): void {
  if (!storage) return;
  try {
    const payload: StoredAppVersion = {
      version: info.version,
      buildId: info.buildId,
      builtAt: info.builtAt,
      checkedAt,
    };
    storage.setItem(APP_VERSION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-browsing failures
  }
}

export function formatVersionTooltipText(
  local: AppVersionInfo,
  remote: AppVersionInfo | null,
  status: AppUpdateStatus,
): string {
  const localLabel = `本地 v${local.version}`;
  if (status === 'checking') {
    return `${localLabel} · 正在检查更新…`;
  }
  if (remote) {
    const remoteLabel = `远端 v${remote.version}`;
    if (status === 'update-available') {
      return `${localLabel} · ${remoteLabel}（可更新）`;
    }
    return `${localLabel} · ${remoteLabel}`;
  }
  if (status === 'error') {
    return `${localLabel} · 远端暂不可达`;
  }
  return `${localLabel} · 远端未读取`;
}

export async function checkForAppUpdate(options?: {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  local?: AppVersionInfo;
}): Promise<AppUpdateCheckResult> {
  const local = options?.local ?? getRunningAppVersion();
  const checkedAt = Date.now();
  const fetchFn =
    options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  if (!fetchFn) {
    return { status: 'error', local, remote: null, checkedAt };
  }

  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutMs = options?.timeoutMs ?? 4500;
  const timer =
    controller && typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : null;

  try {
    const response = await fetchFn(`${resolveAppAssetUrl('./version.json')}?_t=${checkedAt}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
      signal: controller?.signal,
    });
    if (!response.ok) {
      return { status: 'error', local, remote: null, checkedAt };
    }
    const data = (await response.json()) as unknown;
    const remote = normalizeVersionInfo(data);
    if (!remote) {
      return { status: 'error', local, remote: null, checkedAt };
    }
    const updateAvailable = isRemoteVersionNewer(local, remote);
    return {
      status: updateAvailable ? 'update-available' : 'up-to-date',
      local,
      remote,
      checkedAt,
    };
  } catch {
    return { status: 'error', local, remote: null, checkedAt };
  } finally {
    if (timer !== null && typeof window !== 'undefined') {
      window.clearTimeout(timer);
    }
  }
}
