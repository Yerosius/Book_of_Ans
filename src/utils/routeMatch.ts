import { getAppBasePathname } from './appBase';
import type { EffectiveScript } from './i18n';

export type RouteCheckResult =
  | {
      kind: 'ok';
      script: EffectiveScript | null;
    }
  | {
      kind: 'not-found';
      reason: 'unknown-path' | 'missing-page';
      requestedPath: string;
      requestedPage?: number;
    };

function normalizeBasePrefix(basePathname: string): string {
  const trimmed = basePathname.trim() || '/';
  const withLead = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const noTrail = withLead.replace(/\/+$/, '');
  return noTrail === '/' ? '' : noTrail;
}

function stripBasePrefix(pathname: string, basePrefix: string): string {
  if (!basePrefix) return pathname;
  if (pathname === basePrefix || pathname.startsWith(`${basePrefix}/`)) {
    return pathname.slice(basePrefix.length) || '/';
  }
  return pathname;
}

const VALID_ROUTE_PATTERN =
  /^\/(?:index\.html)?$|^\/(zh-hans|zh-hant)(?:\.html|\/(?:index\.html)?)?$/i;

/**
 * Classifies whether a browser pathname + search query maps to a valid app entry
 * (`/`, `/zh-hans`, `/zh-hant`) or should render the bespoke 404 folio spread.
 */
export function classifyAppRoute(
  pathname: string,
  search: string = '',
  basePathname: string = getAppBasePathname(),
  validPages?: ReadonlySet<number>,
): RouteCheckResult {
  const basePrefix = normalizeBasePrefix(basePathname);
  const cleanPath = (pathname.trim() || '/').split('?')[0] || '/';
  const rel = stripBasePrefix(cleanPath, basePrefix);
  const normalizedRel = rel.startsWith('/') ? rel : `/${rel}`;

  const match = VALID_ROUTE_PATTERN.exec(normalizedRel);
  if (!match) {
    return {
      kind: 'not-found',
      reason: 'unknown-path',
      requestedPath: cleanPath,
    };
  }

  const scriptRaw = match[1]?.toLowerCase();
  const script: EffectiveScript | null =
    scriptRaw === 'zh-hant' ? 'zh-hant' : scriptRaw === 'zh-hans' ? 'zh-hans' : null;

  if (search && validPages && validPages.size > 0) {
    try {
      const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
      if (params.has('page')) {
        const rawPage = params.get('page')?.trim() ?? '';
        const parsed = /^\d+$/.test(rawPage) ? Number.parseInt(rawPage, 10) : Number.NaN;
        if (!Number.isInteger(parsed) || !validPages.has(parsed)) {
          return {
            kind: 'not-found',
            reason: 'missing-page',
            requestedPath: `${cleanPath}${search}`,
            requestedPage: Number.isFinite(parsed) ? parsed : undefined,
          };
        }
      }
    } catch {
      // Ignore malformed query fallback
    }
  }

  return { kind: 'ok', script };
}
