import { describe, expect, it } from 'vitest';
import { generateSampleData } from '../data/dummyData';
import { cardForPayment, instalment, loanPayoff } from './financeMath';
import { getRecurringPaymentStatuses, postRecurringPaymentToExpenses } from './storage';

const sample = generateSampleData();

describe('bills and cards', () => {
  it('allocates all paise across calendar years, including uneven splits', () => {
    const bill = { ...sample.recurringPayments[0], billingType: 'total_split' as const, startMonth: '2026-12', totalAmount: 100, durationMonths: 3 };
    const months = ['2026-12', '2027-01', '2027-02'];
    expect(months.map(m => postRecurringPaymentToExpenses(bill, m, [])[0].amount)).toEqual([33.34, 33.33, 33.33]);
    expect(postRecurringPaymentToExpenses(bill, '2027-03', [])).toEqual([]);
    expect(instalment(12.11, 2, 1)).toBe(6.05);
  });

  it('distinguishes two bills with identical names and posts each once', () => {
    const a = sample.recurringPayments[0];
    const b = { ...a, id: 'second' };
    const first = postRecurringPaymentToExpenses(a, '2026-12', []);
    expect(getRecurringPaymentStatuses([a, b], first, '2026-12').map(s => s.isPaid)).toEqual([true, false]);
    const both = postRecurringPaymentToExpenses(b, '2026-12', first);
    expect(both).toHaveLength(2);
    expect(postRecurringPaymentToExpenses(b, '2026-12', both)).toHaveLength(2);
  });

  it('keeps a moved payment when reposting the original month', () => {
    const bill = sample.recurringPayments[0];
    const [posted] = postRecurringPaymentToExpenses(bill, '2026-12', []);
    const moved = { ...posted, date: '2027-01-01' };
    const result = postRecurringPaymentToExpenses(bill, '2026-12', [moved]);
    expect(result[1]).toEqual(moved);
    expect(result[0].id).not.toBe(moved.id);
  });

  it('matches exact and renamed card labels without substring collisions', () => {
    const cards = [{ ...sample.creditCards[0], shortName: 'Ace' }, { ...sample.creditCards[2], previousNames: ['Rewards'] }];
    expect(cardForPayment(cards, 'Credit Card - Axis Ace')).toBe(cards[1]);
    expect(cardForPayment(cards, 'CC: Rewards')).toBe(cards[1]);
    expect(cardForPayment(cards, 'Marketplace')).toBeUndefined();
  });
});

describe('month-end loan payments', () => {
  it('counts the final partial payment and only its actual interest', () => {
    const result = loanPayoff(1000, .01, 600);
    expect(result?.months).toBe(2);
    expect(result?.interest).toBeCloseTo(14.10);
    expect(loanPayoff(1000, .01, 2000)?.interest).toBeCloseTo(10);
  });
  it('handles zero interest, exact payoff, and payments that never reduce principal', () => {
    expect(loanPayoff(1000, 0, 400)).toEqual({ months: 3, interest: 0 });
    expect(loanPayoff(1000, .01, 1010)?.months).toBe(1);
    expect(loanPayoff(1000, .01, 10)).toBeNull();
  });
});

it('applies a one-time principal reduction before interest and keeps the EMI independent', () => {
  expect(loanPayoff(1000, .01, 600, 500)?.interest).toBeCloseTo(5);
  expect(loanPayoff(1000, .01, 600, 500)?.months).toBe(1);
  expect(loanPayoff(1000, 0, 300, 400)).toEqual({ months: 2, interest: 0 });
  expect(loanPayoff(1000, .01, 600, 1000)).toEqual({ months: 0, interest: 0 });
  expect(loanPayoff(1000, .01, 600, -1)).toBeNull();
});
