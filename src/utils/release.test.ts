import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { version } from '../../package.json';

const read = (path: string) => readFileSync(path, 'utf8');

it('keeps release notes, Android, web, Docker examples and release tags aligned', () => {
  const lock = JSON.parse(read('package-lock.json'));
  expect(lock.version).toBe(version);
  expect(lock.packages[''].version).toBe(version);
  const android = read('android/app/build.gradle');
  expect(android).toContain(`versionName "${version}"`);
  const code = android.match(/versionCode (\d+)/)?.[1];
  expect(read('README.md')).toContain(`**v${version}** (\`versionCode\` ${code})`);
  for (const file of ['README.md', 'SELF_HOSTING.md', 'landing/index.html']) {
    expect(read(file)).toContain(`diamachi/brufin:v${version}`);
  }
  expect(read(`.github/release-notes/v${version}.md`)).toContain(version);
  expect(read('src/components/WebUpdates.tsx')).toContain(`'${version}': [`);
  if (process.env.GITHUB_REF_TYPE === 'tag') expect(process.env.GITHUB_REF_NAME).toBe('v' + version);
});
