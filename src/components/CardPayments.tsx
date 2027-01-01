import { useState } from 'react';
import { decide } from './decision';
import type { Plan } from '../types';
import { formatINR as money, formatDateLabel } from '../utils/dateUtils';
import {
  getLocalDatabaseData,
  saveLocalDatabaseSections,
} from '../utils/localDatabase';

type Bill = Extract<Plan, { kind: 'bill' }>;

function useBillPayments(plans: Plan[]) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function change(item: Bill, remove = false) {
    if (busy || (remove && !await decide('Remove this saved payment?', 'Remove'))) return false;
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

export function PayBill({
  cardId,
  statement, due,
  spent,
  plans,
}: {
  cardId: string;
  statement: string;
  due?: string;
  spent: number;
  plans: Plan[];
}) {
  const id = 'bill:' + cardId + ':' + statement;
  const existing = plans.find((p): p is Bill => p.kind === 'bill' && p.id === id);
  const { change, busy, message } = useBillPayments(plans);
  const remaining = Math.round((spent - (existing?.paid ?? 0)) * 100) / 100;
  if (spent <= 0) return null;
  return <>
    <button className="bf-btn bill-paid grow-0 shrink-0 ml-auto" disabled={busy || remaining <= 0}
      onClick={() => change({ kind: 'bill', id, statement, cardId, due: existing?.due ?? due ?? statement, paid: spent })}>
      {remaining <= 0 ? '✓ Bill paid' : 'Paid the bill'}
    </button>
    {message.startsWith('Could') && <span role="alert" className="basis-full text-sm">{message}</span>}
  </>;
}

export function CardPayments({ plans, cardId }: { plans: Plan[]; cardId: string }) {
  const { change, busy, message } = useBillPayments(plans);
  const payments = plans
    .filter((p): p is Bill => p.kind === 'bill' && p.cardId === cardId)
    .sort((a, b) => b.due.localeCompare(a.due));
  if (!payments.length) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer py-3 font-semibold">Card payments ({payments.length})</summary>
      {payments.map(bill => (
        <div className="flex items-center justify-between gap-2 border-t border-[var(--brufin-line)] py-2" key={bill.id}>
          <div>Statement {formatDateLabel(bill.statement)}<p>Paid {money(bill.paid)}</p></div>
          <button className="bf-btn" disabled={busy} onClick={() => change(bill, true)}>Remove</button>
        </div>
      ))}
      <p role="status">{message}</p>
    </details>
  );
}
