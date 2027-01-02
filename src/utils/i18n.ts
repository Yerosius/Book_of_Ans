import { Converter } from 'opencc-js';
import { getAppBasePathname } from './appBase';

export type ScriptPreference = 'auto' | 'zh-hans' | 'zh-hant';
export type EffectiveScript = 'zh-hans' | 'zh-hant';

export const SCRIPT_PREF_STORAGE_KEY = 'book_of_answers_script_v1';

let cachedToHant: ((input: string) => string) | null = null;
const hantMemo = new Map<string, string>();
const MAX_HANT_MEMO = 1200;

function getToHantConverter(): (input: string) => string {
  if (!cachedToHant) {
    cachedToHant = Converter({ from: 'cn', to: 't' });
  }
  return cachedToHant;
}

export function isValidScriptPreference(value: unknown): value is ScriptPreference {
  return value === 'auto' || value === 'zh-hans' || value === 'zh-hant';
}

export function detectSystemScript(languages?: readonly string[]): EffectiveScript {
  const candidates =
    languages ??
    (typeof navigator !== 'undefined'
      ? navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : []
      : []);

  for (const raw of candidates) {
    const tag = raw.trim().toLowerCase();
    if (!tag) continue;
    if (
      tag.includes('hant') ||
      tag === 'zh-tw' ||
      tag === 'zh-hk' ||
      tag === 'zh-mo' ||
      tag.startsWith('zh-tw-') ||
      tag.startsWith('zh-hk-') ||
      tag.startsWith('zh-mo-')
    ) {
      return 'zh-hant';
    }
    if (
      tag.includes('hans') ||
      tag === 'zh-cn' ||
      tag === 'zh-sg' ||
      tag === 'zh-my' ||
      tag.startsWith('zh-cn-') ||
      tag.startsWith('zh-sg-') ||
      tag.startsWith('zh-my-')
    ) {
      return 'zh-hans';
    }
    if (tag === 'zh') {
      return 'zh-hans';
    }
  }
  return 'zh-hans';
}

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

export function parseScriptFromPathname(
  pathname: string,
  basePathname: string = getAppBasePathname(),
): EffectiveScript | null {
  const basePrefix = normalizeBasePrefix(basePathname);
  const rel = stripBasePrefix(pathname.trim() || '/', basePrefix);
  const match = /^\/(zh-hans|zh-hant)(?:\/|\.html|$)/i.exec(rel);
  if (!match) return null;
  return match[1].toLowerCase() === 'zh-hant' ? 'zh-hant' : 'zh-hans';
}

/**
 * Produces a canonical URL pathname prefixed with `<base>/zh-hans` or `<base>/zh-hant`
 * without a trailing slash so relative assets resolve cleanly and subpath mounts are preserved.
 */
export function buildScriptPathname(
  pathname: string,
  script: EffectiveScript,
  basePathname: string = getAppBasePathname(),
): string {
  const basePrefix = normalizeBasePrefix(basePathname);
  const trimmed = pathname.trim() || '/';
  const rel = stripBasePrefix(trimmed, basePrefix);
  const withoutPrefix = rel.replace(/^\/(zh-hans|zh-hant)(?:\.html)?(?=\/|$)/i, '');
  const cleanRest = withoutPrefix.replace(/\/+$/, '');
  const normalizedRest =
    !cleanRest || cleanRest === '/' || cleanRest === '/index.html'
      ? ''
      : cleanRest.startsWith('/')
        ? cleanRest
        : `/${cleanRest}`;
  return `${basePrefix}/${script}${normalizedRest}`;
}

/**
 * Removes a leading `/zh-hans` or `/zh-hant` script segment from a pathname
 * while preserving the app base path and any trailing route.
 */
export function stripScriptFromPathname(
  pathname: string,
  basePathname: string = getAppBasePathname(),
): string {
  const basePrefix = normalizeBasePrefix(basePathname);
  const trimmed = pathname.trim() || '/';
  const rel = stripBasePrefix(trimmed, basePrefix);
  const withoutPrefix = rel.replace(/^\/(zh-hans|zh-hant)(?:\.html)?(?=\/|$)/i, '');
  const cleanRest = withoutPrefix.replace(/\/+$/, '');
  if (!cleanRest || cleanRest === '/' || cleanRest === '/index.html') {
    return basePrefix || '/';
  }
  return `${basePrefix}${cleanRest.startsWith('/') ? cleanRest : `/${cleanRest}`}`;
}

export function resolveEffectiveScript(
  preference: ScriptPreference,
  systemLanguages?: readonly string[],
  pathname?: string,
): EffectiveScript {
  if (preference === 'zh-hans' || preference === 'zh-hant') {
    return preference;
  }
  const urlHint = pathname ? parseScriptFromPathname(pathname) : null;
  if (urlHint) return urlHint;
  return detectSystemScript(systemLanguages);
}

/**
 * Converts UI copy to Simplified or Traditional Chinese using OpenCC.
 * Source copy is already Simplified Chinese (preserving intentional `答案之書`).
 */
export function convertToScript(text: string, script: EffectiveScript): string {
  if (!text || script === 'zh-hans') return text;
  if (!/[\u3400-\u9fff\uf900-\ufaff]/.test(text)) return text;
  const cached = hantMemo.get(text);
  if (cached !== undefined) return cached;
  const converted = getToHantConverter()(text);
  if (hantMemo.size >= MAX_HANT_MEMO) {
    hantMemo.clear();
  }
  hantMemo.set(text, converted);
  return converted;
}

const TRANSLATABLE_ATTRS = ['data-tooltip', 'aria-label', 'placeholder', 'title'] as const;
const SKIP_TEXT_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'KBD', 'NOSCRIPT']);

/**
 * Installs a lightweight DOM script observer that converts rendered text nodes,
 * tooltips, placeholders, aria-labels, and `document.title` between `zh-hans` and `zh-hant`
 * while preserving original text in WeakMaps so switching back is lossless.
 */
export function createDomScriptController(): {
  apply: (script: EffectiveScript) => void;
  dispose: () => void;
} {
  let currentScript: EffectiveScript = 'zh-hans';
  let observer: MutationObserver | null = null;
  let isApplying = false;

  const originalTextMap = new WeakMap<Text, string>();
  const lastWrittenTextMap = new WeakMap<Text, string>();
  const originalAttrMap = new WeakMap<Element, Map<string, string>>();
  const lastWrittenAttrMap = new WeakMap<Element, Map<string, string>>();
  let originalTitle = typeof document !== 'undefined' ? document.title : '';
  let lastWrittenTitle = originalTitle;

  const isInsideSkippedContainer = (node: Node): boolean => {
    let el = node instanceof Element ? node : node.parentElement;
    while (el) {
      if (el.getAttribute('data-no-convert') === 'true') return true;
      if (node.nodeType === Node.TEXT_NODE && SKIP_TEXT_TAGS.has(el.tagName)) return true;
      el = el.parentElement;
    }
    return false;
  };

  const applyToTextNode = (node: Text, script: EffectiveScript) => {
    if (isInsideSkippedContainer(node)) return;
    const raw = node.nodeValue ?? '';
    if (!raw) return;

    const lastWritten = lastWrittenTextMap.get(node);
    let source = originalTextMap.get(node);
    if (source === undefined || raw !== lastWritten) {
      source = raw;
      originalTextMap.set(node, source);
    }

    const next = convertToScript(source, script);
    lastWrittenTextMap.set(node, next);
    if (raw !== next) {
      node.nodeValue = next;
    }
  };

  const applyToElementAttrs = (el: Element, script: EffectiveScript) => {
    if (el.getAttribute('data-no-convert') === 'true') return;
    let origAttrs = originalAttrMap.get(el);
    let lastAttrs = lastWrittenAttrMap.get(el);

    for (const attr of TRANSLATABLE_ATTRS) {
      if (!el.hasAttribute(attr)) continue;
      const raw = el.getAttribute(attr);
      if (raw === null || !raw) continue;

      if (!origAttrs) {
        origAttrs = new Map();
        originalAttrMap.set(el, origAttrs);
      }
      if (!lastAttrs) {
        lastAttrs = new Map();
        lastWrittenAttrMap.set(el, lastAttrs);
      }

      const lastWritten = lastAttrs.get(attr);
      let source = origAttrs.get(attr);
      if (source === undefined || raw !== lastWritten) {
        source = raw;
        origAttrs.set(attr, source);
      }

      const next = convertToScript(source, script);
      lastAttrs.set(attr, next);
      if (raw !== next) {
        el.setAttribute(attr, next);
      }
    }
  };

  const walkSubtree = (root: Node, script: EffectiveScript) => {
    if (root.nodeType === Node.TEXT_NODE) {
      applyToTextNode(root as Text, script);
      return;
    }
    if (!(root instanceof Element)) return;
    applyToElementAttrs(root, script);

    const attrWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let elNode: Node | null;
    while ((elNode = attrWalker.nextNode())) {
      applyToElementAttrs(elNode as Element, script);
    }

    const textWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let textNode: Node | null;
    while ((textNode = textWalker.nextNode())) {
      applyToTextNode(textNode as Text, script);
    }
  };

  const syncTitleAndLang = (script: EffectiveScript) => {
    if (typeof document === 'undefined') return;
    const htmlLang = script === 'zh-hant' ? 'zh-Hant' : 'zh-Hans';
    if (document.documentElement.lang !== htmlLang) {
      document.documentElement.lang = htmlLang;
    }
    if (document.title !== lastWrittenTitle) {
      originalTitle = document.title;
    }
    const nextTitle = convertToScript(originalTitle, script);
    lastWrittenTitle = nextTitle;
    if (document.title !== nextTitle) {
      document.title = nextTitle;
    }
  };

  const ensureObserver = () => {
    if (observer || typeof document === 'undefined' || !document.body) return;
    observer = new MutationObserver((mutations) => {
      if (isApplying) return;
      isApplying = true;
      try {
        for (const mutation of mutations) {
          if (mutation.type === 'characterData') {
            applyToTextNode(mutation.target as Text, currentScript);
          } else if (mutation.type === 'attributes') {
            if (mutation.target instanceof Element) {
              applyToElementAttrs(mutation.target, currentScript);
            }
          } else if (mutation.type === 'childList') {
            mutation.addedNodes.forEach((added) => {
              walkSubtree(added, currentScript);
            });
          }
        }
      } finally {
        isApplying = false;
      }
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATABLE_ATTRS],
    });
  };

  return {
    apply(script: EffectiveScript) {
      currentScript = script;
      if (typeof document === 'undefined' || !document.body) return;
      isApplying = true;
      try {
        syncTitleAndLang(script);
        walkSubtree(document.body, script);
      } finally {
        isApplying = false;
      }
      ensureObserver();
    },
    dispose() {
      observer?.disconnect();
      observer = null;
    },
  };
}
