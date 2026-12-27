import { afterEach, expect, it, vi } from 'vitest';
import { verifyBuild } from './updateSafety';

const build = { version: '0.9.1', entry: 'assets/main.js', files: ['assets/main.js', 'assets/app.css'] };
const signal = new AbortController().signal;
const page = () => new Response('<script type="module" src="./assets/main.js"></script>');

afterEach(() => vi.unstubAllGlobals());

it('checks the entry point, styles and scripts without using cached files', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(page())
    .mockResolvedValueOnce(new Response('app()', { headers: { 'content-type': 'text/javascript' } }))
    .mockResolvedValueOnce(new Response('body{}', { headers: { 'content-type': 'text/css' } }));
  vi.stubGlobal('fetch', fetch);
  await verifyBuild(build, signal);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls.every(([, options]) => options.cache === 'no-store')).toBe(true);
});

it('blocks a partial deploy, a missing script with an HTML fallback and a mismatched entry', async () => {
  for (const response of [new Response('', { status: 404 }), new Response('<html>')]) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(page()).mockResolvedValueOnce(response));
    await expect(verifyBuild({ ...build, files: [build.entry] }, signal)).rejects.toThrow();
  }
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('old build')));
  await expect(verifyBuild(build, signal)).rejects.toThrow();
});

it('does not follow asset paths outside this build', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  await expect(verifyBuild({ ...build, files: [build.entry, '../api/state'] }, signal)).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});
