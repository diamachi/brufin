import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { backupFile, DAY, reminderDue, saveBackupFile } from './backups';
import { validateData } from './validateData';

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('localStorage', { getItem: () => null, removeItem: vi.fn(), setItem: vi.fn() });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('retains the first state on each of the last seven active days and honours opt-out', async () => {
  const db = await import('./localDatabase');
  await db.initializeLocalDatabase();
  vi.useFakeTimers({ toFake: ['Date'] });
  await db.saveDailyRecovery();
  expect((await db.recoveryHistory()).days).toEqual([]);
  for (let day = 1; day <= 9; day++) {
    vi.setSystemTime(new Date(2026, 9, day, 12));
    await db.saveLocalDatabaseSections({ monthlyTarget: day });
    await db.saveDailyRecovery();
    await db.saveLocalDatabaseSections({ monthlyTarget: 999 });
    await db.saveDailyRecovery();
  }
  const { days } = await db.recoveryHistory();
  expect(days).toHaveLength(7);
  expect(days[6]).toBe('2026-10-03');
  expect((await db.readRecoveryPoint(days[0])).data.monthlyTarget).toBe(9);
  await db.setRecoveryEnabled(false);
  await db.saveDailyRecovery();
  await db.saveLocalDatabaseSections({ monthlyTarget: 70 }, undefined, 'before-import');
  expect(await db.recoveryHistory()).toEqual({ enabled: false, days: [], beforeImport: false });
  expect(db.getLocalDatabaseData().monthlyTarget).toBe(70);
});

it('protects pre-import records, rolls back a failed import, and deletes recovery data with the ledger', async () => {
  const db = await import('./localDatabase');
  await db.initializeLocalDatabase();
  await db.saveLocalDatabaseSections({ monthlyTarget: 73 });
  await db.saveDailyRecovery();
  await db.saveLocalDatabaseSections({ monthlyTarget: 92 }, undefined, 'before-import');
  await expect(db.saveLocalDatabaseSections({ monthlyTarget: -1 }, undefined, 'before-import')).rejects.toThrow();
  expect((await db.readRecoveryPoint('before-import')).data.monthlyTarget).toBe(73);
  expect(db.getLocalDatabaseData().monthlyTarget).toBe(92);
  await (await import('./storage')).clearAllData();
  expect(await db.recoveryHistory()).toEqual({ enabled: true, days: [], beforeImport: false });
});

it('round trips a JSON backup without sync credentials or prior backups', async () => {
  const db = await import('./localDatabase');
  await db.initializeLocalDatabase();
  await db.saveSyncMetadata('credentials', 'private-token');
  const file = backupFile(db.getLocalDatabaseData());
  expect(file.type).toBe('application/json');
  const json = JSON.parse(await file.text());
  expect(json.version).toBe(2);
  expect(validateData(json, true)).toEqual(db.getLocalDatabaseData());
  expect(await file.text()).not.toContain('private-token');
});

it('respects reminder intervals, changed records, confirmation, snoozing and off', () => {
  const state = { started: 1, changed: 2, confirmed: 0, days: 7, snooze: 0 };
  const due = 7 * DAY + 1;
  expect(reminderDue(state, due - 1)).toBe(false);
  expect(reminderDue(state, due)).toBe(true);
  expect(reminderDue({ ...state, confirmed: due }, due + 8 * DAY)).toBe(false);
  expect(reminderDue({ ...state, days: 0 }, due)).toBe(false);
  expect(reminderDue({ ...state, snooze: due + DAY }, due)).toBe(false);
  expect(reminderDue({ ...state, days: 30 }, 30 * DAY + 1)).toBe(true);
});

it('uses the iOS file share gesture and treats a cancelled share as unsaved', async () => {
  const share = vi.fn().mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError')).mockResolvedValueOnce(undefined);
  vi.stubGlobal('navigator', { userAgent: 'iPhone', canShare: () => true, share });
  const file = new File(['{}'], 'brufin.json', { type: 'application/json' });
  expect(await saveBackupFile(file)).toBe('cancelled');
  expect(share).toHaveBeenCalledWith({ files: [file] });
  expect(await saveBackupFile(file)).toBe('requested');
});

it('restores planning records, preserves them on partial legacy imports and rejects corrupt updates', async () => {
  const db = await import('./localDatabase');
  await db.initializeLocalDatabase();
  const plans: import('../types').Plan[] = [
    {kind:'goal',id:'goal:1',name:'Holiday',target:500,saved:100},
    {kind:'worth',id:'worth:2026-12',month:'2026-12',cash:0,assets:400,debt:700},
    {kind:'bill',id:'bill:c:2026-12-14',cardId:'c',statement:'2026-12-14',due:'2027-01-02',paid:200}
  ];
  await db.saveLocalDatabaseSections({plans});
  const file = backupFile(db.getLocalDatabaseData());
  await db.saveLocalDatabaseSections({plans:[]});
  await db.saveLocalDatabaseSections(validateData(JSON.parse(await file.text())));
  await db.saveLocalDatabaseSections(validateData({monthlyTarget:2000}));
  expect(db.getLocalDatabaseData().plans).toEqual(plans);
  expect(()=>validateData({plans:[{...plans[2],paid:-1}]})).toThrow();
  expect(()=>validateData({plans:[{...plans[2],due:'2025-12-01'}]})).toThrow();
});
