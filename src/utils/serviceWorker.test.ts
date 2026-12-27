import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

function worker() {
  const handlers = new Map();
  const put = vi.fn();
  const match = vi.fn();
  const remove = vi.fn();
  const fetch = vi.fn();
  const scope = 'https://example.test/brufin/';
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    URL, Response, fetch,
    self: { registration: { scope }, clients: { claim: vi.fn() }, addEventListener: (key: string, fn: unknown) => handlers.set(key, fn) },
    caches: { open: async () => ({ put, match }), keys: async () => ['brufin-shell-v3', 'unrelated'], delete: remove },
  });
  function send(path: string, headers = {}) {
    const respondWith = vi.fn();
    handlers.get('fetch')({ request: new Request(new URL(path, scope), { headers }), respondWith });
    return respondWith.mock.calls[0]?.[0];
  }
  return { send, handlers, put, match, fetch, remove };
}

it('leaves API reads, authenticated requests and other applications to the network', () => {
  const { send, match } = worker();
  expect(send('version.json')).toBeUndefined();
  expect(send('/api/state')).toBeUndefined();
  expect(send('api/state')).toBeUndefined();
  expect(send('assets/app.js', { Authorization: 'Bearer test' })).toBeUndefined();
  expect(send('/other/assets/app.js')).toBeUndefined();
  expect(match).not.toHaveBeenCalled();
});

it('does not cache no-store responses or clear other applications on update', async () => {
  const { handlers, send, fetch, put, remove } = worker();
  const response = { ok: true, type: 'basic', headers: new Headers({ 'Cache-Control': 'no-store' }) };
  fetch.mockResolvedValue(response);
  expect(await send('assets/main.js')).toBe(response);
  expect(put).not.toHaveBeenCalled();
  const waitUntil = vi.fn();
  handlers.get('activate')({ waitUntil });
  await waitUntil.mock.calls[0][0];
  expect(remove.mock.calls).toEqual([['brufin-shell-v3']]);
});
