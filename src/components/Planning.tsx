import { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Landmark, Target, Trash2 } from 'lucide-react';
import type { Plan } from '../types';
import { formatINR as money, getTodayDateString, formatMonthYear, formatDateLabel } from '../utils/dateUtils';
import { getRecurringPaymentStatuses, getUnifiedMonthlyBalance } from '../utils/storage';
import {
  getLocalDatabaseData,
  saveLocalDatabaseSections,
  type LocalDatabaseData,
} from '../utils/localDatabase';

type Goal = Extract<Plan, { kind: 'goal' }>;
type Worth = Extract<Plan, { kind: 'worth' }>;
type Bill = Extract<Plan, { kind: 'bill' }>;

export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(y, m - 1 + by, 1);
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
}

function usePlans(plans: Plan[]) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function change(item: Plan, remove = false) {
    if (busy || (remove && !confirm('Remove this saved record?'))) return false;
    setBusy(true);
    try {
      if (getLocalDatabaseData().plans !== plans) throw Error();
      const next = plans.filter((row) => row.id !== item.id);
      if (!remove) next.push(item);
      await saveLocalDatabaseSections({ plans: next });
      setMessage(remove ? 'Removed' : 'Saved on this device');
      return true;
    } catch {
      setMessage('Could not save. Review the latest records and check storage.');
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { change, busy, message };
}

export function Statement({
  cardId,
  statement,
  spent,
  plans,
}: {
  cardId: string;
  statement: string;
  spent: number;
  plans: Plan[];
}) {
  const id = 'bill:' + cardId + ':' + statement;
  const existing = plans.find((p): p is Bill => p.kind === 'bill' && p.id === id);
  const { change, busy, message } = usePlans(plans);
  const remaining = Math.round((spent - (existing?.paid ?? 0)) * 100) / 100;
  return (
    <details className="bf-panel">
      <summary className="cursor-pointer font-bold py-2">
        Statement balance · {money(Math.max(remaining, 0))}
        <span className="block mt-1 font-normal">
          {existing
            ? 'Paid ' +
              money(existing.paid) +
              ' · ' +
              (remaining <= 0
                ? 'Settled'
                : (existing.due < getTodayDateString() ? 'Overdue since ' : 'Due ') +
                  formatDateLabel(existing.due))
            : 'Set due date & record payments'}
        </span>
      </summary>
      <form
        key={JSON.stringify(existing)}
        className="bf-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          await change({
            kind: 'bill',
            id,
            cardId,
            statement,
            due: String(fields.get('due')),
            paid: Number(fields.get('paid')),
          });
        }}
      >
        <p className="col-span-full">
          For purchases in this cycle only. Enter the cumulative amount paid. This does not add an expense or
          send money.
        </p>
        {remaining < 0 && (
          <p className="col-span-full">Payments exceed recorded spending by {money(-remaining)}.</p>
        )}
        <label>
          Due date
          <input type="date" name="due" required min={statement} defaultValue={existing?.due} />
        </label>
        <label>
          Total paid (₹)
          <input
            name="paid"
            type="number"
            inputMode="decimal"
            required
            min="0"
            step="0.01"
            defaultValue={existing?.paid ?? 0}
          />
        </label>
        <button className="bf-btn bf-main" disabled={busy}>
          Save payment
        </button>
        {existing && (
          <button type="button" className="bf-btn" onClick={() => change(existing, true)}>
            Remove payment
          </button>
        )}
      </form>
      <p role="status">{message}</p>
    </details>
  );
}

function Goals({ plans }: { plans: Plan[] }) {
  const [editing, set] = useState<Goal>();
  const { change, busy, message } = usePlans(plans);
  const goals = plans.filter((p): p is Goal => p.kind === 'goal');
  return (
    <section className="bf-panel">
      <h3>
        <Target /> Savings goals
      </h3>
      {!goals.length && <p>Set a target and update the amount saved as you go.</p>}
      {goals.map((g) => (
        <div key={g.id} className="py-2">
          <div className="flex items-center gap-2">
            <strong className="mr-auto break-all">{g.name}</strong>
            <button className="bf-btn" onClick={() => set(g)}>
              Edit
            </button>
            <button
              className="bf-btn"
              aria-label={'Delete ' + g.name}
              onClick={async () => {
                if ((await change(g, true)) && editing?.id === g.id) set(undefined);
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
          <progress className="w-full" value={g.saved} max={g.target} />
          {money(g.saved)} of {money(g.target)} ·{' '}
          {g.saved >= g.target ? 'Reached' : money(g.target - g.saved) + ' left'}
        </div>
      ))}
      <form
        className="bf-form"
        key={editing?.id || 'new'}
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget,
            f = new FormData(form);
          if (editing && !plans.includes(editing)) return alert('This goal changed. Open it again.');
          const goal: Goal = {
            id: editing?.id ?? 'goal:' + Date.now(),
            kind: 'goal',
            name: String(f.get('name')).trim(),
            target: Number(f.get('target')),
            saved: Number(f.get('saved')),
          };
          if (await change(goal)) {
            set(undefined);
            form.reset();
          }
        }}
      >
        <label className="col-span-full">
          Goal name
          <input
            name="name"
            required
            maxLength={80}
            defaultValue={editing?.name}
            placeholder="Emergency fund"
          />
        </label>
        <label>
          Target (₹)
          <input type="number" name="target" min="0.01" step="0.01" required defaultValue={editing?.target} />
        </label>
        <label>
          Saved (₹)
          <input type="number" name="saved" min="0" step="0.01" required defaultValue={editing?.saved ?? 0} />
        </label>
        <button className="bf-btn bf-main" disabled={busy}>
          {editing ? 'Save goal' : 'Add goal'}
        </button>
        {editing && (
          <button className="bf-btn" type="button" onClick={() => set(undefined)}>
            Cancel
          </button>
        )}
      </form>
      <p role="status">{message}</p>
    </section>
  );
}

const value = (row: Worth) => row.cash + row.assets - row.debt;

function Timeline({ data, month }: { data: LocalDatabaseData; month: string }) {
  const { plans, investments, loans, monthlyBalances } = data;
  const { change, busy, message } = usePlans(plans);
  const points = plans
    .filter((p): p is Worth => p.kind === 'worth')
    .sort((a, b) => a.month.localeCompare(b.month));
  const current = points.find((p) => p.month === month);
  const balance = getUnifiedMonthlyBalance(monthlyBalances, month);
  const latest = month === getTodayDateString().slice(0, 7);
  const fields = [
    [
      'cash',
      'Cash & bank',
      current?.cash ?? (balance.hasEnd || balance.hasStart ? balance.current : undefined),
    ],
    [
      'assets',
      'Investments',
      current?.assets ??
        (latest ? investments.reduce((a, t) => a + (t.currentValue ?? t.investedAmount), 0) : undefined),
    ],
    [
      'debt',
      'All debts',
      current?.debt ?? (latest ? loans.reduce((a, t) => a + t.currentPrincipal, 0) : undefined),
    ],
  ] as const;
  const scale = Math.max(1, ...points.map((p) => Math.abs(value(p))));
  return (
    <section className="bf-panel">
      <h3>
        <Landmark /> Net worth timeline
      </h3>
      {points.length === 0 && <p>Save a snapshot each month to compare your net worth over time.</p>}
      <div className="max-h-52 overflow-auto">
        {points.map((p) => (
          <div key={p.id} className="flex items-center gap-2">
            <details className="grow">
              <summary className="py-2 cursor-pointer">
                {formatMonthYear(p.month)} · <b>{money(value(p))}</b>
                <span
                  className="block h-1 rounded-full mt-1 bg-[var(--brufin-accent-border)]"
                  style={{ width: (100 * Math.abs(value(p))) / scale + '%' }}
                />
              </summary>
              Cash {money(p.cash)} + investments {money(p.assets)} − debts {money(p.debt)}
            </details>
            <button
              className="bf-btn"
              aria-label={'Delete snapshot ' + p.month}
              onClick={() => change(p, true)}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      </div>
      <p className="mt-2">
        {formatMonthYear(month)} · Confirm balances in ₹. Include unpaid cards and any other debt in the
        total. New current-month estimates use recorded cash, investments and loan principal.
      </p>
      <form
        key={JSON.stringify([month, fields])}
        className="bf-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          if (current && !confirm('Replace the saved snapshot for ' + formatMonthYear(month) + '?')) return;
          await change({
            id: 'worth:' + month,
            kind: 'worth',
            month,
            cash: Number(f.get('cash')),
            assets: Number(f.get('assets')),
            debt: Number(f.get('debt')),
          });
        }}
      >
        {fields.map(([key, label, n]) => (
          <label key={key}>
            {label}
            <input
              name={key}
              type="number"
              step="0.01"
              min={key === 'cash' ? undefined : 0}
              required
              defaultValue={n === undefined ? undefined : n.toFixed(2)}
            />
          </label>
        ))}
        <button className="bf-btn bf-main self-end" disabled={busy}>
          {current ? 'Update' : 'Save'} snapshot
        </button>
      </form>
      <p role="status">{message}</p>
    </section>
  );
}

export function Planning({
  data,
  initial,
  add,
}: {
  data: LocalDatabaseData;
  initial: string;
  add: (month: string) => void;
}) {
  const [month, setMonth] = useState(initial);
  const payments = data.plans
    .filter((p): p is Bill => p.kind === 'bill')
    .sort((a, b) => b.due.localeCompare(a.due));
  const { change, message } = usePlans(data.plans);
  const [year, m] = month.split('-').map(Number);
  const days = new Date(year, m, 0).getDate();
  const entries = useMemo(
    () =>
      getRecurringPaymentStatuses(data.recurringPayments, data.transactions, month)
        .filter((s) => s.isActive)
        .map(({ recurring: r, isPaid }) => ({
          id: r.id,
          name: r.name,
          day: Math.min(days, Math.max(1, Math.floor(Number(r.dueDay) || 5))),
          amount: r.amount,
          paid: isPaid,
        }))
        .sort((a, b) => a.day - b.day),
    [data, month, days],
  );
  const [day, pick] = useState<number>();
  function move(by: number) {
    setMonth(shiftMonth(month, by));
    pick(undefined);
  }
  return (
    <div className="mb-4 space-y-3">
      <div className="flex items-center justify-between">
        <button aria-label="Previous planning month" className="bf-btn" onClick={() => move(-1)}>
          <ChevronLeft size={16} />
        </button>
        <strong>{formatMonthYear(month)}</strong>
        <button aria-label="Next planning month" className="bf-btn" onClick={() => move(1)}>
          <ChevronRight size={16} />
        </button>
      </div>
      {payments.length > 0 && (
        <details className="bf-panel">
          <summary className="font-semibold cursor-pointer">
            Card payments · {payments.length} saved statements
          </summary>
          {payments.map((bill) => (
            <div
              className="flex items-center justify-between gap-2 border-t border-[var(--brufin-line)] py-2"
              key={bill.id}
            >
              <div>
                <b>{data.creditCards.find((c) => c.id === bill.cardId)?.shortName || 'Previous card'}</b> ·
                Statement {formatDateLabel(bill.statement)}
                <p>
                  Due {formatDateLabel(bill.due)} · Paid {money(bill.paid)}
                </p>
              </div>
              <button className="bf-btn" onClick={() => change(bill, true)}>
                Remove
              </button>
            </div>
          ))}
          <p role="status">{message}</p>
        </details>
      )}
      <div className="grid gap-3 lg:grid-cols-3 items-start">
        <section className="bf-panel">
          <h3>
            <CalendarDays /> Recurring payments
          </h3>
          <div className="grid grid-cols-7 gap-y-1 text-center">
            {Array.from('SMTWTFS', (s, i) => (
              <b key={i}>{s}</b>
            ))}
            {Array.from({ length: days }, (_, i) => i + 1).map((d) => {
              const due = entries.filter((r) => r.day === d);
              return (
                <button
                  key={d}
                  disabled={!due.length}
                  aria-pressed={day === d}
                  className="h-10 rounded-lg disabled:opacity-60 enabled:font-bold enabled:bg-[var(--brufin-accent-soft)] aria-pressed:ring-2"
                  style={{ gridColumnStart: d === 1 ? new Date(year, m - 1, 1).getDay() + 1 : undefined }}
                  onClick={() => pick(day === d ? undefined : d)}
                >
                  {d}
                  {due.length > 0 && (
                    <span className="block text-[10px] leading-none">
                      {due.every((x) => x.paid) ? '✓' : '•'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {day && (
            <button className="bf-btn" onClick={() => pick(undefined)}>
              Show full month
            </button>
          )}
          {!entries.length && <p>Add a bill, subscription or SIP to see its due date here.</p>}
          {entries
            .filter((x) => !day || x.day === day)
            .map((x) => (
              <p key={x.id} className="flex justify-between gap-2 border-b border-[var(--brufin-line)] py-2">
                <span>
                  {x.day} · {x.name}
                </span>
                <b>
                  {x.paid ? 'Paid' : 'Due'} {money(x.amount)}
                </b>
              </p>
            ))}
          <p className="my-3 font-bold">
            Unpaid this month · {money(entries.reduce((s, x) => s + (x.paid ? 0 : x.amount), 0))}
          </p>
          <button className="bf-btn" onClick={() => add(month)}>
            Add recurring payment
          </button>
        </section>
        <Goals plans={data.plans} />
        <Timeline data={data} month={month} />
      </div>
    </div>
  );
}
