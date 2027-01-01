import type { CreditCard, Plan, Transaction } from '../types';
import { cardForPayment, statementBalance } from './financeMath';

function calendarDay(year: number, month: number, day: number) {
  const d = new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()));
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}

export function paymentDue(statement: string, day?: number) {
  if (!day) return undefined;
  const [year,month] = statement.split('-').map(Number);
  const candidate = calendarDay(year,month-1,day);
  return candidate > statement ? candidate : calendarDay(year,month,day);
}

// The last closed statement is distinct from purchases in the open cycle.
export function cardSummary(cards: CreditCard[], rows: Transaction[], plans: Plan[], today: string) {
  const [year, month] = today.split('-').map(Number);
  const byId = new Map<string, Transaction[]>();
  for (const row of rows) {
    if (row.type !== 'Expense' || !row.date || row.date > today) continue;
    const card = cardForPayment(cards, row.paymentMode);
    if (!card) continue;
    if (!byId.has(card.id)) byId.set(card.id, []);
    byId.get(card.id)!.push(row);
  }
  return cards.map(card => {
    const index = calendarDay(year, month-1, card.statementDay) <= today ? month-1 : month-2;
    const statement = calendarDay(year,index,card.statementDay);
    const prior = calendarDay(year,index-1,card.statementDay);
    const dueDate = paymentDue(statement,card.dueDay);
    let billed = 0, unbilled = 0;
    for (const row of byId.get(card.id) ?? []) {
      if (row.date > statement) unbilled += row.amount;
      else if (row.date > prior) billed += row.amount;
    }
    const payment = plans.find(p => p.kind === 'bill' && p.cardId === card.id && p.statement === statement);
    const { outstanding } = statementBalance(billed, payment?.kind === 'bill' ? payment.paid : 0, card.limit);
    return { card, statement, dueDate, billed, outstanding, unbilled,
      utilization: statementBalance(outstanding + unbilled, 0, card.limit).utilization };
  });
}
