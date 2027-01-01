import { Range, periodLabel, type Period } from './Range';
import { useMemo, useState, useContext } from 'react';
import { ChevronDown, ChevronRight, ListFilter } from 'lucide-react';
import { formatINR as money, formatDateLabel, formatMonthYearShort, getCurrentMonthKey } from '../utils/dateUtils';
import type { Transaction } from '../types';

import { totals } from '../utils/entries';
import { getLocalDatabaseData } from '../utils/localDatabase';
import { Planning, shiftMonth } from './Planning';

export function Entries({ rows, edit }: { rows: Transaction[]; edit: (row: Transaction) => void }) {
  const [limit, setLimit] = useState(30);
  return (
    <div className="max-h-80 overflow-auto">
      {!rows.length && (
        <div className="text-center p-5">
          <ListFilter size={34} strokeWidth={1.2} className="mx-auto mb-3" />
          No matching entries. Try a wider date range or a shorter search.
        </div>
      )}
      {rows.slice(0, limit).map((row) => (
        <button
          className="flex w-full items-center gap-2 text-left border-b border-[var(--brufin-line)] py-3 hover:bg-[var(--brufin-surface-alt)]"
          key={row.id}
          onClick={() => edit(row)}
        >
          <span className="min-w-0 mr-auto break-words">
            <b>{row.description || row.category}</b>
            <span className="block mt-1">
              {formatDateLabel(row.date)} · {row.category} · {row.paymentMode}
            </span>
          </span>
          <strong>
            {row.type === 'Expense' ? '−' : '+'}
            {money(row.amount)}
          </strong>
        </button>
      ))}
      {rows.length > limit && (
        <button className="bf-btn" onClick={() => setLimit((v) => v + 30)}>
          Show more results
        </button>
      )}
    </div>
  );
}

const labels = ['Income', 'Spending', 'Savings'] as const;

export function MonthReview({
  rows, month, income, expenses, history, children,
}: {
  rows: Transaction[];
  month: string;
  income: () => void;
  expenses: () => void;
  history?: () => void;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const previous = shiftMonth(month, -1);
  const [current, prior] = useMemo(
    () => [month, previous].map(key => rows.filter(row => row.date.startsWith(key))),
    [rows, month, previous],
  );
  const now = totals(current);
  const before = totals(prior);
  const canCompare = current.length > 0 && prior.length > 0;
  const missingMonth = current.length ? previous : month;

  return (
    <div className="border-t border-[var(--brufin-line)] pt-3 text-xs tabular-nums">
      <div className="grid grid-cols-3 gap-2">
        {labels.map(key => {
          const change = Math.round((now[key] - before[key]) * 100) / 100;
          const improved = key === 'Spending' ? change < 0 : change > 0;
          return (
            <div key={key} className="min-w-0">
              {key === 'Savings' ? <span>{key}</span> : (
                <button className="inline-flex items-center hover:underline" onClick={key === 'Income' ? income : expenses}>
                  {key}<ChevronRight size={12} aria-hidden/>
                </button>
              )}
              <strong className="block text-sm mt-1">{money(now[key])}</strong>
              {expanded && canCompare && (
                <span className={improved ? 'text-[var(--brufin-positive-ink)]' : 'text-[var(--brufin-accent-ink)]'}>
                  {change === 0 ? 'Same' : (change > 0 ? '+' : '') + money(change)}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-2 mt-1 -mb-2 font-semibold text-[var(--brufin-accent-ink)]">
        <button className="flex items-center gap-1 min-h-11" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded && canCompare ? 'vs ' + formatMonthYearShort(previous) : 'Compare'}
          <ChevronDown size={14} aria-hidden className={expanded ? 'rotate-180' : ''}/>
        </button>
        {history && <button className="flex items-center gap-1 min-h-11" onClick={history}>
          Balance history <ChevronRight size={14} aria-hidden/>
        </button>}
      </div>
      {expanded && (
        <div className="mt-2 border-t border-[var(--brufin-line)] pt-3">
          {!canCompare && <p className="mb-2">No entries for {formatMonthYearShort(missingMonth)} to compare.</p>}
          {children}
        </div>
      )}
    </div>
  );
}

function Explore({
  rows,
  edit,
  apply,
}: {
  apply: (period: Period) => void;
  rows: Transaction[];
  edit: (row: Transaction) => void;
}) {
  const [text, query] = useState('');
  const period = useContext(Range);
  const [from, start] = useState(period?.from ?? '');
  const [to, end] = useState(period?.to ?? '');
  const [type, filter] = useState('All');
  const invalid = from && to && from > to;
  const found = useMemo(() => {
    const q = text.trim().toLowerCase();
    return rows
      .filter(
        (t) =>
          (!from || t.date >= from) &&
          (!to || t.date <= to) &&
          (type === 'All' || type === t.type) &&
          (!q ||
            [t.date, t.type, t.description, t.category, t.paymentMode, t.remarks, t.amount]
              .join(' ')
              .toLowerCase()
              .includes(q)),
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [text, from, to, type, rows]);
  const sum = totals(found);
  return (
    <section className="bf-panel mb-4">
      <h3>Search all transactions</h3>
      <label className="block">
        Search across all months
        <input
          autoFocus
          type="search"
          placeholder="Description, category, payment method or amount"
          value={text}
          onChange={(e) => query(e.target.value)}
        />
      </label>
      <div className="bf-form sm:!grid-cols-4">
        <label>
          From
          <input type="date" value={from} onChange={(e) => start(e.target.value)} />
        </label>
        <label>
          Through
          <input type="date" value={to} onChange={(e) => end(e.target.value)} />
        </label>
        <label>
          Entry type
          <select value={type} onChange={(e) => filter(e.target.value)}>
            <option>All</option>
            <option>Expense</option>
            <option>Income</option>
          </select>
        </label>
        <button
          className="bf-btn self-end"
          onClick={() => {
            start('');
            end('');
            query('');
            filter('All');
          }}
        >
          Clear filters
        </button>
      </div>
      {invalid ? (
        <p role="alert">Choose an end date on or after the start date.</p>
      ) : (
        <>
          {from && to && (
            <button className="bf-btn bf-main mt-3" onClick={() => apply({ from, to })}>
              Use dates for charts, expenses & income
            </button>
          )}
          <p className="mt-4 mb-2 font-semibold">
            {found.length} {found.length === 1 ? 'entry' : 'entries'} ·{' '}
            {labels
              .filter((k) => type === 'All' || k === (type === 'Income' ? 'Income' : 'Spending'))
              .map((k) => k + ' ' + money(sum[k]))
              .join(' · ')}
          </p>
          <Entries key={JSON.stringify([text, from, to, type])} rows={found} edit={edit} />
        </>
      )}
    </section>
  );
}

export function WorkspaceTools({
  month,
  rows,
  edit,
  contribute,
  tool, open,
  setPeriod,
}: {
  setPeriod: (period: Period | null) => void;
  month: string;
  rows: Transaction[];
  edit: (row: Transaction) => void;
  contribute: (goalId: string) => void;
  tool: string;
  open:(tool: 'search'|'plan'|'')=>void;
}) {
  const period = useContext(Range);
  return (
    <>
      {period && !tool && (
        <div className="mb-3 flex items-center justify-between gap-2 text-xs">
          <span>
            Chart & transaction dates · {periodLabel(period)}. Monthly budgets and bills keep their own
            cycles.
          </span>
          <button className="bf-btn" onClick={() => setPeriod(null)}>
            Reset dates
          </button>
        </div>
      )}
      {tool === 'search' && (
        <Explore
          apply={(value) => {
            setPeriod(value);
            open('');
          }}
          rows={rows}
          edit={edit}
        />
      )}
      {tool === 'plan' && (
        <Planning
          key={month}
          initial={month === 'All' ? getCurrentMonthKey() : month}
          data={getLocalDatabaseData()}
          contribute={contribute}
        />
      )}
    </>
  );
}
