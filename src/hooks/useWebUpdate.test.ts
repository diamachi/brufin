import { expect, it } from 'vitest';
import { availableVersion, webVersion } from './useWebUpdate';

const entry = 'assets/index-a_123.js';

it('detects a new deployment even when the release number is unchanged', () => {
  expect(availableVersion({ version: webVersion, entry }, entry)).toBeNull();
  expect(availableVersion({ version: webVersion, entry }, 'assets/index-old.js')).toBe(webVersion);
});

it('compares numerical versions and ignores older releases', () => {
  const [major, minor] = webVersion.split('.').map(Number);
  const next = `${major}.${minor + 1}.0`;
  expect(availableVersion({ version: next, entry }, entry)).toBe(next);
  expect(availableVersion({ version: '0.0.0', entry }, 'old')).toBeNull();
});

it('rejects invalid metadata instead of offering a reload', () => {
  expect(() => availableVersion({ version: 'broken', entry }, entry)).toThrow();
  expect(() => availableVersion({ version: webVersion, entry: '../app.js' }, entry)).toThrow();
});
