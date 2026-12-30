import test from 'node:test';
import assert from 'node:assert/strict';
import { BOOK_PLATES, pickMatchingPlateIndex, resolvePlateAsset } from './plates';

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
