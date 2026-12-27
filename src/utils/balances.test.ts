import { describe, expect, it } from 'vitest';
import { getUnifiedMonthlyBalance, updateUnifiedMonthlyBalance } from './storage';

describe('monthly balances', () => {
  const month = '2026-12';
  const read = (start: number | null, end: number | null) =>
    getUnifiedMonthlyBalance(updateUnifiedMonthlyBalance([], month, start, end), month);

  it('distinguishes a recorded zero from an unrecorded closing balance', () => {
    expect(read(1200, 0)).toMatchObject({ current: 0, difference: -1200, hasEnd: true });
    expect(read(1200, null)).toMatchObject({ current: 1200, difference: null, hasEnd: false });
  });

  it('calculates changes only when both amounts are recorded', () => {
    expect(read(0, 250)).toMatchObject({ current: 250, difference: 250, hasStart: true });
    expect(read(null, 250)).toMatchObject({ current: 250, difference: null, hasStart: false });
    expect(read(0, 0)).toMatchObject({ difference: 0, hasStart: true, hasEnd: true });
  });

  it('keeps the original fallback for legacy zeroes and aggregates older account entries', () => {
    const row = { id: 'a', month, startBalance: 200, endBalance: 0 };
    expect(getUnifiedMonthlyBalance([row], month)).toMatchObject({ current: 200, hasEnd: false });
    expect(getUnifiedMonthlyBalance([row, { ...row, id: 'b', endBalance: 450 }], month))
      .toMatchObject({ current: 450, difference: 50 });
  });
});
