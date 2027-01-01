import { describe, expect, it } from 'vitest';
import { generateSampleData } from '../data/dummyData';
import { DEFAULT_BASE_PAYMENT_MODES } from './categories';
import { validateData, validateSnapshot } from './validateData';

const sample = { ...generateSampleData(), paymentMethods: DEFAULT_BASE_PAYMENT_MODES, expenseCategories: ['Food'], incomeCategories: ['Salary'] };

describe('backup validation', () => {
  it('allows a full snapshot and a partial backup without extra metadata', () => {
    expect(() => validateSnapshot(sample)).not.toThrow();
    expect(validateData({ version: 2, monthlyTarget: 1200 })).toEqual({ monthlyTarget: 1200 });
  });
  it('rejects broken records before replacing the local database', () => {
    const row = sample.transactions[0];
    for (const bad of [{}, { transactions: [row, row] }, { transactions: [{ ...row, date: '2026-02-30' }] },
      { transactions: [{ ...row, amount: -1 }] }, { loans: [null] }, { investments: [{ id: 'missing' }] },
      { expenseCategories: ['Rent', 'Rent'] }, { creditCards: [{ ...sample.creditCards[0], statementDay: 32 }] }]) {
      expect(() => validateData(bad)).toThrow();
    }
  });
});
