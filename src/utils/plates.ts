import type { ChapterId, OracleAnswer, ReadingRecord } from '../types/oracle';

export interface BookPlateAsset {
  src: string;
  alt: string;
  scaleClass: string;
  /** Keywords matched against omen / keyword / answer for poetic imagery alignment */
  imageryPattern: RegExp;
  /** Chapters this copperplate harmonizes with as fallback */
  chapters: ChapterId[];
}

export const BOOK_PLATES: BookPlateAsset[] = [
  {
    src: './src/assets/images/oracle_plate_sun_1798557575233.jpg',
    alt: '铜版蚀刻星盘与橄榄枝纹样',
    scaleClass: 'scale-[1.48]',
    imageryPattern: /日|阳|星|晨|霁|光|晷|晴|暖|曙|晓|天|筹|音|诺|准|绳|规|吉|荣/,
    chapters: ['choice', 'bond', 'reflection'],
  },
  {
    src: './src/assets/images/plate_compass_moth_1798562150200.jpg',
    alt: '铜版蚀刻指南针与夜蛾纹样',
    scaleClass: 'scale-[1.54]',
    imageryPattern: /向|路|径|岔|程|行|蛾|蝶|迷|转|步|标|探|寻|图|途|归|远|野|策/,
    chapters: ['journey', 'choice'],
  },
  {
    src: './src/assets/images/plate_hourglass_flora_1798562152785.jpg',
    alt: '铜版蚀刻沙漏与茉莉花叶纹样',
    scaleClass: 'scale-[1.56]',
    imageryPattern: /沙|漏|时|候|待|露|芽|花|春|枝|柳|草|茉|刻|岁|久|耐|迟|早|暮|霜|雪|慢|缓/,
    chapters: ['timing', 'bond'],
  },
  {
    src: './src/assets/images/plate_key_lantern_1798562152579.jpg',
    alt: '铜版蚀刻钥匙与微光提灯纹样',
    scaleClass: 'scale-[1.78]',
    imageryPattern: /钥|锁|灯|烛|火|炉|照|案|扉|门|启|明|开|解|答|锦|卷|简|笔|墨|纸|砚|印|廊|檐/,
    chapters: ['journey', 'choice', 'reflection'],
  },
  {
    src: './src/assets/images/plate_owl_crescent_1798562152859.jpg',
    alt: '铜版蚀刻猫头鹰与新月松枝纹样',
    scaleClass: 'scale-[1.64]',
    imageryPattern: /夜|月|松|林|雾|霭|影|暗|隐|静|眠|听|栖|鸟|鹊|雁|鸦|寒|冰|默|缄|孤|疏/,
    chapters: ['reflection', 'timing', 'letting'],
  },
  {
    src: './src/assets/images/plate_scales_laurel_1798616760222.jpg',
    alt: '铜版蚀刻天平与月桂枝纹样',
    scaleClass: 'scale-[1.36]',
    imageryPattern: /衡|秤|天平|砝码|筹|剑|锋|断|决|取|舍|权|判|正|直|尺|磐|石|稳|重|定|妥|规/,
    chapters: ['choice', 'letting'],
  },
  {
    src: './src/assets/images/plate_swallows_camellia_1798616760939.jpg',
    alt: '铜版蚀刻双燕与山茶丝带纹样',
    scaleClass: 'scale-[1.30]',
    imageryPattern: /燕|鹊|茶|弦|双|结|缘|系|伴|同|和|情|心|吻|信|携|巢|欢|宴|奉|针|家|人|友|爱|合/,
    chapters: ['bond'],
  },
  {
    src: './src/assets/images/plate_tide_moon_1798616761890.jpg',
    alt: '铜版蚀刻弦月潮汐与鹦鹉螺纹样',
    scaleClass: 'scale-[1.38]',
    imageryPattern: /潮|浪|海|波|汐|螺|贝|汛|水|溪|流|河|雨|涌|涨|退|雷|云|春水|顺水|烟雨|半月|暗流/,
    chapters: ['timing', 'journey'],
  },
  {
    src: './src/assets/images/plate_feather_ginkgo_1798616761906.jpg',
    alt: '铜版蚀刻飞羽银杏与蒲公英纹样',
    scaleClass: 'scale-[1.28]',
    imageryPattern: /羽|叶|秋|风|吹|散|轻|放|离|辞|飞|漂|浮|梦|烟|尘|絮|折|褪|空|逝|舍|停|云停/,
    chapters: ['letting'],
  },
  {
    src: './src/assets/images/plate_ship_polestar_1798616762311.jpg',
    alt: '铜版蚀刻帆船北极星与灯塔纹样',
    scaleClass: 'scale-[1.38]',
    imageryPattern: /舟|船|帆|航|启|泊|渡|北极|岸|港|礁|岛|旅|远山|长风|顺风|逆风|星野|乘|破|扬帆|停舟|启航/,
    chapters: ['journey'],
  },
  {
    src: './src/assets/images/plate_mirror_lotus_1798616762308.jpg',
    alt: '铜版蚀刻古镜涟漪与睡莲纹样',
    scaleClass: 'scale-[1.38]',
    imageryPattern: /镜|井|潭|池|莲|荷|涟|漪|映|省|观|澄|清|棱|透|悟|觉|自|魂|魄|真|虚|素|酒|微醺/,
    chapters: ['reflection'],
  },
  {
    src: './src/assets/images/plate_sundial_ivy_1798616999672.jpg',
    alt: '铜版蚀刻日晷与常春藤纹样',
    scaleClass: 'scale-[1.36]',
    imageryPattern: /日晷|晷|刻|影|光阴|时序|午|昼|晒|常春|藤|院|庭|石台|初霁/,
    chapters: ['timing', 'reflection'],
  },
  {
    src: './src/assets/images/plate_plum_magpie_1798616999355.jpg',
    alt: '铜版蚀刻喜鹊与梅枝纹样',
    scaleClass: 'scale-[1.38]',
    imageryPattern: /喜鹊|梅|鹊|报喜|新芽|绽|盛|吉|喜|春风|枝头|芳|花开|欢/,
    chapters: ['bond', 'journey'],
  },
  {
    src: './src/assets/images/plate_ink_scroll_1798616999693.jpg',
    alt: '铜版蚀刻竹简毛笔与砚台纹样',
    scaleClass: 'scale-[1.24]',
    imageryPattern: /竹简|执笔|折笔|砚台|案卷|素纸|印记|墨|书|笔|纸|砚|卷|契|签|章|竹/,
    chapters: ['choice', 'reflection'],
  },
  {
    src: './src/assets/images/plate_mountain_pine_1798616999230.jpg',
    alt: '铜版蚀刻远山青云与孤松纹样',
    scaleClass: 'scale-[1.32]',
    imageryPattern: /远山|山径|磐石|石阶|青云|山|峰|岭|崖|岩|松|岭头|苍|坚|登高|稳/,
    chapters: ['timing', 'letting', 'journey'],
  },
  {
    src: './src/assets/images/plate_lyre_breeze_1798616998518.jpg',
    alt: '铜版蚀刻古竖琴与清风纹样',
    scaleClass: 'scale-[1.34]',
    imageryPattern: /清音|定音|双弦|琴|弦|乐|鸣|奏|歌|律|谐|共鸣|风声|麦|聆/,
    chapters: ['bond', 'reflection'],
  },
  {
    src: './src/assets/images/plate_hearth_rain_1798617000185.jpg',
    alt: '铜版蚀刻檐下烛灯茶盏与春雨纹样',
    scaleClass: 'scale-[1.24]',
    imageryPattern: /春雨|烟雨|炉火|廊檐|归巢|奉茶|茶|盏|杯|檐|雨夜|烛火|暖意|案灯|安|归/,
    chapters: ['bond', 'timing'],
  },
];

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

/**
 * Matches the best copperplate etching index to an answer's poetic imagery
 * (omen > keyword > answer text > chapter affinity), so each spread resonates visually.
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

    if (omen && plate.imageryPattern.test(omen)) score += 6;
    if (keyword && plate.imageryPattern.test(keyword)) score += 3;
    if (answer && plate.imageryPattern.test(answer)) score += 1.5;
    if (chapterId && plate.chapters.includes(chapterId)) score += 2.2;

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
  // Stable hash when no RNG supplied, otherwise crisp random pick among tied top matches
  const seedStr = `${omen}|${keyword}|${answer}`;
  if (seedStr.length > 2 && !randomFn) {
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
