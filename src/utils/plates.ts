import type { ChapterId, OracleAnswer, ReadingRecord } from '../types/oracle';
import { resolveAppAssetUrl } from './appBase';

export interface BookPlateAsset {
  src: string;
  /** Neutral object-only plate name for display */
  title: string;
  alt: string;
  scaleClass: string;
  /** Keywords matched against omen / keyword / answer (2+ char exact terms outrank 1-char partial hits) */
  imageryPattern: RegExp;
  /** Chapters this copperplate harmonizes with as fallback */
  chapters: ChapterId[];
}

const RAW_BOOK_PLATES: BookPlateAsset[] = [
  {
    src: './src/assets/images/oracle_plate_sun_1798557575233.avif',
    title: '星盘与橄榄枝',
    alt: '铜版蚀刻星盘与橄榄枝纹样',
    scaleClass: 'scale-[1.48]',
    imageryPattern: /烈日|暖阳|晨光|晴风|星野|曙光|太阳|日|阳|星|晨|晴|暖|曙|晓|天|筹|荣/,
    chapters: ['choice', 'reflection'],
  },
  {
    src: './src/assets/images/plate_compass_moth_1798562150200.avif',
    title: '指南针与夜蛾',
    alt: '铜版蚀刻指南针与夜蛾纹样',
    scaleClass: 'scale-[1.54]',
    imageryPattern: /罗盘|北辰|岔路|转向|蓝图|尺规|准绳|指南|向|路|径|程|行|蛾|蝶|迷|步|标|探|寻|图|途/,
    chapters: ['journey', 'choice'],
  },
  {
    src: './src/assets/images/plate_hourglass_flora_1798562152785.avif',
    title: '沙漏与茉莉',
    alt: '铜版蚀刻沙漏与茉莉花叶纹样',
    scaleClass: 'scale-[1.56]',
    imageryPattern: /沙漏|流沙|朝露|素雪|寒霜|柳枝|沙|漏|时|候|待|露|花|枝|柳|草|茉|岁|久|耐|迟|早|暮|霜|雪|慢|缓/,
    chapters: ['timing'],
  },
  {
    src: './src/assets/images/plate_key_lantern_1798562152579.avif',
    title: '钥匙与提灯',
    alt: '铜版蚀刻钥匙与提灯纹样',
    scaleClass: 'scale-[1.78]',
    imageryPattern: /铜钥|明灯|探照|暗格|钥匙|提灯|钥|锁|灯|照|扉|门|启|明|开|解|答|锦/,
    chapters: ['journey', 'choice'],
  },
  {
    src: './src/assets/images/plate_owl_crescent_1798562152859.avif',
    title: '猫头鹰与新月',
    alt: '铜版蚀刻猫头鹰与新月松枝纹样',
    scaleClass: 'scale-[1.64]',
    imageryPattern: /暮霭|薄雾|薄冰|疏影|缄口|雁阵|夜|雾|霭|隐|静|眠|栖|雁|鸦|寒|冰|默|缄|孤/,
    chapters: ['reflection', 'timing'],
  },
  {
    src: './src/assets/images/plate_scales_laurel_1798616760222.avif',
    title: '天平与月桂',
    alt: '铜版蚀刻天平与月桂枝纹样',
    scaleClass: 'scale-[1.36]',
    imageryPattern: /天平|砝码|剑锋|残棋|签筹|权衡|衡|秤|剑|锋|断|决|取|舍|权|判|正|直|尺|重|妥/,
    chapters: ['choice', 'letting'],
  },
  {
    src: './src/assets/images/plate_swallows_camellia_1798616760939.avif',
    title: '双燕与山茶',
    alt: '铜版蚀刻双燕与山茶丝带纹样',
    scaleClass: 'scale-[1.30]',
    imageryPattern: /金缮|桥墩|封笺|重诺|针脚|春信|双燕|山茶|燕|结|缘|系|伴|同|情|吻|信|携|欢|宴|家|人|友|爱|合/,
    chapters: ['bond'],
  },
  {
    src: './src/assets/images/plate_tide_moon_1798616761890.avif',
    title: '弦月与鹦鹉螺',
    alt: '铜版蚀刻弦月潮汐与鹦鹉螺纹样',
    scaleClass: 'scale-[1.38]',
    imageryPattern: /观潮|潮鸣|顺潮|半月|暗流|春水|顺水|平波|长河|溪流|惊雷|潮汐|潮|浪|海|波|汐|螺|贝|汛|水|溪|流|河|涌|涨|退|雷/,
    chapters: ['timing', 'journey'],
  },
  {
    src: './src/assets/images/plate_feather_ginkgo_1798616761906.avif',
    title: '飞羽与银杏',
    alt: '铜版蚀刻飞羽银杏与蒲公英纹样',
    scaleClass: 'scale-[1.28]',
    imageryPattern: /云停|浮云|长风|逆风|蒲公英|银杏|飞羽|羽|叶|秋|风|吹|散|轻|放|离|辞|飞|漂|浮|梦|尘|絮|褪|空|逝/,
    chapters: ['letting'],
  },
  {
    src: './src/assets/images/plate_ship_polestar_1798616762311.avif',
    title: '帆船与灯塔',
    alt: '铜版蚀刻帆船与灯塔纹样',
    scaleClass: 'scale-[1.38]',
    imageryPattern: /启航|扬帆|停舟|北极|灯塔|帆船|舟|船|帆|航|泊|渡|岸|港|礁|岛|旅|乘|破/,
    chapters: ['journey'],
  },
  {
    src: './src/assets/images/plate_mirror_lotus_1798616762308.avif',
    title: '古镜与睡莲',
    alt: '铜版蚀刻古镜涟漪与睡莲纹样',
    scaleClass: 'scale-[1.38]',
    imageryPattern: /铜镜|古井|棱镜|微醺|睡莲|涟漪|镜|井|潭|池|莲|荷|映|省|观|澄|清|棱|透|悟|觉|自|魂|魄|真|虚|酒/,
    chapters: ['reflection'],
  },
  {
    src: './src/assets/images/plate_sundial_ivy_1798616999672.avif',
    title: '日晷与常春藤',
    alt: '铜版蚀刻日晷与常春藤纹样',
    scaleClass: 'scale-[1.36]',
    imageryPattern: /日晷|四季|年轮|钟摆|古碑|落幕|夕晖|蛰伏|初霁|晷|刻|光阴|时序|午|昼|藤|院|庭|石台/,
    chapters: ['timing'],
  },
  {
    src: './src/assets/images/plate_plum_magpie_1798616999355.avif',
    title: '喜鹊与梅枝',
    alt: '铜版蚀刻喜鹊与梅枝纹样',
    scaleClass: 'scale-[1.38]',
    imageryPattern: /喜鹊|新芽|朝霞|推窗|穗实|泥土|豁然|铜钱|梅枝|春风|枝头|梅|鹊|报喜|绽|盛|吉|喜|芳|春/,
    chapters: ['bond', 'journey'],
  },
  {
    src: './src/assets/images/plate_ink_scroll_1798616999693.avif',
    title: '竹简与毛笔',
    alt: '铜版蚀刻竹简毛笔与砚台纹样',
    scaleClass: 'scale-[1.24]',
    imageryPattern: /竹简|执笔|折笔|砚台|案卷|素纸|印记|毛笔|墨|书|笔|纸|砚|卷|契|签|章|竹/,
    chapters: ['choice', 'reflection'],
  },
  {
    src: './src/assets/images/plate_mountain_pine_1798616999230.avif',
    title: '松与山',
    alt: '铜版蚀刻松与山纹样',
    scaleClass: 'scale-[1.32]',
    imageryPattern: /远山|山径|野径|磐石|石阶|青云|孤松|山|峰|岭|崖|岩|松|苍|坚|登高|稳/,
    chapters: ['letting', 'journey'],
  },
  {
    src: './src/assets/images/plate_lyre_breeze_1798616998518.avif',
    title: '竖琴与风',
    alt: '铜版蚀刻竖琴与风纹样',
    scaleClass: 'scale-[1.34]',
    imageryPattern: /清音|定音|双弦|鼓点|沉钟|微澜|竖琴|共鸣|风声|琴|弦|乐|鸣|奏|歌|律|谐|麦|聆|音|声/,
    chapters: ['bond', 'reflection'],
  },
  {
    src: './src/assets/images/plate_hearth_rain_1798617000185.avif',
    title: '茶盏与雨',
    alt: '铜版蚀刻檐下烛灯茶盏与雨纹样',
    scaleClass: 'scale-[1.24]',
    imageryPattern: /春雨|烟雨|炉火|廊檐|归巢|奉茶|油伞|案灯|烛火|暖意|茶|盏|杯|檐|雨|烛|炉|火|安|归/,
    chapters: ['bond', 'timing'],
  },
];

export const BOOK_PLATES: BookPlateAsset[] = RAW_BOOK_PLATES.map((plate) => ({
  ...plate,
  src: resolveAppAssetUrl(plate.src),
}));

export type PlateMatchMeta = Partial<
  Pick<OracleAnswer, 'omen' | 'keyword' | 'answer' | 'chapterId'>
>;

function hashString(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function defaultRandom(): number {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return arr[0] / 0x100000000;
  }
  return Math.random();
}

function getBestMatchLength(pattern: RegExp, text: string): number {
  if (!text) return 0;
  const globalPattern = new RegExp(pattern.source, 'g');
  let best = 0;
  let match: RegExpExecArray | null;
  while ((match = globalPattern.exec(text)) !== null) {
    if (match[0].length > best) {
      best = match[0].length;
    }
    if (match[0].length === 0) {
      globalPattern.lastIndex += 1;
    }
  }
  return best;
}

/**
 * Matches the best copperplate etching index to an answer's poetic imagery
 * using longest-match weighting so exact 2-character motifs (e.g. 定音, 执笔, 暗流, 石阶)
 * reliably beat single-character incidental overlaps.
 */
export function pickMatchingPlateIndex(
  meta: PlateMatchMeta,
  randomFn?: () => number,
): number {
  const omen = meta.omen ?? '';
  const keyword = meta.keyword ?? '';
  const answer = meta.answer ?? '';
  const chapterId = meta.chapterId;

  let bestScore = -1;
  let bestIndices: number[] = [];

  for (let i = 0; i < BOOK_PLATES.length; i += 1) {
    const plate = BOOK_PLATES[i];
    let score = 0;

    const omenLen = getBestMatchLength(plate.imageryPattern, omen);
    if (omenLen >= 2) score += 12 + omenLen;
    else if (omenLen === 1) score += 4;

    const kwLen = getBestMatchLength(plate.imageryPattern, keyword);
    if (kwLen >= 2) score += 5 + kwLen;
    else if (kwLen === 1) score += 2;

    const ansLen = getBestMatchLength(plate.imageryPattern, answer);
    if (ansLen >= 2) score += 2;
    else if (ansLen === 1) score += 1;

    if (chapterId && plate.chapters.includes(chapterId)) {
      score += 1.8;
    }

    if (score > bestScore + 0.01) {
      bestScore = score;
      bestIndices = [i];
    } else if (Math.abs(score - bestScore) <= 0.01) {
      bestIndices.push(i);
    }
  }

  const pool = bestIndices.length > 0 ? bestIndices : [0];
  if (pool.length === 1) return pool[0];

  if (randomFn) {
    const clamped = Math.min(Math.max(randomFn(), 0), 0.9999999);
    return pool[Math.floor(clamped * pool.length)];
  }
  const seedStr = `${omen}|${keyword}|${answer}`;
  if (seedStr.length > 2) {
    return pool[hashString(seedStr) % pool.length];
  }
  return pool[Math.floor(defaultRandom() * pool.length)];
}

export function pickRandomPlateIndex(randomFn?: () => number): number {
  const r = randomFn ? randomFn() : defaultRandom();
  const clamped = Math.min(Math.max(r, 0), 0.9999999);
  return Math.floor(clamped * BOOK_PLATES.length);
}

export function resolvePlateAsset(
  plateIndex: number | undefined,
  fallbackSeed: string = '',
  meta?: PlateMatchMeta | ReadingRecord,
): BookPlateAsset {
  if (meta && (meta.omen || meta.keyword || meta.chapterId)) {
    return BOOK_PLATES[pickMatchingPlateIndex(meta)];
  }
  if (typeof plateIndex === 'number' && Number.isFinite(plateIndex)) {
    const idx = ((Math.round(plateIndex) % BOOK_PLATES.length) + BOOK_PLATES.length) % BOOK_PLATES.length;
    return BOOK_PLATES[idx];
  }
  if (!fallbackSeed) {
    return BOOK_PLATES[0];
  }
  return BOOK_PLATES[hashString(fallbackSeed) % BOOK_PLATES.length];
}

// Retain preloaded Image objects in memory so decoded bitmaps stay hot for instant page flips
const preloadedCache = new Map<string, HTMLImageElement>();

interface NetworkConnectionLike {
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * Detects user Save-Data preference or slow 2G connections so background
 * plate preloading can be skipped cleanly.
 */
export function shouldSaveData(
  connection: NetworkConnectionLike | undefined =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { connection?: NetworkConnectionLike }).connection
      : undefined,
): boolean {
  if (!connection) return false;
  if (connection.saveData) return true;
  return connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g';
}

/**
 * Returns the current copperplate src followed by plates sharing at least one chapter family.
 */
export function getRelatedPlateSrcs(currentPlate: BookPlateAsset): string[] {
  const family = new Set(currentPlate.chapters);
  const srcs = new Set<string>([currentPlate.src]);
  for (const plate of BOOK_PLATES) {
    if (plate.src === currentPlate.src) continue;
    if (plate.chapters.some((ch) => family.has(ch))) {
      srcs.add(plate.src);
    }
  }
  return Array.from(srcs);
}

/**
 * Eagerly preloads and decodes a copperplate engraving image so flipping
 * pages never flashes blank or waits on first-time network fetches.
 */
export function preloadPlateSrc(src: string, highPriority = false): Promise<void> {
  if (typeof window === 'undefined' || !src) return Promise.resolve();
  const existing = preloadedCache.get(src);
  if (existing) {
    if (highPriority && 'fetchPriority' in existing) {
      (existing as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high';
    }
    return existing.complete ? Promise.resolve() : new Promise((resolve) => {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => resolve(), { once: true });
    });
  }
  const img = new Image();
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  if (highPriority && 'fetchPriority' in img) {
    (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high';
  }
  preloadedCache.set(src, img);
  const loaded = new Promise<void>((resolve) => {
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => undefined).finally(resolve);
      } else {
        resolve();
      }
    };
    img.onerror = () => resolve();
  });
  img.src = src;
  return loaded;
}

/**
 * Preloads only the current plate and its same-chapter family during idle time,
 * skipping background fetches when Save-Data or slow 2G is active.
 */
export function preloadRelatedPlates(currentPlate: BookPlateAsset): void {
  if (typeof window === 'undefined' || shouldSaveData()) return;
  getRelatedPlateSrcs(currentPlate).forEach((src) => {
    void preloadPlateSrc(src);
  });
}

let preloadAllStarted = false;

/**
 * Warms all 17 copperplate engravings in small concurrent batches after initial
 * mount so any subsequent page flip displays its engraving instantly.
 */
export function preloadAllBookPlates(prioritySrc?: string): void {
  if (typeof window === 'undefined' || shouldSaveData() || preloadAllStarted) return;
  preloadAllStarted = true;

  const queue = BOOK_PLATES.map((p) => p.src).filter((s) => s !== prioritySrc);
  if (prioritySrc) {
    void preloadPlateSrc(prioritySrc, true);
  }

  const concurrency = 4;
  let index = 0;
  const runNext = () => {
    if (index >= queue.length) return;
    const src = queue[index];
    index += 1;
    void preloadPlateSrc(src).finally(runNext);
  };
  for (let i = 0; i < concurrency; i += 1) {
    runNext();
  }
}
