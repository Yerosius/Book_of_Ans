import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOK_PLATES,
  getRelatedPlateSrcs,
  pickMatchingPlateIndex,
  resolvePlateAsset,
  shouldSaveData,
} from './plates';

test('BOOK_PLATES includes 17 distinct copperplate engravings', () => {
  assert.equal(BOOK_PLATES.length, 17);
  const srcs = new Set(BOOK_PLATES.map((p) => p.src));
  assert.equal(srcs.size, 17);
});

test('pickMatchingPlateIndex matches poetic omens to corresponding engraving plates', () => {
  const scalesIdx = pickMatchingPlateIndex({ omen: '天平', keyword: '权衡', chapterId: 'choice' });
  assert.match(BOOK_PLATES[scalesIdx].src, /plate_scales_laurel/);

  const shipIdx = pickMatchingPlateIndex({ omen: '启航', keyword: '远行', chapterId: 'journey' });
  assert.match(BOOK_PLATES[shipIdx].src, /plate_ship_polestar/);

  const tideIdx = pickMatchingPlateIndex({ omen: '观潮', keyword: '静候', chapterId: 'timing' });
  assert.match(BOOK_PLATES[tideIdx].src, /plate_tide_moon/);

  const mirrorIdx = pickMatchingPlateIndex({ omen: '铜镜', keyword: '自省', chapterId: 'reflection' });
  assert.match(BOOK_PLATES[mirrorIdx].src, /plate_mirror_lotus/);

  const featherIdx = pickMatchingPlateIndex({ omen: '云停', keyword: '放下', chapterId: 'letting' });
  assert.match(BOOK_PLATES[featherIdx].src, /plate_feather_ginkgo/);

  const swallowsIdx = pickMatchingPlateIndex({ omen: '双弦', keyword: '因缘', chapterId: 'bond' });
  assert.ok(/plate_swallows_camellia|plate_lyre_breeze/.test(BOOK_PLATES[swallowsIdx].src));

  const sundialIdx = pickMatchingPlateIndex({ omen: '日晷', keyword: '刻度', chapterId: 'timing' });
  assert.match(BOOK_PLATES[sundialIdx].src, /plate_sundial_ivy/);

  const magpieIdx = pickMatchingPlateIndex({ omen: '喜鹊', keyword: '吉兆', chapterId: 'journey' });
  assert.match(BOOK_PLATES[magpieIdx].src, /plate_plum_magpie/);

  const inkIdx = pickMatchingPlateIndex({ omen: '砚台', keyword: '执笔', chapterId: 'choice' });
  assert.match(BOOK_PLATES[inkIdx].src, /plate_ink_scroll/);

  const mountainIdx = pickMatchingPlateIndex({ omen: '远山', keyword: '磐石', chapterId: 'timing' });
  assert.match(BOOK_PLATES[mountainIdx].src, /plate_mountain_pine/);

  const lyreIdx = pickMatchingPlateIndex({ omen: '清音', keyword: '共鸣', chapterId: 'reflection' });
  assert.match(BOOK_PLATES[lyreIdx].src, /plate_lyre_breeze/);

  const hearthIdx = pickMatchingPlateIndex({ omen: '廊檐', keyword: '春雨', chapterId: 'bond' });
  assert.match(BOOK_PLATES[hearthIdx].src, /plate_hearth_rain/);
});

test('resolvePlateAsset respects metadata matching even with older plateIndex', () => {
  const asset = resolvePlateAsset(0, 'old-id', { omen: '沙漏', keyword: '忍耐', chapterId: 'timing' });
  assert.match(asset.src, /plate_hourglass_flora/);
});

test('pickMatchingPlateIndex prioritizes exact 2-character omen matches over single-character overlaps', () => {
  const cases: Array<[string, string, RegExp]> = [
    ['定音', 'choice', /plate_lyre_breeze/],
    ['折笔', 'choice', /plate_ink_scroll/],
    ['执笔', 'choice', /plate_ink_scroll/],
    ['砚台', 'reflection', /plate_ink_scroll/],
    ['半月', 'letting', /plate_tide_moon/],
    ['暗流', 'choice', /plate_tide_moon/],
    ['石阶', 'choice', /plate_mountain_pine/],
    ['青云', 'journey', /plate_mountain_pine/],
  ];
  for (const [omen, chapterId, expected] of cases) {
    const idx = pickMatchingPlateIndex({ omen, chapterId: chapterId as 'choice' });
    assert.match(BOOK_PLATES[idx].src, expected, `Expected ${omen} to match ${expected}`);
  }
});

test('shouldSaveData honors saveData flag and 2G effectiveType', () => {
  assert.equal(shouldSaveData(undefined), false);
  assert.equal(shouldSaveData({ saveData: false, effectiveType: '4g' }), false);
  assert.equal(shouldSaveData({ saveData: true, effectiveType: '4g' }), true);
  assert.equal(shouldSaveData({ saveData: false, effectiveType: '2g' }), true);
  assert.equal(shouldSaveData({ saveData: false, effectiveType: 'slow-2g' }), true);
});

test('getRelatedPlateSrcs keeps current plate first and scopes strictly to shared chapters', () => {
  const target = BOOK_PLATES.find((p) => p.chapters.length === 1 && p.chapters[0] === 'bond')!;
  const related = getRelatedPlateSrcs(target);
  assert.equal(related[0], target.src);
  assert.ok(related.length > 1 && related.length < BOOK_PLATES.length);
  for (const src of related) {
    const plate = BOOK_PLATES.find((p) => p.src === src)!;
    assert.ok(plate.chapters.includes('bond'));
  }
});
