import assert from 'node:assert/strict';
import test from 'node:test';
import { ORACLE_ANSWERS } from '../data/answers';
import { classifyAppRoute } from './routeMatch';

const VALID_PAGES = new Set(ORACLE_ANSWERS.map((item) => item.page));

test('classifyAppRoute accepts root and canonical zh-hans/zh-hant routes across subpaths', () => {
  assert.deepEqual(classifyAppRoute('/', '', '/', VALID_PAGES), {
    kind: 'ok',
    script: null,
  });
  assert.deepEqual(classifyAppRoute('/index.html', '', '/', VALID_PAGES), {
    kind: 'ok',
    script: null,
  });
  assert.deepEqual(classifyAppRoute('/zh-hans', '', '/', VALID_PAGES), {
    kind: 'ok',
    script: 'zh-hans',
  });
  assert.deepEqual(classifyAppRoute('/zh-hant/', '', '/', VALID_PAGES), {
    kind: 'ok',
    script: 'zh-hant',
  });
  assert.deepEqual(classifyAppRoute('/zh-hans.html', '', '/', VALID_PAGES), {
    kind: 'ok',
    script: 'zh-hans',
  });
  assert.deepEqual(classifyAppRoute('/zh-hant/index.html', '', '/', VALID_PAGES), {
    kind: 'ok',
    script: 'zh-hant',
  });
  assert.deepEqual(
    classifyAppRoute('/Book_of_Ans/zh-hant/', '', '/Book_of_Ans/', VALID_PAGES),
    {
      kind: 'ok',
      script: 'zh-hant',
    },
  );
  assert.deepEqual(
    classifyAppRoute(
      '/Book_of_Ans/pr-12/zh-hans',
      `?page=${ORACLE_ANSWERS[0].page}`,
      '/Book_of_Ans/pr-12/',
      VALID_PAGES,
    ),
    {
      kind: 'ok',
      script: 'zh-hans',
    },
  );
});

test('classifyAppRoute flags unknown paths and missing ?page= numbers as 404', () => {
  assert.deepEqual(classifyAppRoute('/unknown', '', '/', VALID_PAGES), {
    kind: 'not-found',
    reason: 'unknown-path',
    requestedPath: '/unknown',
  });
  assert.deepEqual(classifyAppRoute('/zh-hans/missing', '', '/', VALID_PAGES), {
    kind: 'not-found',
    reason: 'unknown-path',
    requestedPath: '/zh-hans/missing',
  });
  assert.deepEqual(classifyAppRoute('/404.html', '', '/', VALID_PAGES), {
    kind: 'not-found',
    reason: 'unknown-path',
    requestedPath: '/404.html',
  });
  assert.deepEqual(classifyAppRoute('/zh-hans', '?page=99999', '/', VALID_PAGES), {
    kind: 'not-found',
    reason: 'missing-page',
    requestedPath: '/zh-hans?page=99999',
    requestedPage: 99999,
  });
  assert.deepEqual(classifyAppRoute('/', '?page=abc', '/', VALID_PAGES), {
    kind: 'not-found',
    reason: 'missing-page',
    requestedPath: '/?page=abc',
    requestedPage: undefined,
  });
});
