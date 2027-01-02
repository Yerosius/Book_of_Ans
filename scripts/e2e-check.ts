/**
 * 端到端验收脚本：用 Playwright 驱动 `dist/` 生产构建，验证本轮收尾功能与性能。
 *
 * 用法：
 *   npm run build
 *   npm run test:e2e            # 功能断言
 *   npm run test:e2e -- --perf  # 额外采集帧间隔与长任务基准，并输出截图
 *
 * 依赖：Playwright（可全局安装：npm install -g playwright && npx playwright install chromium）。
 * 可用环境变量 CHROMIUM_PATH 指定浏览器可执行文件路径。
 */
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ORACLE_ANSWERS } from '../src/data/answers';
import {
  KEEPSAKE_BACKDROP_INK_OPACITY,
  getKeepsakeBackdropOpacity,
} from '../src/utils/keepsakeCanvas';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(ROOT, 'dist');
const OUT_DIR = path.join(ROOT, 'e2e-artifacts');
const WANT_PERF = process.argv.includes('--perf');
const ORIGINAL_DB_KEY = 'book_of_answers_history_v1';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

if (!existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.error('未找到 dist/index.html，请先执行 `npm run build`。');
  process.exit(1);
}
mkdirSync(OUT_DIR, { recursive: true });

function startStaticServer(): Promise<{ server: Server; url: string }> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      try {
        const rawPath = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
        let filePath = path.normalize(path.join(DIST_DIR, rawPath === '/' ? 'index.html' : rawPath));
        if (!filePath.startsWith(DIST_DIR)) {
          res.writeHead(403);
          res.end();
          return;
        }
        if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
          filePath = path.join(DIST_DIR, 'index.html');
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME[ext] ?? 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        res.end(readFileSync(filePath));
      } catch {
        res.writeHead(500);
        res.end();
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address && typeof address === 'object') {
        resolve({ server, url: `http://127.0.0.1:${address.port}` });
      } else {
        reject(new Error('无法绑定本地静态服务器'));
      }
    });
  });
}

function loadChromium(): any {
  const require = createRequire(import.meta.url);
  const attempts: Array<() => any> = [
    () => require('playwright'),
    () => {
      const globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
      return require(path.join(globalRoot, 'playwright'));
    },
  ];
  for (const attempt of attempts) {
    try {
      const mod = attempt();
      if (mod?.chromium) return mod.chromium;
    } catch {
      // 尝试下一个解析路径
    }
  }
  throw new Error(
    '未找到 Playwright。请先执行：npm install -g playwright && npx playwright install chromium',
  );
}

const results: Array<{ name: string; ok: boolean; error?: string }> = [];

async function check(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    results.push({ name, ok: false, error: message });
    console.error(`  ✗ ${name}\n      ${message.split('\n').join('\n      ')}`);
  }
}

function checkSourceFacts(): void {
  console.log('\n[1/3] 源码与数据断言');
  void check('348 则答案均带合规的 ASCII 英文原文', () => {
    assert.equal(ORACLE_ANSWERS.length, 348);
    for (const item of ORACLE_ANSWERS) {
      assert.ok(item.original.length > 0, `${item.id} 缺少 original`);
      assert.equal(item.original.trim(), item.original, `${item.id} 首尾有空白`);
      assert.match(item.original, /^[\x20-\x7E]+$/, `${item.id} 含非 ASCII 字符: ${item.original}`);
      assert.ok(!item.original.includes('  '), `${item.id} 含连续空格: ${item.original}`);
    }
    const sampleEntry = ORACLE_ANSWERS.find((item) => item.id === 'p008');
    assert.equal(sampleEntry?.original, "DON'T BET ON IT");
  });

  void check('签卡背景墨色常量统一且取值克制（0.24 / 0.22）', () => {
    assert.equal(KEEPSAKE_BACKDROP_INK_OPACITY.light, 0.24);
    assert.equal(KEEPSAKE_BACKDROP_INK_OPACITY.dark, 0.22);
    assert.equal(getKeepsakeBackdropOpacity(true), 0.24);
    assert.equal(getKeepsakeBackdropOpacity(false), 0.22);
    assert.ok(KEEPSAKE_BACKDROP_INK_OPACITY.light > 0.15 && KEEPSAKE_BACKDROP_INK_OPACITY.light < 0.35);
    assert.ok(KEEPSAKE_BACKDROP_INK_OPACITY.dark > 0.15 && KEEPSAKE_BACKDROP_INK_OPACITY.dark < 0.35);
  });

  void check('package.json 已清理旧服务端脚本与无用依赖', () => {
    const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    assert.equal(pkg.scripts?.dev, 'vite --port=3000 --host=0.0.0.0');
    assert.equal(pkg.scripts?.start, undefined);
    assert.equal(pkg.scripts?.test, 'tsx --test src/utils/*.test.ts');
    assert.equal(pkg.scripts?.['test:e2e'], 'tsx scripts/e2e-check.ts');
    for (const dep of ['@google/genai', 'express', 'dotenv']) {
      assert.equal(pkg.dependencies?.[dep], undefined, `dependencies 仍含 ${dep}`);
      assert.equal(pkg.devDependencies?.[dep], undefined, `devDependencies 仍含 ${dep}`);
    }
  });
}

async function createPage(
  browser: any,
  baseUrl: string,
  mobile: boolean,
): Promise<{ context: any; page: any; errors: string[] }> {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: 'no-preference',
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error: Error) => errors.push(error.message));
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  // tsx/esbuild 的 keepNames 会给 evaluate 内的命名函数注入 __name 辅助调用
  await page.evaluate(() => {
    (window as unknown as Record<string, unknown>).__name = (fn: unknown) => fn;
  });
  return { context, page, errors };
}

async function openAnswer(page: any): Promise<void> {
  await page.locator('button:visible', { hasText: '翻开' }).first().click();
  await page.locator('[data-testid="answer-copy-text"]').waitFor({ state: 'visible', timeout: 6000 });
  await page.waitForTimeout(450);
}

async function readAnswerFields(page: any): Promise<{
  answer: string;
  original: string;
  fontStyle: string;
  fontFamily: string;
  lang: string;
  visible: boolean;
}> {
  return page.evaluate(() => {
    const answerEl = document.querySelector('[data-testid="answer-copy-text"]');
    const originalEl = document.querySelector<HTMLElement>('[data-testid="answer-original-text"]');
    const style = originalEl ? getComputedStyle(originalEl) : null;
    const rect = originalEl?.getBoundingClientRect();
    return {
      answer: answerEl?.textContent?.trim() ?? '',
      original: originalEl?.textContent?.trim() ?? '',
      fontStyle: style?.fontStyle ?? '',
      fontFamily: style?.fontFamily ?? '',
      lang: originalEl?.getAttribute('lang') ?? '',
      visible: Boolean(rect && rect.width > 0 && rect.height > 0),
    };
  });
}

function assertAnswerFields(fields: Awaited<ReturnType<typeof readAnswerFields>>): void {
  assert.equal(fields.lang, 'en');
  assert.equal(fields.fontStyle, 'italic');
  assert.match(fields.original, /^[\x20-\x7E]+$/, '英文原文应为纯 ASCII 可打印字符');
  assert.ok(fields.visible, '英文原文应可见');
  const paired = ORACLE_ANSWERS.some(
    (item) => item.answer === fields.answer && item.original === fields.original,
  );
  assert.ok(
    paired,
    `界面答案「${fields.answer}」与英文原文「${fields.original}」未能在数据表中配对`,
  );
}

async function finishReset(page: any): Promise<void> {
  await page.locator('[data-testid="factory-reset-open-btn"]').click();
  const confirmBtn = page.locator('[data-testid="factory-reset-confirm-btn"]');
  await confirmBtn.waitFor({ state: 'visible', timeout: 4000 });
  await page.waitForFunction(
    () => {
      const button = document.querySelector<HTMLButtonElement>(
        '[data-testid="factory-reset-confirm-btn"]',
      );
      return Boolean(button && !button.disabled);
    },
    undefined,
    { timeout: 9000 },
  );
  await page.waitForTimeout(150);
  await confirmBtn.click();
}

async function readBurnIsolation(page: any): Promise<{
  spread: { visibility: string; opacity: string } | null;
  tabs: { visibility: string; opacity: string } | null;
  dock: { visibility: string; opacity: string } | null;
  centerAlpha: number | null;
}> {
  return page.evaluate(() => {
    const stage = document.querySelector('[data-testid="book-stage"]');
    const read = (sel: string) => {
      const el = stage?.querySelector(sel);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { visibility: cs.visibility, opacity: cs.opacity };
    };
    const paperCanvas = stage?.querySelector<HTMLCanvasElement>(':scope > div.z-50 canvas');
    let centerAlpha: number | null = null;
    if (paperCanvas) {
      const ctx = paperCanvas.getContext('2d');
      if (ctx) {
        centerAlpha = ctx.getImageData(
          Math.floor(paperCanvas.width / 2),
          Math.floor(paperCanvas.height / 2),
          1,
          1,
        ).data[3];
      }
    }
    return {
      spread: read('.book-spread-inset'),
      tabs: read('.book-tabs-nav'),
      dock: read('[data-testid="portrait-camera-dock"]'),
      centerAlpha,
    };
  });
}

function assertBurnIsolation(
  isolation: Awaited<ReturnType<typeof readBurnIsolation>>,
  labels: string[],
): void {
  for (const label of labels) {
    const state = isolation[label as 'spread' | 'tabs' | 'dock'];
    assert.ok(state, `缺少 ${label} 元素`);
    assert.equal(state!.visibility, 'hidden', `${label} 应在焚书期间彻底隐藏，避免火下透出原书`);
    assert.equal(state!.opacity, '0', `${label} 应在焚书期间完全透明`);
  }
}

const HISTORY_SEED = [
  { q: '红题', fav: true, resolved: false, t: 5000, note: '苹果批注' },
  { q: '橙题', fav: false, resolved: true, t: 4000, note: '' },
  { q: '黄题', fav: true, resolved: true, t: 3000, note: '香蕉批注' },
  { q: '绿题', fav: false, resolved: false, t: 2000, note: '' },
  { q: '蓝题', fav: false, resolved: true, t: 1000, note: '' },
  { q: '紫题', fav: true, resolved: false, t: 900, note: '' },
  { q: '旧题', fav: false, resolved: false, t: 500, note: '' },
  { q: '更旧', fav: false, resolved: false, t: 100, note: '' },
];

function firstTwoQuestions(texts: string[]): string[] {
  // Preserve DOM order; unmatched rows surface as '(未匹配)' so failures show the real content
  return texts
    .slice(0, 2)
    .map((t) => HISTORY_SEED.find((s) => t.includes(s.q))?.q ?? '(未匹配)');
}

async function readTopQuestions(page: any, count = 2): Promise<string[]> {
  return page.evaluate((n: number) => {
    const items = Array.from(
      document.querySelectorAll('ul[aria-label="历史记录列表"] > li'),
    ).slice(0, n);
    return items.map((el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim());
  }, count);
}

async function verifyHistoryFeatures(browser: any, baseUrl: string): Promise<void> {
  // Use an isolated context: opening the book creates a real reading record,
  // which would otherwise pollute the seeded list being asserted
  const { context, page, errors } = await createPage(browser, baseUrl, false);
  try {
    await seedAndVerifyHistoryFeatures(page);
    await check('历史页功能全流程无未捕获页面报错', () => assert.deepEqual(errors, []));
  } finally {
    await context.close();
  }
}

async function seedAndVerifyHistoryFeatures(page: any): Promise<void> {
  // Seed a deterministic set of records through the legacy migration path
  const base = Date.UTC(2026, 5, 1, 12, 0, 0);
  const records = HISTORY_SEED.map((s, i) => ({
    id: `seed-${i}`,
    question: s.q,
    isSilentQuestion: false,
    answerId: `p${String((i % 348) + 1).padStart(3, '0')}`,
    page: (i % 174) + 1,
    chapterId: 'choice',
    answer: `答案样例${i}`,
    original: `ORIGINAL ANSWER ${i}`,
    note: s.note,
    keyword: '抉择',
    omen: '晨星',
    createdAt: base + s.t,
    isFavorite: s.fav,
    resolved: s.resolved,
    resolvedAt: s.resolved ? base + s.t + 60000 : undefined,
    plateIndex: i % 12,
  }));
  await page.evaluate((data: string) => {
    window.localStorage.clear();
    window.localStorage.setItem('book_of_answers_history_v1', data);
  }, JSON.stringify(records));
  await page.reload({ waitUntil: 'networkidle' });
  // tsx/esbuild 的 keepNames 会在 evaluate 中注入 __name；reload 后需重新注入
  await page.evaluate(() => {
    (window as unknown as Record<string, unknown>).__name = (fn: unknown) => fn;
  });
  await page.waitForFunction(
    () => window.localStorage.getItem('book_of_answers_history_v1') === null,
    undefined,
    { timeout: 15000 },
  );
  await page.waitForTimeout(800);

  // The tab bar is reachable both from the cover and the restored spread — do
  // NOT click 翻开 here, since answering would create an extra reading record
  await page.locator('button:visible', { hasText: '记录' }).first().click();
  await page.waitForTimeout(1100);

  // Guard against a polluted browser profile leaking unrelated records in
  const idbCount = await page.evaluate(
    () =>
      new Promise<number>((res) => {
        const open = window.indexedDB.open('book_of_answers_db_v1');
        open.onsuccess = () => {
          const db = open.result;
          try {
            const tx = db.transaction(['records'], 'readonly');
            const req = tx.objectStore('records').count();
            req.onsuccess = () => {
              db.close();
              res(req.result);
            };
          } catch {
            db.close();
            res(-1);
          }
        };
        open.onerror = () => res(-2);
      }),
  );
  await check('种子迁移后本地恰好包含种子记录（无环境污染）', () => {
    assert.equal(idbCount, HISTORY_SEED.length);
  });

  const initial = await readTopQuestions(page);
  await check('记录列表默认按最新在前排序', () => {
    assert.deepEqual(firstTwoQuestions(initial), ['红题', '橙题']);
  });

  // Toggle sort to oldest-first and back
  await page.locator('[data-testid="history-sort-toggle"]').click();
  await page.waitForTimeout(500);
  const oldestFirst = await readTopQuestions(page);
  await check('排序切换后按最旧在前排序', () => {
    assert.deepEqual(firstTwoQuestions(oldestFirst), ['更旧', '旧题']);
  });
  const sortOrder = await page.evaluate(() => {
    const btn = document.querySelector('[data-testid="history-sort-toggle"]');
    return btn?.getAttribute('data-sort-order') ?? '';
  });
  assert.equal(sortOrder, 'oldest');
  await page.locator('[data-testid="history-sort-toggle"]').click();
  await page.waitForTimeout(400);

  // Status filter: bookmarks only, then combine with "exclude resolved"
  await page.locator('[data-testid="history-filter-toggle"]').click();
  await page.waitForTimeout(300);
  await page.locator('[data-testid="history-filter-favorite-only"]').click();
  await page.waitForTimeout(450);
  const favOnly = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('ul[aria-label="历史记录列表"] > li'));
    const badge = document.querySelector('[data-testid="history-filter-badge"]');
    const count = document.querySelector('[data-testid="history-filter-result-count"]');
    return {
      texts: items.map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()),
      total: items.length,
      badge: badge?.textContent?.trim() ?? '',
      resultCount: count?.textContent?.trim() ?? '',
    };
  });
  await check('仅书签筛选生效并显示结果计数', () => {
    assert.ok(favOnly.texts.every((t: string) => t.includes('题')), '列表行应保留题干');
    assert.deepEqual(firstTwoQuestions(favOnly.texts), ['红题', '黄题']);
    assert.equal(favOnly.total, 3);
    assert.ok(favOnly.resultCount.length > 0, '筛选面板应显示结果数');
    assert.ok(favOnly.badge.length > 0 || favOnly.resultCount.length > 0, '筛选按钮应有徽标提示');
  });
  await page.locator('[data-testid="history-filter-resolved-exclude"]').click();
  await page.waitForTimeout(450);
  const favAndUnresolved = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('ul[aria-label="历史记录列表"] > li'));
    return items.map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim());
  });
  await check('书签且未解决的组合筛选生效', () => {
    assert.deepEqual(firstTwoQuestions(favAndUnresolved), ['红题', '紫题']);
    assert.equal(favAndUnresolved.length, 2);
  });
  await page.locator('[data-testid="history-filter-clear"]').click();
  await page.waitForTimeout(450);

  // Search history: commit a term, reuse it from the dropdown, then remove it
  await page.locator('[data-testid="history-search-toggle"]').click();
  await page.waitForTimeout(250);
  const input = page.locator('[data-testid="history-search-input"]');
  await input.fill('黄题');
  await page.waitForTimeout(950);
  await input.fill('');
  await page.waitForTimeout(350);
  await input.click();
  await page.waitForTimeout(300);
  const chips = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid="history-search-recent-item"]')).map(
      (el) => (el.textContent ?? '').trim(),
    ),
  );
  await check('最近搜索词下拉记录并复用', () => {
    assert.deepEqual(chips, ['黄题']);
  });
  await page.locator('[data-testid="history-search-recent-item"]').first().click();
  await page.waitForTimeout(550);
  const reused = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('ul[aria-label="历史记录列表"] > li'));
    return {
      texts: items.map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()),
      query: (document.querySelector<HTMLInputElement>('[data-testid="history-search-input"]')?.value ?? ''),
    };
  });
  await check('点击最近搜索词复用并过滤列表', () => {
    assert.equal(reused.query, '黄题');
    assert.equal(reused.texts.length, 1);
    assert.ok(reused.texts[0]?.includes('黄题'));
  });
  await input.fill('');
  await input.click();
  await page.waitForTimeout(250);
  await page.locator('[data-testid="history-search-recent-remove"]').first().click();
  await page.waitForTimeout(300);
  const chipsAfterRemove = await page.evaluate(
    () => document.querySelectorAll('[data-testid="history-search-recent-item"]').length,
  );
  const storedSearchHistory = await page.evaluate(
    (key: string) => window.localStorage.getItem(key),
    'book_of_answers_search_history_v1',
  );
  await check('最近搜索词可单条删除并持久化清空', () => {
    assert.equal(chipsAfterRemove, 0);
    assert.equal(storedSearchHistory === null || storedSearchHistory === '[]', true);
  });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  const histOrig = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('[data-testid="history-original-text"]');
    const rect = el?.getBoundingClientRect();
    const cs = el ? getComputedStyle(el) : null;
    return {
      text: el?.textContent?.trim() ?? '',
      lang: el?.getAttribute('lang') ?? '',
      fontStyle: cs?.fontStyle ?? '',
      visible: Boolean(rect && rect.width > 0 && rect.height > 0),
    };
  });
  await check('记录详情页以斜体展示对应英文原文', () => {
    assert.ok(histOrig.visible, 'history-original-text 应可见');
    assert.equal(histOrig.lang, 'en');
    assert.equal(histOrig.fontStyle, 'italic');
    assert.ok(histOrig.text.length > 0);
  });

  await page.screenshot({ path: path.join(OUT_DIR, 'desktop-history-features.png') });
}

async function verifyDesktop(browser: any, baseUrl: string): Promise<void> {
  console.log('\n[2/3] 桌面视口 1440×900');
  const { context, page, errors } = await createPage(browser, baseUrl, false);
  try {
    await openAnswer(page);
    const fields = await readAnswerFields(page);
    await check('答案页以小号斜体展示原书英文原文', () => assertAnswerFields(fields));
    await page.screenshot({ path: path.join(OUT_DIR, 'desktop-answer.png') });

    await page.locator('button:visible', { hasText: '关于' }).first().click();
    await page.waitForTimeout(950);
    const about = await page.evaluate(() => {
      const target = Array.from(document.querySelectorAll('.paper-page-left em')).find(
        (el) => el.textContent?.trim() === 'The Book of Answers',
      );
      const leftText = document.querySelector('.paper-page-left')?.textContent ?? '';
      const rect = target?.getBoundingClientRect();
      return {
        found: Boolean(target),
        fontStyle: target ? getComputedStyle(target).fontStyle : '',
        fontFamily: target ? getComputedStyle(target).fontFamily : '',
        visible: Boolean(rect && rect.width > 0 && rect.height > 0),
        mentionsOriginal: leftText.includes('每则均附英文原版'),
        emCount: document.querySelectorAll('.paper-page-left em').length,
        hasForceClearBtn: Boolean(document.querySelector('[data-testid="force-clear-cache-btn"]')),
      };
    });
    await check('关于页原书英文名为斜体、说明每则附英文原文并保留强制清缓存入口', () => {
      assert.ok(about.found, '未找到 .paper-page-left em 书名');
      assert.ok(about.emCount >= 2, '关于页两处英文原书名均应使用斜体 <em>');
      assert.equal(about.fontStyle, 'italic');
      assert.ok(about.visible, '关于页书名应可见');
      assert.ok(about.mentionsOriginal, '关于页应说明每则答案附英文原版对应页原文');
      assert.ok(about.hasForceClearBtn, '关于页应保留强制清空缓存按钮');
    });
    await page.screenshot({ path: path.join(OUT_DIR, 'desktop-about.png') });

    await verifyHistoryFeatures(browser, baseUrl);

    // verifyHistoryFeatures runs in an isolated context; this page returns to About
    await page.locator('button:visible', { hasText: '关于' }).first().click();
    await page.waitForTimeout(950);
    await finishReset(page);
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="book-stage"]')?.getAttribute('data-reset-anim') ===
        'burning',
      undefined,
      { timeout: 3000 },
    );
    await page.waitForTimeout(500);
    const burnState = await page.evaluate(() => {
      const stage = document.querySelector('[data-testid="book-stage"]');
      const assembly = stage?.querySelector('.book-assembly');
      const spread = stage?.querySelector('.book-spread-inset');
      const tabs = stage?.querySelector('.book-tabs-nav');
      const overlay = stage?.querySelector(':scope > div.z-50');
      const rect = (el: Element | null | undefined) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      };
      return {
        resetAnim: stage?.getAttribute('data-reset-anim') ?? '',
        assemblyBurning: assembly?.classList.contains('book-burning-vanish') ?? false,
        tabsInAssembly: Boolean(assembly && tabs && assembly.contains(tabs)),
        overlayCanvases: overlay?.querySelectorAll('canvas').length ?? 0,
        overlay: rect(overlay),
        spread: rect(spread),
        tabs: rect(tabs),
      };
    });
    await check('焚书时整书与侧边书签同步燃毁，燃烧层完整覆盖', () => {
      assert.equal(burnState.resetAnim, 'burning');
      assert.ok(burnState.assemblyBurning, '.book-assembly 应带 book-burning-vanish');
      assert.ok(burnState.tabsInAssembly, '.book-tabs-nav 应属于书本装配并随其淡出');
      assert.ok(burnState.overlayCanvases >= 2, '燃烧层应包含纸面与特效两张 canvas');
      const overlay = burnState.overlay;
      const spread = burnState.spread;
      const tabs = burnState.tabs;
      assert.ok(overlay && spread && tabs, '缺少燃烧层或目标元素');
      const covers = (
        outer: { left: number; top: number; right: number; bottom: number },
        inner: { left: number; top: number; right: number; bottom: number },
      ) =>
        outer.left <= inner.left + 1 &&
        outer.right >= inner.right - 1 &&
        outer.top <= inner.top + 1 &&
        outer.bottom >= inner.bottom - 1;
      assert.ok(covers(overlay, spread), `燃烧层未覆盖书页 ${JSON.stringify({ overlay, spread })}`);
      assert.ok(covers(overlay, tabs), `燃烧层未覆盖侧边书签 ${JSON.stringify({ overlay, tabs })}`);
    });
    const burnIsolation = await readBurnIsolation(page);
    await check('焚书时书页与侧边书签内联强隔离，火下不透出原书 DOM', () => {
      assertBurnIsolation(burnIsolation, ['spread', 'tabs']);
    });
    await page.screenshot({ path: path.join(OUT_DIR, 'desktop-burn.png') });
    await page.waitForTimeout(1400);
    const lateBurnIsolation = await readBurnIsolation(page);
    await check('焚书烧穿区域为不透明炭灰，侧边书签一并化为灰烬', () => {
      assert.equal(lateBurnIsolation.centerAlpha, 255, '烧穿处应为不透明炭灰而非透明空洞');
      assertBurnIsolation(lateBurnIsolation, ['spread', 'tabs']);
    });
    await page.screenshot({ path: path.join(OUT_DIR, 'desktop-burn-late.png') });

    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="book-stage"]')?.getAttribute('data-reset-anim') ===
        'idle',
      undefined,
      { timeout: 10000 },
    );
    await page.waitForTimeout(600);
    await page
      .locator('button:visible', { hasText: '翻开' })
      .first()
      .waitFor({ state: 'visible', timeout: 4000 });
    const storedHistory = await page.evaluate(
      (key: string) => window.localStorage.getItem(key),
      ORIGINAL_DB_KEY,
    );
    await check('焚书重生后回到封面且本地历史记录已清除', () => {
      assert.ok(
        storedHistory === null || storedHistory === '[]',
        `本地历史未清空: ${String(storedHistory)}`,
      );
    });

    await check('桌面全流程无未捕获页面报错', () => assert.deepEqual(errors, []));
  } finally {
    await context.close();
  }
}

async function verifyMobile(browser: any, baseUrl: string): Promise<void> {
  console.log('\n[3/3] 移动视口 390×844');
  const { context, page, errors } = await createPage(browser, baseUrl, true);
  try {
    await openAnswer(page);
    const fields = await readAnswerFields(page);
    await check('移动端答案页展示斜体英文原文', () => assertAnswerFields(fields));
    await page.screenshot({ path: path.join(OUT_DIR, 'mobile-answer.png') });

    await page.locator('button:visible', { hasText: '关于' }).first().click();
    await page.waitForTimeout(950);
    const aboutEm = await page.evaluate(() => {
      const target = Array.from(document.querySelectorAll('em')).find(
        (el) => el.textContent?.trim() === 'The Book of Answers',
      );
      return {
        found: Boolean(target),
        fontStyle: target ? getComputedStyle(target).fontStyle : '',
        fontFamily: target ? getComputedStyle(target).fontFamily : '',
        mentionsOriginal: (document.querySelector('.paper-page-left')?.textContent ?? '').includes(
          '每则均附英文原版',
        ),
      };
    });
    await check('移动端关于页英文名保持斜体与说明', () => {
      assert.ok(aboutEm.found, '未找到关于页 <em>The Book of Answers</em>');
      assert.equal(aboutEm.fontStyle, 'italic');
      assert.ok(aboutEm.mentionsOriginal, '关于页应说明每则答案附英文原版对应页原文');
    });

    const dockBefore = await page.locator('[data-testid="portrait-camera-dock"]').boundingBox();
    assert.ok(dockBefore, '移动端应渲染 portrait-camera-dock');

    await finishReset(page);
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="book-stage"]')?.getAttribute('data-reset-anim') ===
        'burning',
      undefined,
      { timeout: 3000 },
    );
    await page.waitForTimeout(500);
    const burnState = await page.evaluate(() => {
      const stage = document.querySelector('[data-testid="book-stage"]');
      const assembly = stage?.querySelector('.book-assembly');
      const spread = stage?.querySelector('.book-spread-inset');
      const tabs = stage?.querySelector('.book-tabs-nav');
      const dock = stage?.querySelector('[data-testid="portrait-camera-dock"]');
      const overlay = stage?.querySelector(':scope > div.z-50');
      const rect = (el: Element | null | undefined) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      };
      return {
        resetAnim: stage?.getAttribute('data-reset-anim') ?? '',
        assemblyBurning: assembly?.classList.contains('book-burning-vanish') ?? false,
        tabsInAssembly: Boolean(assembly && tabs && assembly.contains(tabs)),
        dockBurning: dock?.classList.contains('book-burning-vanish') ?? false,
        overlayCanvases: overlay?.querySelectorAll('canvas').length ?? 0,
        overlay: rect(overlay),
        spread: rect(spread),
        dock: rect(dock),
        tabs: rect(tabs),
      };
    });
    await check('焚书时移动端下方半页切换栏与书签一并燃毁并被覆盖', () => {
      assert.equal(burnState.resetAnim, 'burning');
      assert.ok(burnState.assemblyBurning, '.book-assembly 应带 book-burning-vanish');
      assert.ok(burnState.tabsInAssembly, '.book-tabs-nav 应属于书本装配并随其淡出');
      assert.ok(burnState.dockBurning, 'portrait-camera-dock 应带 book-burning-vanish');
      assert.ok(burnState.overlayCanvases >= 2, '燃烧层应包含纸面与特效两张 canvas');
      const overlay = burnState.overlay;
      const targets: Array<[string, { left: number; top: number; right: number; bottom: number } | null]> = [
        ['书页', burnState.spread],
        ['移动端切换栏', burnState.dock],
      ];
      // 竖屏下右缘书签导航可能被隐藏（尺寸为 0），仅在可见时校验覆盖
      if (burnState.tabs && burnState.tabs.right > burnState.tabs.left && burnState.tabs.bottom > burnState.tabs.top) {
        targets.push(['书签', burnState.tabs]);
      }
      assert.ok(overlay && targets.every(([, target]) => target), '缺少燃烧层或目标元素');
      for (const [label, target] of targets) {
        const rect = target!;
        const covered =
          overlay!.left <= rect.left + 1 &&
          overlay!.right >= rect.right - 1 &&
          overlay!.top <= rect.top + 1 &&
          overlay!.bottom >= rect.bottom - 1;
        assert.ok(
          covered,
          `燃烧层未覆盖${label} ${JSON.stringify({ overlay, rect })}`,
        );
      }
    });
    const burnIsolation = await readBurnIsolation(page);
    await check('焚书时书页、书签与移动端半页切换器内联强隔离', () => {
      assertBurnIsolation(burnIsolation, ['spread', 'tabs', 'dock']);
    });
    await page.screenshot({ path: path.join(OUT_DIR, 'mobile-burn.png') });
    await page.waitForTimeout(1400);
    const lateBurnIsolation = await readBurnIsolation(page);
    await check('移动端烧穿区域为不透明炭灰，底部切换器一并燃尽', () => {
      assert.equal(lateBurnIsolation.centerAlpha, 255, '烧穿处应为不透明炭灰而非透明空洞');
      assertBurnIsolation(lateBurnIsolation, ['spread', 'tabs', 'dock']);
    });
    await page.screenshot({ path: path.join(OUT_DIR, 'mobile-burn-late.png') });

    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="book-stage"]')?.getAttribute('data-reset-anim') ===
        'idle',
      undefined,
      { timeout: 10000 },
    );
    await page.waitForTimeout(600);
    await page
      .locator('button:visible', { hasText: '翻开' })
      .first()
      .waitFor({ state: 'visible', timeout: 4000 });
    await check('移动端全流程无未捕获页面报错', () => assert.deepEqual(errors, []));
  } finally {
    await context.close();
  }
}

interface FrameStats {
  frames: number;
  avg: number;
  p50: number;
  p95: number;
  max: number;
  over25: number;
  long: number[];
}

async function runPerfScenario(
  browser: any,
  baseUrl: string,
  mobile: boolean,
): Promise<void> {
  console.log(`\n[perf] ${mobile ? '移动 390×844' : '桌面 1440×900'} 帧间隔 / 长任务`);
  const { context, page, errors } = await createPage(browser, baseUrl, mobile);
  try {
    await page.evaluate(() => {
      const w = window as unknown as Record<string, any>;
      w.__startRec = () => {
        w.__frames = [];
        w.__long = [];
        let last = performance.now();
        w.__stop = false;
        const loop = (t: number) => {
          const delta = t - last;
          last = t;
          w.__frames.push(delta);
          if (!w.__stop) w.__raf = requestAnimationFrame(loop);
        };
        w.__raf = requestAnimationFrame(loop);
        try {
          w.__lt?.disconnect();
          w.__lt = new PerformanceObserver((list: PerformanceObserverEntryList) => {
            for (const entry of list.getEntries()) w.__long.push(Math.round(entry.duration));
          });
          w.__lt.observe({ type: 'longtask' });
        } catch {
          // 环境不支持 longtask 时忽略
        }
      };
      w.__stopRec = () => {
        w.__stop = true;
        cancelAnimationFrame(w.__raf);
        const frames: number[] = w.__frames.slice(2);
        const sorted = [...frames].sort((a, b) => a - b);
        const q = (p: number) =>
          sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0;
        const avg = frames.reduce((a, b) => a + b, 0) / (frames.length || 1);
        return {
          frames: frames.length,
          avg: Number(avg.toFixed(1)),
          p50: Number(q(0.5).toFixed(1)),
          p95: Number(q(0.95).toFixed(1)),
          max: Number(Math.max(0, ...frames).toFixed(1)),
          over25: frames.filter((x) => x > 25).length,
          long: w.__long,
        } satisfies FrameStats;
      };
    });

    const scenarios: Array<{ name: string; action?: () => Promise<void>; wait: number }> = [
      { name: 'idle', wait: 1500 },
      {
        name: 'open-book',
        action: async () => {
          await page.locator('button:visible', { hasText: '翻开' }).first().click();
        },
        wait: 1300,
      },
      {
        name: 'flip-again',
        action: async () => {
          await page.locator('button:visible', { hasText: '再翻壹页' }).first().click();
        },
        wait: 1300,
      },
      {
        name: 'tab-history',
        action: async () => {
          await page.locator('button:visible', { hasText: '记录' }).first().click();
        },
        wait: 1300,
      },
      {
        name: 'tab-about',
        action: async () => {
          await page.locator('button:visible', { hasText: '关于' }).first().click();
        },
        wait: 1300,
      },
    ];

    for (const scenario of scenarios) {
      await page.evaluate(() => (window as unknown as Record<string, any>).__startRec());
      if (scenario.action) await scenario.action();
      await page.waitForTimeout(scenario.wait);
      const stats: FrameStats = await page.evaluate(
        () => (window as unknown as Record<string, any>).__stopRec(),
      );
      console.log(
        `  ${scenario.name.padEnd(12)} avg ${String(stats.avg).padStart(5)}ms  p95 ${String(stats.p95).padStart(5)}ms  max ${String(stats.max).padStart(5)}ms  >25ms ${String(stats.over25).padStart(2)}  long ${JSON.stringify(stats.long)}`,
      );
    }

    // Factory reset burn
    await page.locator('[data-testid="factory-reset-open-btn"]').click();
    const confirmBtn = page.locator('[data-testid="factory-reset-confirm-btn"]');
    await page.waitForFunction(
      () => {
        const button = document.querySelector<HTMLButtonElement>(
          '[data-testid="factory-reset-confirm-btn"]',
        );
        return Boolean(button && !button.disabled);
      },
      undefined,
      { timeout: 9000 },
    );
    await page.evaluate(() => (window as unknown as Record<string, any>).__startRec());
    await confirmBtn.click();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT_DIR, `perf-${mobile ? 'mobile' : 'desktop'}-burn.png`) });
    await page.waitForTimeout(2600);
    const burnStats: FrameStats = await page.evaluate(
      () => (window as unknown as Record<string, any>).__stopRec(),
    );
    console.log(
      `  ${'reset-burn'.padEnd(12)} avg ${String(burnStats.avg).padStart(5)}ms  p95 ${String(burnStats.p95).padStart(5)}ms  max ${String(burnStats.max).padStart(5)}ms  >25ms ${String(burnStats.over25).padStart(2)}  long ${JSON.stringify(burnStats.long)}`,
    );
    if (errors.length > 0) {
      console.error(`  [perf] 页面报错：${errors.join(' | ')}`);
    }
  } finally {
    await context.close();
  }
}

async function main(): Promise<void> {
  checkSourceFacts();
  if (results.some((entry) => !entry.ok)) {
    console.error('\n源码断言未通过，终止浏览器验收。');
    process.exitCode = 1;
    return;
  }

  const { server, url } = await startStaticServer();
  const chromium = loadChromium();
  const launchOptions: Record<string, unknown> = {
    args: ['--no-sandbox', '--disable-gpu'],
  };
  const executableCandidates = [
    process.env.CHROMIUM_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].filter((candidate): candidate is string => Boolean(candidate));
  const executablePath = executableCandidates.find((candidate) => existsSync(candidate));
  if (executablePath) launchOptions.executablePath = executablePath;

  const browser = await chromium.launch(launchOptions);
  try {
    await verifyDesktop(browser, url);
    await verifyMobile(browser, url);
    if (WANT_PERF) {
      await runPerfScenario(browser, url, false);
      await runPerfScenario(browser, url, true);
    }
  } finally {
    await browser.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  const failed = results.filter((entry) => !entry.ok);
  console.log(`\n结果：${results.length - failed.length}/${results.length} 项通过`);
  if (failed.length > 0) {
    console.error('未通过项：');
    for (const entry of failed) console.error(`  - ${entry.name}: ${entry.error ?? ''}`);
    process.exitCode = 1;
  } else {
    console.log(`截图已输出到 ${path.relative(ROOT, OUT_DIR)}/`);
  }
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
