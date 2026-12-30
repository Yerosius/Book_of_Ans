import { useState } from 'react';
import { Monitor, Moon, Music, Sun, Volume2, VolumeX } from 'lucide-react';
import { ORACLE_ANSWERS } from '../data/answers';
import { OMEN_CATALOG_GROUPS } from '../data/omenCatalog';
import type { ThemePreference } from '../types/oracle';
import { toChineseUppercaseNumber } from '../utils/oracle';
import { BOOK_PLATES } from '../utils/plates';
import { PWAInstallButton } from './PWAInstallButton';

interface BookAboutSpreadProps {
  isPortrait?: boolean;
  soundEnabled: boolean;
  musicEnabled: boolean;
  themePreference: ThemePreference;
  onToggleSound: () => void;
  onToggleMusic: () => void;
  onChangeTheme: (pref: ThemePreference) => void;
}

const THEME_OPTIONS: Array<{ id: ThemePreference; label: string; Icon: typeof Monitor }> = [
  { id: 'auto', label: '自动', Icon: Monitor },
  { id: 'light', label: '浅色', Icon: Sun },
  { id: 'dark', label: '深色', Icon: Moon },
];

export function BookAboutSpread({
  isPortrait = false,
  soundEnabled,
  musicEnabled,
  themePreference,
  onToggleSound,
  onToggleMusic,
  onChangeTheme,
}: BookAboutSpreadProps) {
  const [leftTab, setLeftTab] = useState<'colophon' | 'catalog'>('colophon');

  return (
    <div className="contents">
      {/* LEFT PAGE: Colophon / Pure-taxonomy Omen Catalog */}
      <section
        aria-label="关于左页"
        className="paper-page-left book-page-pad flex h-full min-h-0 flex-1 flex-col justify-between overflow-hidden rounded-l-[12px] text-[#231d17] dark:text-[#ece6d9]"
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
                则答复，按主题重编陆卷，页码与原书对应；每次翻页皆为独立随机抽取，如实还原实体书翻阅之感。
              </p>
              <p>
                在封面写下心中所问或直接点{isPortrait ? '下方' : '右侧'}书签「翻开」见答；内页亦可点「再问一题」合卷重问，或点「再翻一页」续占此问。
              </p>
              <div className="space-y-1.5 border-t border-[#231d17]/10 pt-2 text-[11.5px] leading-[1.58] text-[#5c5043] dark:border-[#d7b982]/14 dark:text-[#98a2b4] [@media(max-height:540px)]:space-y-1 [@media(max-height:540px)]:pt-1.5 [@media(max-height:540px)]:text-[11px]">
                <p>
                  <span className="font-medium text-[#3a332a] dark:text-[#cfd5e0]">著作权：</span>
                  原著《解答之書》（The Book of Answers）著作权归原作者卡罗尔·博尔特（Carol Bolt）及原出版方所有。本页内容仅作个人研习与灵感启发，不构成医疗、法律或财务建议。
                </p>
                <p>
                  <span className="font-medium text-[#3a332a] dark:text-[#cfd5e0]">隐私政策：</span>
                  纯前端离线运行，不设账号、Cookie 或第三方追踪；字体与资源全部本地自托管，不向外部字体服务器发送请求或暴露 IP（符合欧盟 GDPR 原则）。提问记录、书签与批注仅保存在当前浏览器本地，可随时删除或清空。
                </p>
                <p>
                  <span className="font-medium text-[#3a332a] dark:text-[#cfd5e0]">开源许可：</span>
                  本项目源代码遵循{' '}
                  <a
                    href="https://github.com/Yerosius/Book_of_Ans/blob/main/LICENSE"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-[#735222]/40 underline-offset-2 transition-colors hover:text-[#231d17] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#735222] dark:decoration-[#d7b982]/40 dark:hover:text-[#f2ede2] dark:focus-visible:ring-[#d7b982]"
                  >
                    MIT 协议
                  </a>
                  （不含原书正文与图像资源）。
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
          <div className="flex items-center gap-2.5">
            <span className="tracking-wider opacity-80">答案之書</span>
            <a
              href="https://github.com/Yerosius/Book_of_Ans"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="访问 GitHub 仓库"
              title="访问 GitHub 仓库"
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
          </div>
          <span>跋 · 壹</span>
        </div>
      </section>

      {/* RIGHT PAGE: Reading Preferences (Theme, Flip Sound, Background Music) */}
      <section
        aria-label="设置右页"
        className="paper-page-right book-page-pad flex h-full min-h-0 flex-1 flex-col justify-between overflow-hidden rounded-r-[12px] text-[#231d17] dark:text-[#ece6d9]"
      >
        <div className="book-bar-top flex shrink-0 items-center justify-between border-b border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#98a2b4]">
          <span className="tracking-widest">阅读设置</span>
          <span className="text-[#8d6833] dark:text-[#d7b982]">偏好</span>
        </div>

        <div className="paper-scroll my-2.5 flex min-h-0 flex-1 flex-col overflow-y-auto pr-1 [@media(max-height:540px)]:my-1.5">
          <div className="my-auto w-full space-y-5 [@media(max-height:540px)]:space-y-3">
          {/* Theme Mode: Auto / Light / Dark */}
          <div className="space-y-2.5 border-b border-[#231d17]/10 pb-4 dark:border-[#d7b982]/14 [@media(max-height:540px)]:pb-3">
            <div>
              <p className="text-sm font-medium text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-xs">
                外观主题
              </p>
              <p className="mt-0.5 text-xs text-[#6b6052] dark:text-[#8f99ab] [@media(max-height:540px)]:text-[11px]">
                切换内页与签卡的浅色或曜夜配色
              </p>
            </div>
            <div
              role="group"
              aria-label="选择外观主题"
              className="grid grid-cols-3 gap-2"
            >
              {THEME_OPTIONS.map(({ id, label, Icon }) => {
                const isActive = themePreference === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => onChangeTheme(id)}
                    className={`inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] [@media(max-height:540px)]:min-h-[32px] ${
                      isActive
                        ? 'border-[#b58c4c] bg-gradient-to-b from-[#efe0be] to-[#e4cd9a] font-medium text-[#442d10] shadow-[inset_0_1px_0_rgba(255,252,245,0.7),0_1px_3px_rgba(116,84,36,0.12)] dark:border-[#d7b982] dark:bg-none dark:bg-[#d7b982] dark:text-[#121722] dark:shadow-none'
                        : 'border-[#8d6833]/24 bg-[#fbf7ee]/65 text-[#5a4b38] hover:border-[#8d6833]/55 hover:bg-[#f2e8d4] dark:border-[#d7b982]/20 dark:bg-transparent dark:text-[#c5cddb] dark:hover:border-[#d7b982]/55 dark:hover:bg-[#d7b982]/10'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Sound effects & looping piano music */}
          <div className="space-y-2.5">
            <div>
              <p className="text-sm font-medium text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-xs">
                声音与伴奏
              </p>
              <p className="mt-0.5 text-xs text-[#6b6052] dark:text-[#8f99ab] [@media(max-height:540px)]:text-[11px]">
                翻页纸声与轻柔背景伴奏
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onToggleSound}
                aria-pressed={soundEnabled}
                className={`flex min-h-[42px] cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-left text-xs transition-colors [@media(max-height:540px)]:min-h-[34px] [@media(max-height:540px)]:py-1.5 ${
                  soundEnabled
                    ? 'border-[#b58c4c] bg-gradient-to-b from-[#efe0be] to-[#e4cd9a] text-[#442d10] shadow-[inset_0_1px_0_rgba(255,252,245,0.7),0_1px_3px_rgba(116,84,36,0.12)] dark:border-[#d7b982] dark:bg-none dark:bg-[#d7b982] dark:text-[#121722] dark:shadow-none'
                    : 'border-[#8d6833]/24 bg-[#fbf7ee]/65 text-[#5a4b38] hover:border-[#8d6833]/55 hover:bg-[#f2e8d4] dark:border-[#d7b982]/22 dark:bg-transparent dark:text-[#b2bac9] dark:hover:bg-[#d7b982]/10'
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
                className={`flex min-h-[42px] cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-left text-xs transition-colors [@media(max-height:540px)]:min-h-[34px] [@media(max-height:540px)]:py-1.5 ${
                  musicEnabled
                    ? 'border-[#b58c4c] bg-gradient-to-b from-[#efe0be] to-[#e4cd9a] text-[#442d10] shadow-[inset_0_1px_0_rgba(255,252,245,0.7),0_1px_3px_rgba(116,84,36,0.12)] dark:border-[#d7b982] dark:bg-none dark:bg-[#d7b982] dark:text-[#121722] dark:shadow-none'
                    : 'border-[#8d6833]/24 bg-[#fbf7ee]/65 text-[#5a4b38] hover:border-[#8d6833]/55 hover:bg-[#f2e8d4] dark:border-[#d7b982]/22 dark:bg-transparent dark:text-[#b2bac9] dark:hover:bg-[#d7b982]/10'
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
