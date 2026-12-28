import { useMemo, useState, type ReactNode } from 'react';
import { historyGroups, visibleHistory } from '../utils/history';
import type { Transaction } from '../types';

const batchSize = 100;
type Group = ReturnType<typeof visibleHistory>[number];

export function HistoryList({ rows, children }: { rows: Transaction[]; children: (group: Group) => ReactNode }) {
  const [limit, setLimit] = useState(batchSize);
  const groups = useMemo(() => historyGroups(rows), [rows]);
  const visible = useMemo(() => visibleHistory(groups, limit), [groups, limit]);
  return <>
    {visible.map(children)}
    {rows.length > limit && (
      <button type="button" onClick={() => setLimit(n => n + batchSize)}
        className="min-h-11 w-full rounded-xl border border-[var(--brufin-line)] bg-[var(--brufin-surface)] px-3 text-xs font-semibold hover:bg-[var(--brufin-surface-alt)]">
        Show more · {limit} of {rows.length} entries shown
      </button>
    )}
  </>;
}
