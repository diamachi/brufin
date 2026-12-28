import { expect, it, vi } from 'vitest';
import { isServerBootstrapAvailable } from './serverSync';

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
