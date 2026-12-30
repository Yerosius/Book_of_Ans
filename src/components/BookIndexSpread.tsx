import { ArrowUpRight, Shuffle } from 'lucide-react';
import { CHAPTERS, ORACLE_ANSWERS } from '../data/answers';
import type { ChapterId } from '../types/oracle';
import { toChineseUppercaseNumber } from '../utils/oracle';

interface BookIndexSpreadProps {
  selectedChapter: ChapterId | null;
  onDrawFromChapter: (chapterId: ChapterId | null) => void;
  onClearChapter: () => void;
}

function ChapterRow({
  chapterId,
  numeral,
  title,
  subtitle,
  isSelected,
  onSelect,
}: {
  chapterId: ChapterId;
  numeral: string;
  title: string;
  subtitle: string;
  isSelected: boolean;
  onSelect: (id: ChapterId) => void;
}) {
  const count = ORACLE_ANSWERS.filter((item) => item.chapterId === chapterId).length;
  return (
    <button
      type="button"
      onClick={() => onSelect(chapterId)}
      className={`group flex w-full cursor-pointer items-start justify-between gap-3 rounded-xl border-b px-2.5 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] [@media(max-height:540px)]:py-1.5 ${
        isSelected
          ? 'border-transparent bg-[#c29b5f]/12 dark:bg-[#d7b982]/14'
          : 'border-[#231d17]/10 hover:bg-[#8d6833]/6 dark:border-[#d7b982]/14 dark:hover:bg-[#d7b982]/8'
      }`}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[11px] text-[#5c5043] dark:text-[#98a2b4]">
          <span className="tracking-widest text-[#735222] dark:text-[#d7b982]">卷 {numeral}</span>
          <span aria-hidden="true">·</span>
          <span>{toChineseUppercaseNumber(count)} 则</span>
        </div>
        <h3 className="font-oracle mt-0.5 text-[16px] font-semibold tracking-wide text-[#231d17] group-hover:text-[#6b4d21] dark:text-[#f2ede2] dark:group-hover:text-[#ead19c] [@media(max-height:540px)]:text-[14px]">
          {title.replace(/^卷[一二三四五六壹贰叁肆伍陆]\s*·\s*/, '')}
        </h3>
        <p className="mt-0.5 text-xs leading-snug text-[#695f52] dark:text-[#8f99ab] [@media(max-height:540px)]:text-[11px]">
          {subtitle}
        </p>
      </div>
      <ArrowUpRight
        className="mt-2 h-4 w-4 shrink-0 text-[#8d6833]/75 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#6b4d21] dark:text-[#d7b982]/75 dark:group-hover:text-[#f0d8a4]"
        aria-hidden="true"
      />
    </button>
  );
}

export function BookIndexSpread({
  selectedChapter,
  onDrawFromChapter,
  onClearChapter,
}: BookIndexSpreadProps) {
  const leftChapters = CHAPTERS.slice(0, 3);
  const rightChapters = CHAPTERS.slice(3, 6);

  return (
    <div className="contents">
      {/* LEFT PAGE: Volumes I - III */}
      <section
        aria-label="目录左页"
        className="paper-page-left book-page-pad flex h-full min-h-0 flex-1 flex-col justify-between overflow-hidden rounded-l-[12px] text-[#231d17] dark:text-[#ece6d9]"
      >
        <div className="book-bar-top flex shrink-0 items-center justify-between border-b border-[#231d17]/10 text-xs text-[#5c5043] dark:border-[#d7b982]/14 dark:text-[#98a2b4]">
          <span className="tracking-widest">目录</span>
          <span className="text-[#735222] dark:text-[#d7b982]">
            共 {toChineseUppercaseNumber(ORACLE_ANSWERS.length)} 则
          </span>
        </div>

        <div className="paper-scroll my-2.5 flex min-h-0 flex-1 flex-col overflow-y-auto pr-1 [@media(max-height:540px)]:my-1.5">
          <div className="my-auto w-full">
            <h2 className="font-oracle mb-1.5 text-xl font-semibold tracking-wider text-[#231d17] dark:text-[#f2ede2] [@media(max-height:540px)]:text-base">
              陆卷索引
            </h2>
            <p className="mb-2.5 text-xs leading-relaxed text-[#6b6052] dark:text-[#8f99ab] [@media(max-height:540px)]:mb-1.5 [@media(max-height:540px)]:text-[11px]">
              轻点下方分卷，书页即翻至对应卷中答复。
            </p>

          <div className="border-t border-[#231d17]/10 dark:border-[#d7b982]/14">
            {leftChapters.map((ch) => (
              <ChapterRow
                key={ch.id}
                chapterId={ch.id}
                numeral={ch.numeral}
                title={ch.title}
                subtitle={ch.subtitle}
                isSelected={selectedChapter === ch.id}
                onSelect={onDrawFromChapter}
              />
            ))}
          </div>
          </div>
        </div>

        <div className="book-bar-bottom flex shrink-0 items-center justify-between border-t border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#8993a6]">
          <span className="tracking-wider opacity-80">答案之書</span>
          <span className="tabular-nums">引 · 壹</span>
        </div>
      </section>

      {/* RIGHT PAGE: Volumes IV - VI */}
      <section
        aria-label="目录右页"
        className="paper-page-right book-page-pad flex h-full min-h-0 flex-1 flex-col justify-between overflow-hidden rounded-r-[12px] text-[#231d17] dark:text-[#ece6d9]"
      >
        <div className="book-bar-top flex shrink-0 items-center justify-between border-b border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#98a2b4]">
          <span className="tracking-widest">分卷寻页</span>
          <button
            type="button"
            onClick={() => onDrawFromChapter(null)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#9b7439]/55 bg-gradient-to-b from-[#efe0be] to-[#e4cd9a] px-2.5 py-1 text-[11px] font-medium tracking-wider text-[#442d10] shadow-[inset_0_1px_0_rgba(255,252,245,0.7),0_1px_2px_rgba(116,84,36,0.12)] transition-colors hover:from-[#f5e8c9] hover:to-[#ebd5a4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:border-[#d7b982]/45 dark:bg-none dark:bg-[#d7b982]/14 dark:text-[#ead19c] dark:shadow-none dark:hover:border-[#d7b982]/75 dark:hover:bg-[#d7b982]/24"
          >
            <Shuffle className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>随机壹页</span>
          </button>
        </div>

        <div className="paper-scroll my-2.5 flex min-h-0 flex-1 flex-col overflow-y-auto pr-1 [@media(max-height:540px)]:my-1.5">
          <div className="my-auto w-full">
            <div className="border-t border-[#231d17]/10 dark:border-[#d7b982]/14">
              {rightChapters.map((ch) => (
                <ChapterRow
                  key={ch.id}
                  chapterId={ch.id}
                  numeral={ch.numeral}
                  title={ch.title}
                  subtitle={ch.subtitle}
                  isSelected={selectedChapter === ch.id}
                  onSelect={onDrawFromChapter}
                />
              ))}
            </div>

          </div>
        </div>

        <div className="book-bar-bottom flex shrink-0 items-center justify-between gap-2 border-t border-[#231d17]/10 text-xs text-[#6a5e50] dark:border-[#d7b982]/14 dark:text-[#8993a6]">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate">
              {selectedChapter
                ? `当前范围：${CHAPTERS.find((c) => c.id === selectedChapter)?.title ?? ''}`
                : '当前范围：全书'}
            </span>
            {selectedChapter ? (
              <button
                type="button"
                onClick={onClearChapter}
                className="shrink-0 cursor-pointer text-[#8d6833] underline-offset-4 transition-colors hover:text-[#6b4d21] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8d6833] dark:text-[#d7b982] dark:hover:text-[#f0d8a4]"
              >
                清除筛选
              </button>
            ) : null}
          </div>
          <span className="shrink-0 tabular-nums">引 · 贰</span>
        </div>
      </section>
    </div>
  );
}
