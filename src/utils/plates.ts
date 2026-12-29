export interface BookPlateAsset {
  src: string;
  alt: string;
  scaleClass: string;
}

export const BOOK_PLATES: BookPlateAsset[] = [
  {
    src: './src/assets/images/oracle_plate_sun_1798557575233.jpg',
    alt: '铜版蚀刻星盘与橄榄枝纹样',
    scaleClass: 'scale-[1.48]',
  },
  {
    src: './src/assets/images/plate_compass_moth_1798562150200.jpg',
    alt: '铜版蚀刻指南针与夜蛾纹样',
    scaleClass: 'scale-[1.54]',
  },
  {
    src: './src/assets/images/plate_hourglass_flora_1798562152785.jpg',
    alt: '铜版蚀刻沙漏与茉莉花叶纹样',
    scaleClass: 'scale-[1.56]',
  },
  {
    src: './src/assets/images/plate_key_lantern_1798562152579.jpg',
    alt: '铜版蚀刻钥匙与微光提灯纹样',
    scaleClass: 'scale-[1.78]',
  },
  {
    src: './src/assets/images/plate_owl_crescent_1798562152859.jpg',
    alt: '铜版蚀刻猫头鹰与新月松枝纹样',
    scaleClass: 'scale-[1.64]',
  },
];

export function pickRandomPlateIndex(randomFn?: () => number): number {
  let r: number;
  if (randomFn) {
    r = randomFn();
  } else if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    r = arr[0] / 0x100000000;
  } else {
    r = Math.random();
  }
  const clamped = Math.min(Math.max(r, 0), 0.9999999);
  return Math.floor(clamped * BOOK_PLATES.length);
}

export function resolvePlateAsset(
  plateIndex: number | undefined,
  fallbackSeed: string = '',
): BookPlateAsset {
  if (typeof plateIndex === 'number' && Number.isFinite(plateIndex)) {
    const idx = ((Math.round(plateIndex) % BOOK_PLATES.length) + BOOK_PLATES.length) % BOOK_PLATES.length;
    return BOOK_PLATES[idx];
  }
  if (!fallbackSeed) {
    return BOOK_PLATES[0];
  }
  let hash = 0;
  for (let i = 0; i < fallbackSeed.length; i += 1) {
    hash = (hash * 31 + fallbackSeed.charCodeAt(i)) >>> 0;
  }
  return BOOK_PLATES[hash % BOOK_PLATES.length];
}
