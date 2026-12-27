import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

it('keeps hosted demo edits in memory and ignores persistent data and sync', async () => {
  vi.stubEnv('VITE_HOSTED_DEMO_ONLY', 'true');
  const open = vi.fn();
  const getItem = vi.fn();
  const setItem = vi.fn();
  vi.stubGlobal('indexedDB', { open });
  vi.stubGlobal('localStorage', { getItem, setItem });
  const boot = async () => {
    const app = await import('./storage');
    await app.initializeLocalDatabase();
    await app.loadDemoDataset();
    return app;
  };
  const demo = await boot();
  const sync = await import('./serverSync');
  expect(sync.getServerSyncConfig()).toBeNull();
  await expect(sync.configureServerSync('https://example.invalid', 'test', 'device')).rejects.toThrow('unavailable');
  const rows = demo.loadTransactions();
  await demo.saveTransactions([{ ...rows[0], id: 'temporary' }, ...rows]);
  expect(demo.loadTransactions()).toHaveLength(rows.length + 1);
  demo.setUserOnboarded(true);
  vi.resetModules();
  const fresh = await boot();
  expect(fresh.loadTransactions()).toHaveLength(rows.length);
  expect(fresh.hasUserOnboarded()).toBe(false);
  expect(open).not.toHaveBeenCalled();
  expect(getItem).not.toHaveBeenCalled();
  expect(setItem).not.toHaveBeenCalled();
});
