import type { Transaction, TransactionType } from '../types';

export function calculateAmount(value: string) {
  // Strict arithmetic grammar. No evaluation of user-supplied JavaScript.
  if (value.length > 120 || !/^\s*(?:\d+\.?\d*|\.\d+)(?:\s*[+*/-]\s*(?:\d+\.?\d*|\.\d+))*\s*$/.test(value))
    return NaN;
  const tokens = value.match(/[\d.]+|[+*/-]/g)!;
  let total = 0,
    term = Number(tokens[0]);
  for (let i = 1; i < tokens.length; i += 2) {
    const n = Number(tokens[i + 1]);
    if (tokens[i] === '*') term *= n;
    else if (tokens[i] === '/') term /= n;
    else {
      total += term;
      term = tokens[i] === '-' ? -n : n;
    }
  }
  const cents = Math.round((total + term + Number.EPSILON) * 100);
  return Number.isSafeInteger(cents) ? cents / 100 : NaN;
}

export function signature(t: Omit<Transaction, 'id'>) {
  return JSON.stringify([
    t.date,
    t.type,
    t.amount,
    ...[t.description, t.paymentMode, t.category].map((x) => x.trim().toLowerCase().replace(/\s+/g, ' ')),
  ]);
}

export function favourites(rows: Transaction[], type: TransactionType) {
  const counts = new Map<string, { row: Transaction; count: number }>();
  for (const row of rows) {
    if (row.type !== type) continue;
    const key = JSON.stringify([row.category, row.paymentMode, row.description.trim().toLowerCase()]);
    const hit = counts.get(key);
    if (!hit) counts.set(key, { row, count: 1 });
    else {
      hit.count++;
      if (row.date > hit.row.date) hit.row = row;
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || b.row.date.localeCompare(a.row.date))
    .map((hit) => hit.row);
}

export function totals(rows: Transaction[]) {
  let income = 0,
    spending = 0;
  for (const row of rows) {
    if (row.type === 'Income') income += row.amount;
    else spending += row.amount;
  }
  return { Income: income, Spending: spending, Savings: income - spending };
}

// A goal's saved field is the manually recorded opening amount. Linked expenses
// stay in the ledger so edits, removals and Undo are reflected without a second write.
export function contributions(rows: Transaction[]) {
  const amounts = new Map<string, number>();
  for (const row of rows) {
    if (row.type !== 'Expense' || !row.goalId) continue;
    amounts.set(row.goalId, (amounts.get(row.goalId) ?? 0) + Math.round(row.amount * 100));
  }
  return amounts;
}
