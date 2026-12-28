// npm run release:prepare -- 0.9.3
import { readFileSync, writeFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8');
const next = process.argv[2];
const previous = JSON.parse(read('package.json')).version;
if (!/^\d+\.\d+\.\d+$/.test(next) || next.localeCompare(previous, 'en', { numeric: true }) <= 0) {
  throw Error('Choose a higher major.minor.patch version');
}
const gradlePath = 'android/app/build.gradle';
const gradle = read(gradlePath);
const code = Number(gradle.match(/versionCode (\d+)/)?.[1]);
if (!code || !gradle.includes(`versionName "${previous}"`)) throw Error('Unexpected Android version');
const files = new Map();
for (const path of ['package.json', 'package-lock.json']) {
  const pkg = JSON.parse(read(path));
  pkg.version = next;
  if (pkg.packages) pkg.packages[''].version = next;
  files.set(path, JSON.stringify(pkg, null, 2) + '\n');
}
files.set(gradlePath, gradle.replace(`versionCode ${code}`, `versionCode ${code + 1}`)
  .replace(`versionName "${previous}"`, `versionName "${next}"`));
for (const path of ['README.md', 'SELF_HOSTING.md', 'landing/index.html']) {
  const original = read(path);
  if (!original.includes('v' + previous)) throw Error('Check version in ' + path);
  files.set(path, original.replaceAll('v' + previous, 'v' + next)
    .replace('`versionCode` ' + code, '`versionCode` ' + (code + 1)));
}
for (const [path, content] of files) writeFileSync(path, content);
console.log(`Prepared v${next}, Android build ${code + 1}. Add release notes and in-app highlights before testing and tagging.`);
