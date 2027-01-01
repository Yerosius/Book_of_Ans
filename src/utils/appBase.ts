/**
 * Resolves the deployment root pathname (always beginning and ending with `/`,
 * e.g. `/`, `/Book_of_Ans/`, or `/Book_of_Ans/pr-12/`) even when the current URL
 * includes `/zh-hans/`, `/zh-hant/`, or a sub-path.
 */
export function getAppBasePathname(): string {
  if (typeof window === 'undefined') return '/';
  try {
    const url = new URL(import.meta.url, window.location.href);
    const { pathname } = url;
    const assetsMatch = /^(.*\/)assets\/[^/]+$/i.exec(pathname);
    if (assetsMatch) {
      return assetsMatch[1] || '/';
    }
    const srcMatch = /^(.*\/)src\/.+$/i.exec(pathname);
    if (srcMatch) {
      return srcMatch[1] || '/';
    }
  } catch {
    // Fallback to root below
  }
  return '/';
}

/**
 * Resolves a `./...` site-root asset URL against the true deployment base path
 * so trailing-slash routes like `/zh-hans/` never fetch assets under `/zh-hans/...`.
 */
export function resolveAppAssetUrl(relativePath: string): string {
  const clean = relativePath.replace(/^\.\//, '').replace(/^\/+/, '');
  if (typeof window === 'undefined') {
    return `./${clean}`;
  }
  return `${getAppBasePathname()}${clean}`;
}
