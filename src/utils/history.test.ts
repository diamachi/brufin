import { expect, it } from 'vitest';
import type { Transaction } from '../types';
import { historyGroups, visibleHistory } from './history';

it('preserves daily amounts and order across a partially displayed day', () => {
  const rows: Transaction[] = ['01','02','01','01'].map((day, i) => ({
    id: String(i), type: 'Income', date: '2026-12-' + day, amount: i,
    description: '', category: 'Salary', paymentMode: 'Bank',
  }));
  const groups = historyGroups(rows);
  expect(visibleHistory(groups, 0)).toEqual([]);
  const partial = visibleHistory(groups, 2);
  expect(partial[1]).toMatchObject({ count: 3, total: 5, items: [rows[0]] });
  expect(visibleHistory(groups, 4).flatMap(g => g.items.map(t => t.id))).toEqual(['1','0','2','3']);
  expect(visibleHistory(historyGroups([]), 100)).toEqual([]);
});
