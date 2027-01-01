import { expect, it } from 'vitest';
import { contributions, calculateAmount, favourites, signature, totals } from './entries';
import { inPeriod, periodDays } from '../components/Range';
import { statementBalance } from './financeMath';
import type { Transaction } from '../types';

const row: Transaction = {
  id: 'a',
  date: '2026-12-31',
  category: 'Food',
  description: 'Corner Shop',
  type: 'Expense',
  paymentMode: 'Cash',
  amount: 50,
};

it('calculates amounts with precedence and rejects unfinished or invalid expressions', () => {
  expect(calculateAmount('120+350+80')).toBe(550);
  expect(calculateAmount('100 - 10 * 2 + 1/3')).toBe(80.33);
  expect(calculateAmount('.1 + .2')).toBe(0.3);
  for (const input of ['123oops', '50+', '-10', '2**3', '10/0', '50+alert(1)', ''])
    expect(calculateAmount(input)).toBeNaN();
});

it('recognizes duplicate entries without collapsing different payments', () => {
  expect(signature({ ...row, description: ' corner   SHOP ' })).toBe(signature(row));
  expect(signature({ ...row, paymentMode: 'UPI' })).not.toBe(signature(row));
});

it('ranks repeats separately for each type and totals income less spending', () => {
  const rows: Transaction[] = [
    { ...row, id: 'b', type: 'Income', amount: 400 },
    { ...row, id: 'c', description: 'Other' },
    row,
    { ...row, id: 'd', date: '2026-12-01' },
  ];
  expect(favourites(rows, 'Expense')[0]).toBe(row);
  expect(favourites(rows, 'Income')).toEqual([rows[0]]);
  expect(totals(rows)).toEqual({ Income: 400, Spending: 150, Savings: 250 });
});

it('includes both ends across month boundaries and leap days', () => {
  const period = { from: '2024-02-28', to: '2024-03-01' };
  expect(periodDays(period)).toBe(3);
  expect(inPeriod(period.from, period, '2026-12')).toBe(true);
  expect(inPeriod(period.to, period, '2026-12')).toBe(true);
  expect(inPeriod('2024-03-02', period, 'All')).toBe(false);
});

it('applies cumulative payments without overstating available credit', () => {
  expect(statementBalance(800, 300, 1000)).toEqual({ outstanding: 500, remaining: 500, utilization: 50 });
  expect(statementBalance(10, 30, 1000).remaining).toBe(1000);
});

it('derives savings progress only from expenses linked to each goal', () => {
  const linked = {...row, goalId:'fund', amount:450.17};
  expect(contributions([row, linked, {...linked,id:'b',goalId:'travel'}]).get('fund')).toBe(45017);
  expect(contributions([{...linked,amount:99}]).get('fund')).toBe(9900);
  expect(contributions([{...linked,type:'Income'}]).size).toBe(0);
  expect(contributions([row]).size).toBe(0);
});
