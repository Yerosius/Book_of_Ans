import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkForAppUpdate,
  formatVersionTooltipText,
  isRemoteVersionNewer,
  loadStoredAppVersion,
  normalizeVersionInfo,
  saveStoredAppVersion,
} from './appVersion';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
}

test('normalizeVersionInfo validates version payloads', () => {
  assert.equal(normalizeVersionInfo(null), null);
  assert.equal(normalizeVersionInfo({}), null);
  assert.equal(normalizeVersionInfo({ version: '   ' }), null);
  assert.deepEqual(
    normalizeVersionInfo({ version: '1.2.3', buildId: '1.2.3-abc', builtAt: '2027-01-01' }),
    { version: '1.2.3', buildId: '1.2.3-abc', builtAt: '2027-01-01' },
  );
  assert.deepEqual(normalizeVersionInfo({ version: '1.2.3' }), {
    version: '1.2.3',
    buildId: '1.2.3',
    builtAt: '',
  });
});

test('isRemoteVersionNewer compares semantic version and production buildId', () => {
  assert.equal(
    isRemoteVersionNewer(
      { version: '1.0.0', buildId: '1.0.0-202701010100', builtAt: '' },
      { version: '1.0.1', buildId: '1.0.1-202701010200', builtAt: '' },
    ),
    true,
  );
  assert.equal(
    isRemoteVersionNewer(
      { version: '1.0.0', buildId: '1.0.0-202701010100', builtAt: '' },
      { version: '1.0.0', buildId: '1.0.0-202701010200', builtAt: '' },
    ),
    true,
  );
  assert.equal(
    isRemoteVersionNewer(
      { version: '1.0.0', buildId: '1.0.0-dev', builtAt: '' },
      { version: '1.0.0', buildId: '1.0.0-202701010200', builtAt: '' },
    ),
    false,
  );
  assert.equal(
    isRemoteVersionNewer(
      { version: '1.0.0', buildId: '1.0.0-202701010100', builtAt: '' },
      { version: '1.0.0', buildId: '1.0.0-202701010100', builtAt: '' },
    ),
    false,
  );
});

test('saveStoredAppVersion and loadStoredAppVersion round-trip cleanly', () => {
  const storage = createMemoryStorage();
  assert.equal(loadStoredAppVersion(storage), null);
  saveStoredAppVersion(
    storage,
    { version: '1.0.0', buildId: '1.0.0-xyz', builtAt: '2027-01-01T00:00:00Z' },
    123456,
  );
  assert.deepEqual(loadStoredAppVersion(storage), {
    version: '1.0.0',
    buildId: '1.0.0-xyz',
    builtAt: '2027-01-01T00:00:00Z',
    checkedAt: 123456,
  });
});

test('formatVersionTooltipText shows local and remote version states', () => {
  const local = { version: '1.0.0', buildId: '1.0.0-a', builtAt: '' };
  const remote = { version: '1.1.0', buildId: '1.1.0-b', builtAt: '' };
  assert.equal(formatVersionTooltipText(local, null, 'checking'), '本地 v1.0.0 · 正在检查更新…');
  assert.equal(formatVersionTooltipText(local, remote, 'update-available'), '本地 v1.0.0 · 远端 v1.1.0（可更新）');
  assert.equal(formatVersionTooltipText(local, local, 'up-to-date'), '本地 v1.0.0 · 远端 v1.0.0');
  assert.equal(formatVersionTooltipText(local, null, 'error'), '本地 v1.0.0 · 远端暂不可达');
});

test('checkForAppUpdate detects updates, up-to-date state, and network errors', async () => {
  const local = { version: '1.0.0', buildId: '1.0.0-202701010100', builtAt: '' };

  const upd = await checkForAppUpdate({
    local,
    fetchImpl: async () =>
      ({
        ok: true,
        json: async () => ({ version: '1.0.2', buildId: '1.0.2-202701020100', builtAt: '' }),
      }) as Response,
  });
  assert.equal(upd.status, 'update-available');
  assert.equal(upd.remote?.version, '1.0.2');

  const same = await checkForAppUpdate({
    local,
    fetchImpl: async () =>
      ({
        ok: true,
        json: async () => local,
      }) as Response,
  });
  assert.equal(same.status, 'up-to-date');

  const err = await checkForAppUpdate({
    local,
    fetchImpl: async () => {
      throw new Error('offline');
    },
  });
  assert.equal(err.status, 'error');
  assert.equal(err.remote, null);
});
