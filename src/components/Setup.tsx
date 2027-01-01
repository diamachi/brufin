import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { CardEditor, type CardActions } from './CardEditor';
import { useModalDialog } from '../hooks/useModalDialog';
import { preferences } from '../utils/preferences';
import type { PaymentMethodItem } from '../types';

export function setupStep() {
  const step = preferences.getItem('bf.setup');
  return step === 'budget' || step === 'payments' || step === 'ready' ? step : '';
}
type Step = ReturnType<typeof setupStep>;
interface Props extends CardActions {
  step: Step;
  move: (step: Step) => void;
  budget: number;
  saveBudget: (amount: number) => Promise<boolean>;
  methods: PaymentMethodItem[];
  manage: () => void;
  expense: () => void;
  tour: () => void;
}
export function Setup({step, move, budget, saveBudget, methods, manage, expense, tour, ...cards}: Props) {
  const [amount, change] = useState(String(budget));
  const [editing, edit] = useState(false);
  const [busy, wait] = useState(false);
  const [error, report] = useState('');
  const ref = useModalDialog<HTMLDivElement>(!editing, () => { if (!busy) move(''); });
  React.useEffect(() => { ref.current?.focus(); }, [step, ref]);
  if (editing) return <CardEditor {...cards} onClose={() => edit(false)} />;
  return createPortal(<div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3">
    <div ref={ref} role="dialog" aria-modal="true" tabIndex={-1} aria-labelledby="setup-heading"
      className="bf-panel w-full max-w-md max-h-[90dvh] overflow-auto space-y-4">
      <p className="text-sm">Optional setup · {step === 'budget' ? 1 : step === 'payments' ? 2 : 3} of 3</p>
      <h2 id="setup-heading" className="text-xl font-bold">{step === 'budget' ? 'How much do you plan to spend each month?' : step === 'payments' ? 'Payment methods' : 'Your ledger is ready'}</h2>
      {step === 'budget' ? <form className="space-y-3" onSubmit={async e => {
        e.preventDefault();
        if (busy) return;
        wait(true);
        if (await saveBudget(Number(amount))) move('payments');
        else report('Could not save the budget. Check storage and retry.');
        wait(false);
      }}>
        <label>Monthly budget (₹)<input className="bf-input w-full" type="number" min=".01" step=".01" inputMode="decimal" required value={amount} onChange={e => change(e.target.value)}/></label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="bf-btn bf-main">Continue</button>
        <button disabled={busy} type="button" className="px-4" onClick={() => move('payments')}>Skip</button>
      </form> : step === 'payments' ? <>
        <p className="text-sm">Pick a card by nickname under Payment &amp; cards. See purchases in Cards and manage cards in Settings → Credit cards.</p>
        <h3 className="font-semibold">When you add an expense</h3>
        <ul className="flex flex-wrap gap-2">{[...methods.map(m => m.name), ...cards.creditCards.map(c => c.shortName)].map((name,i) =>
          <li key={i} className="rounded-xl bg-[var(--brufin-surface-alt)] p-2 break-all">{name}</li>)}</ul>
        <div className="bf-options"><button onClick={() => edit(true)}>Add credit card</button><button onClick={manage}>Manage methods</button></div>
        <button className="bf-btn" onClick={() => move('ready')}>{cards.creditCards.length ? 'Continue' : 'Skip'}</button>
      </> : <div className="grid gap-2">
        <button className="bf-btn bf-main" onClick={() => { move(''); expense(); }}>Add first expense</button>
        <button onClick={() => move('')}>Go to dashboard</button>
        <button onClick={() => { move(''); tour(); }}>Take a tour</button>
      </div>}
      <div className="flex justify-between">
        {step !== 'budget' && <button onClick={() => move(step === 'ready' ? 'payments' : 'budget')}>Back</button>}
        {step !== 'ready' && <button disabled={busy} onClick={() => move('')}>Finish setup early</button>}
      </div>
    </div>
  </div>, document.body);
}
