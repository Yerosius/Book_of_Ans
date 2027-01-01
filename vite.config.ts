import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const pkgPath = path.resolve(__dirname, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { version?: string };
  const appVersion = pkg.version?.trim() || '1.0.0';
  const nowIso = new Date().toISOString();
  const stamp = nowIso.replace(/[-:T]/g, '').slice(0, 12);
  const buildId = `${appVersion}-${stamp}`;

  return {
    base: './',
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
      __APP_BUILD_ID__: JSON.stringify(buildId),
      __APP_BUILT_AT__: JSON.stringify(nowIso),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: [
          'favicon.ico',
          'favicon-32x32.png',
          'apple-touch-icon.png',
          'og-image.jpg',
        ],
        manifest: {
          id: './',
          name: '答案之書',
          short_name: '答案之書',
          description: '一本纯前端的典雅答案之書。写下心中困惑或静默片刻，随机翻开纸页，支持书签、个人批注、同问对照与签卡导出。',
          lang: 'zh-CN',
          theme_color: '#140d08',
          background_color: '#140d08',
          display: 'standalone',
          start_url: './',
          scope: './',
          icons: [
            {
              src: './pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: './pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
          globIgnores: [
            '**/noto-serif-sc-extra-*.woff2',
            '**/noto-serif-sc-cyrillic-*.woff2',
            '**/noto-serif-sc-vietnamese-*.woff2',
            '**/assets/aistudio/**',
            'zh-hans/**',
            'zh-hant/**',
            'zh-hans.html',
            'zh-hant.html',
            '404.html',
          ],
          runtimeCaching: [
            {
              urlPattern: /\.woff2$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'book-fonts-cache',
                expiration: {
                  maxEntries: 140,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\.(?:avif|jpg|jpeg|webp)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'book-images-cache',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 90,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'emit-version-json',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) return;
          fs.writeFileSync(
            path.resolve(distDir, 'version.json'),
            JSON.stringify(
              {
                version: appVersion,
                buildId,
                builtAt: nowIso,
              },
              null,
              2,
            ) + '\n',
            'utf-8',
          );
        },
      },
      {
        name: 'emit-locale-routes',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          const indexPath = path.resolve(distDir, 'index.html');
          if (!fs.existsSync(indexPath)) return;
          const baseHtml = fs.readFileSync(indexPath, 'utf-8');

          // Static SPA + standalone fallback for GitHub Pages and deep unknown paths
          const fallbackMarkup = `
      <style>
        .boa-404{min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:24px;background:radial-gradient(ellipse 85% 75% at 38% 35%,#2b1a0e 0%,#160e08 62%,#0c0704 100%);font-family:"Noto Serif SC","Songti SC",Georgia,serif;box-sizing:border-box}
        .boa-404-card{position:relative;width:100%;max-width:720px;border-radius:14px;padding:36px 32px;background:#141a27;color:#f6f0e4;box-shadow:0 28px 72px rgba(0,0,0,.56);border:1px solid rgba(215,185,130,.55);box-sizing:border-box}
        html:not(.dark) .boa-404-card{background:#f6f1e4;color:#1e1b18;border-color:#b08d57}
        .boa-404-head{display:flex;justify-content:space-between;align-items:center;gap:8px;padding-bottom:14px;border-bottom:1px solid rgba(215,185,130,.2);font-size:12px;letter-spacing:.2em;color:#d7b982}
        html:not(.dark) .boa-404-head{border-bottom-color:rgba(35,29,23,.14);color:#8d6833}
        .boa-404-body{padding:28px 0;text-align:left}
        .boa-404-title{margin:0;font-size:clamp(1.75rem,3.2vw,2.35rem);font-weight:600;letter-spacing:.06em}
        .boa-404-sub{margin:6px 0 0;font-style:italic;font-size:13px;letter-spacing:.12em;color:#a8b1c4}
        html:not(.dark) .boa-404-sub{color:#7b6c58}
        .boa-404-copy{margin:16px 0 0;font-size:14px;line-height:1.85;color:#dce1ec;max-width:34rem}
        html:not(.dark) .boa-404-copy{color:#3c342b}
        .boa-404-foot{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;padding-top:18px;border-top:1px solid rgba(215,185,130,.2)}
        html:not(.dark) .boa-404-foot{border-top-color:rgba(35,29,23,.14)}
        .boa-404-brand{font-size:12px;letter-spacing:.18em;color:#9fa8ba}
        html:not(.dark) .boa-404-brand{color:#8a7a64}
        .boa-404-btn{display:inline-flex;align-items:center;min-height:44px;padding:10px 22px;border-radius:8px;background:#d7b982;color:#141a27;text-decoration:none;font-size:13px;font-weight:500;letter-spacing:.1em}
        html:not(.dark) .boa-404-btn{background:#1e1b18;color:#f6f1e4}
      </style>
      <div class="boa-404">
        <div class="boa-404-card">
          <div class="boa-404-head"><span>404 · 佚页未录</span><span>FOLIO NON INVENTUM</span></div>
          <div class="boa-404-body">
            <h1 class="boa-404-title">此页尚未刻录</h1>
            <p class="boa-404-sub">THIS PAGE REMAINS UNWRITTEN</p>
            <p class="boa-404-copy">你所寻的页码不在现存卷帙之中。或许路径偶误，或许此页本就留白；合卷重来，答案仍在下一翻页处。</p>
          </div>
          <div class="boa-404-foot">
            <span class="boa-404-brand">答案之書 · THE BOOK OF ANSWERS</span>
            <a id="boa-404-home-link" class="boa-404-btn" href="/">回到封面</a>
          </div>
        </div>
      </div>
      <script>
        try {
          var a = document.getElementById('boa-404-home-link');
          if (a) {
            var seg = window.location.pathname.split('/').filter(Boolean)[0] || '';
            if (/github\.io$/i.test(window.location.hostname) && seg && seg !== 'zh-hans' && seg !== 'zh-hant' && seg !== '404.html') {
              a.setAttribute('href', '/' + seg + '/');
            }
          }
        } catch (e) {}
      </script>`;
          fs.writeFileSync(
            path.resolve(distDir, '404.html'),
            baseHtml.replace('<div id="root"></div>', `<div id="root">${fallbackMarkup}</div>`),
            'utf-8',
          );

          const locales = [
            { slug: 'zh-hans', htmlLang: 'zh-Hans' },
            { slug: 'zh-hant', htmlLang: 'zh-Hant' },
          ] as const;

          for (const locale of locales) {
            const localizedHtml = baseHtml.replace(
              /<html\s+lang="[^"]*"/i,
              `<html lang="${locale.htmlLang}"`,
            );

            // Clean root-level route (/zh-hans & /zh-hant served by static hosts without trailing slash)
            fs.writeFileSync(
              path.resolve(distDir, `${locale.slug}.html`),
              localizedHtml,
              'utf-8',
            );

            // Subdirectory route (/zh-hans/ & /zh-hant/) with adjusted ../ relative asset links
            const subdirPath = path.resolve(distDir, locale.slug);
            fs.mkdirSync(subdirPath, { recursive: true });
            const subdirHtml = localizedHtml
              .replace(
                /<head>/i,
                '<head>\n    <script>window.__BOOK_SUBDIR_ENTRY__=true;</script>',
              )
              .replace(/(href|src|content)="\.\//g, '$1="../');
            fs.writeFileSync(path.resolve(subdirPath, 'index.html'), subdirHtml, 'utf-8');
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react', 'qrcode', 'workbox-window', 'opencc-js'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
