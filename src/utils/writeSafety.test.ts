import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const coffee = { id: 'one', type: 'Expense' as const, amount: 70, description: 'Coffee',
  paymentMode: 'UPI', category: 'Food', date: '2026-12-01' };

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', { getItem: () => null, removeItem: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());

it('rejects malformed records without clearing the last good copy', async () => {
  const db = await import('./localDatabase');
  await db.initializeLocalDatabase();
  await db.saveLocalDatabaseSections({ transactions: [coffee] });
  await expect(db.saveLocalDatabaseSections({ transactions: [coffee, coffee] })).rejects.toThrow();
  await expect(db.saveLocalDatabaseSections({ monthlyTarget: NaN })).rejects.toThrow();
  expect(db.getLocalDatabaseData().transactions).toEqual([coffee]);
  expect(db.hasPendingWrites()).toBe(false);
  await db.verifyLocalDatabase();
});

it('aborts a multi-section write when a record cannot be stored', async () => {
  const db = await import('./localDatabase');
  await db.initializeLocalDatabase();
  const before = db.getLocalDatabaseData();
  const bad = { ...coffee, unsupported: () => false };
  await expect(db.saveLocalDatabaseSections({ monthlyTarget: 123, transactions: [bad] })).rejects.toThrow();
  expect(db.getLocalDatabaseData()).toBe(before);
  await db.verifyLocalDatabase();
});

it('detects conflicts across tabs before a save or a reload, including equal counts', async () => {
  const first = await import('./localDatabase');
  await first.initializeLocalDatabase();
  await first.saveLocalDatabaseSections({ transactions: [coffee] });
  vi.resetModules();
  const other = await import('./localDatabase');
  await other.initializeLocalDatabase();
  await other.saveLocalDatabaseSections({ transactions: [{ ...coffee, amount: 95 }] });
  await expect(first.verifyLocalDatabase()).rejects.toThrow();
  await expect(first.saveLocalDatabaseSections({ transactions: [] })).rejects.toThrow();
  expect(other.getLocalDatabaseData().transactions[0].amount).toEqual(95);
  await other.verifyLocalDatabase();
});

it('prevents overlapping stale saves from overwriting an earlier save', async () => {
  const db = await import('./localDatabase');
  await db.initializeLocalDatabase();
  const first = db.saveLocalDatabaseSections({ transactions: [coffee] });
  const second = db.saveLocalDatabaseSections({ transactions: [] });
  await first;
  await expect(second).rejects.toThrow();
  await db.verifyLocalDatabase();
  expect(db.getLocalDatabaseData().transactions).toHaveLength(1);
});

it('keeps legacy storage intact if migration fails', async () => {
  const removeItem = vi.fn();
  vi.stubGlobal('localStorage', { getItem: () => '{broken', removeItem });
  const db = await import('./localDatabase');
  await expect(db.initializeLocalDatabase()).rejects.toThrow();
  expect(removeItem).not.toHaveBeenCalled();
});

it('keeps the old records and sync base if conflict metadata cannot be saved', async () => {
  const db = await import('./localDatabase');
  await db.initializeLocalDatabase();
  await db.saveLocalDatabaseSections({ transactions: [coffee] }, { base: 1 });
  await expect(db.replaceLocalDatabaseData({ ...db.getLocalDatabaseData(), transactions: [] },
    { base: 2, conflicts: [() => false] })).rejects.toThrow();
  expect(await db.loadSyncMetadata('base')).toBe(1);
  expect(db.getLocalDatabaseData().transactions).toEqual([coffee]);
  await db.verifyLocalDatabase();
});
