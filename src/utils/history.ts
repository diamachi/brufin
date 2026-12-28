import type { Transaction } from '../types';

export function historyGroups(rows: Transaction[]) {
  const days = new Map<string, { date: string; items: Transaction[]; total: number }>();
  for (const row of rows) {
    const date = row.date || 'Unknown Date';
    let group = days.get(date);
    if (!group) {
      group = { date, items: [], total: 0 };
      days.set(date, group);
    }
    group.items.push(row);
    group.total += row.amount;
  }
  return Array.from(days.values()).sort((a, b) => b.date.localeCompare(a.date));
}

// Only limit rendered rows. Amounts and counts always describe the entire matching day.
export function visibleHistory(groups: ReturnType<typeof historyGroups>, limit: number) {
  const visible: Array<(typeof groups)[number] & { count: number }> = [];
  for (const group of groups) {
    if (limit <= 0) break;
    const count = group.items.length;
    visible.push({ ...group, count, items: count <= limit ? group.items : group.items.slice(0, limit) });
    limit -= count;
  }
  return visible;
}
