import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildScriptPathname,
  stripScriptFromPathname,
  convertToScript,
  detectSystemScript,
  isValidScriptPreference,
  parseScriptFromPathname,
  resolveEffectiveScript,
} from './i18n';

test('detectSystemScript distinguishes Traditional and Simplified Chinese browser preferences', () => {
  assert.equal(detectSystemScript(['zh-TW']), 'zh-hant');
  assert.equal(detectSystemScript(['zh-HK', 'en-US']), 'zh-hant');
  assert.equal(detectSystemScript(['zh-Hant-SG']), 'zh-hant');
  assert.equal(detectSystemScript(['zh-CN']), 'zh-hans');
  assert.equal(detectSystemScript(['zh-Hans-TW']), 'zh-hans');
  assert.equal(detectSystemScript(['en-US']), 'zh-hans');
});

test('parseScriptFromPathname and buildScriptPathname normalize zh-hans/zh-hant URLs without trailing slash', () => {
  assert.equal(parseScriptFromPathname('/'), null);
  assert.equal(parseScriptFromPathname('/zh-hans'), 'zh-hans');
  assert.equal(parseScriptFromPathname('/zh-hant/'), 'zh-hant');
  assert.equal(parseScriptFromPathname('/zh-hant.html'), 'zh-hant');
  assert.equal(parseScriptFromPathname('/ZH-HANT/about'), 'zh-hant');
  assert.equal(parseScriptFromPathname('/other'), null);
  assert.equal(parseScriptFromPathname('/Book_of_Ans/zh-hant/', '/Book_of_Ans/'), 'zh-hant');
  assert.equal(parseScriptFromPathname('/Book_of_Ans/pr-12/zh-hans', '/Book_of_Ans/pr-12/'), 'zh-hans');

  assert.equal(buildScriptPathname('/', 'zh-hans'), '/zh-hans');
  assert.equal(buildScriptPathname('/index.html', 'zh-hans'), '/zh-hans');
  assert.equal(buildScriptPathname('/zh-hans/', 'zh-hant'), '/zh-hant');
  assert.equal(buildScriptPathname('/zh-hans.html', 'zh-hant'), '/zh-hant');
  assert.equal(buildScriptPathname('/zh-hans/index.html', 'zh-hant'), '/zh-hant');
  assert.equal(buildScriptPathname('/zh-hant', 'zh-hans'), '/zh-hans');
  assert.equal(buildScriptPathname('/zh-hans/foo', 'zh-hant'), '/zh-hant/foo');
  assert.equal(buildScriptPathname('/Book_of_Ans/', 'zh-hans', '/Book_of_Ans/'), '/Book_of_Ans/zh-hans');
  assert.equal(buildScriptPathname('/Book_of_Ans/zh-hans/', 'zh-hant', '/Book_of_Ans/'), '/Book_of_Ans/zh-hant');
  assert.equal(buildScriptPathname('/Book_of_Ans/pr-12/zh-hant/index.html', 'zh-hans', '/Book_of_Ans/pr-12/'), '/Book_of_Ans/pr-12/zh-hans');
});

test('stripScriptFromPathname removes manual zh-hans/zh-hant segment when reverting to auto', () => {
  assert.equal(stripScriptFromPathname('/'), '/');
  assert.equal(stripScriptFromPathname('/zh-hans'), '/');
  assert.equal(stripScriptFromPathname('/zh-hant/'), '/');
  assert.equal(stripScriptFromPathname('/zh-hant.html'), '/');
  assert.equal(stripScriptFromPathname('/zh-hans/index.html'), '/');
  assert.equal(stripScriptFromPathname('/zh-hans/foo'), '/foo');
  assert.equal(stripScriptFromPathname('/Book_of_Ans/zh-hans', '/Book_of_Ans/'), '/Book_of_Ans');
  assert.equal(stripScriptFromPathname('/Book_of_Ans/zh-hant/', '/Book_of_Ans/'), '/Book_of_Ans');
  assert.equal(stripScriptFromPathname('/Book_of_Ans/pr-12/zh-hans/foo', '/Book_of_Ans/pr-12/'), '/Book_of_Ans/pr-12/foo');
  assert.equal(stripScriptFromPathname('/other'), '/other');
});

test('resolveEffectiveScript prioritizes explicit preference, then URL path, then system language', () => {
  assert.equal(resolveEffectiveScript('zh-hant', ['zh-CN'], '/zh-hans'), 'zh-hant');
  assert.equal(resolveEffectiveScript('zh-hans', ['zh-TW'], '/zh-hant'), 'zh-hans');
  assert.equal(resolveEffectiveScript('auto', ['zh-CN'], '/zh-hant'), 'zh-hant');
  assert.equal(resolveEffectiveScript('auto', ['zh-TW'], '/'), 'zh-hant');
  assert.equal(resolveEffectiveScript('auto', ['zh-CN'], '/'), 'zh-hans');
  assert.equal(isValidScriptPreference('auto'), true);
  assert.equal(isValidScriptPreference('zh-hant'), true);
  assert.equal(isValidScriptPreference('en'), false);
});

test('convertToScript accurately converts Simplified Chinese to Traditional Chinese and leaves zh-hans unchanged', () => {
  assert.equal(convertToScript('答案之書', 'zh-hans'), '答案之書');
  assert.equal(convertToScript('默认纪年法', 'zh-hant'), '默認紀年法');
  assert.equal(convertToScript('记录与书签', 'zh-hant'), '記錄與書籤');
  assert.equal(convertToScript('The Book of Answers', 'zh-hant'), 'The Book of Answers');
});
