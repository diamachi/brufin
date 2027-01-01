import { expect, it, vi } from 'vitest';
import { isServerBootstrapAvailable, parsePairingInvitation } from './serverSync';

it('requires direct server addresses and disables redirects and caching', async () => {
  const request = vi.fn(async () => ({ ok: true, json: async () => ({ bootstrapAvailable: true }) }));
  vi.stubGlobal('fetch', request);
  try {
    for (const url of ['https://user@host.test', 'https://host.test/?key=value', 'https://host.test/#fragment']) {
      expect(await isServerBootstrapAvailable(url)).toBe(false);
    }
    expect(request).not.toHaveBeenCalled();
    expect(await isServerBootstrapAvailable('https://host.test/')).toBe(true);
    expect(request).toHaveBeenCalledWith('https://host.test/api/health', { cache: 'no-store', redirect: 'error' });
  } finally {
    vi.unstubAllGlobals();
  }
});

it('accepts the same one-time invitation on Android, iPhone and web, rejecting unsafe URLs and invalid codes', () => {
  const payload = { type: 'brufin-pair', version: 1, serverUrl: 'https://brufin.example.test/', code: 'a'.repeat(43) };
  expect(parsePairingInvitation(JSON.stringify(payload))).toEqual({ serverUrl: 'https://brufin.example.test', code: payload.code });
  for (const serverUrl of ['javascript:alert(1)', 'https://user@host.test', 'https://host.test/?token=1', 'https://host.test/#fragment']) {
    expect(() => parsePairingInvitation(JSON.stringify({ ...payload, serverUrl }))).toThrow();
  }
  expect(() => parsePairingInvitation(JSON.stringify({ ...payload, code: 'short' }))).toThrow();
});
