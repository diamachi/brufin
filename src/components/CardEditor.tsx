import { decide } from './decision';
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CreditCard as CardIcon, Trash2, X } from 'lucide-react';
import type { CreditCard, Plan } from '../types';
import { useModalDialog } from '../hooks/useModalDialog';
import { cardForPayment } from '../utils/financeMath';
import { cardTones } from './CardFace';

export interface CardActions {
  plans: Plan[];
  creditCards: CreditCard[];
  onUpdateCreditCards: (cards: CreditCard[]) => Promise<boolean>;
}

export async function removeCard(card: CreditCard, { plans, creditCards, onUpdateCreditCards }: CardActions) {
  if (plans.some(p => p.kind === 'bill' && p.cardId === card.id)) {
    await decide('Review saved bill payments for ' + card.shortName + ' under Cards before removing this card.');
    return false;
  }
  if (!await decide(`Remove ${card.shortName} from your cards and expense payment options? Existing expenses will stay in your history.`, "Remove card")) return false;
  const saved = await onUpdateCreditCards(creditCards.filter(c => c.id !== card.id));
  if (!saved) await decide('Card removal failed. Check storage and try again.');
  return saved;
}

interface Props extends CardActions {
  editingCard?: CreditCard;
  onClose: () => void;
  onAdded?: (card: CreditCard) => void;
}

export function CardEditor({ plans, creditCards, onUpdateCreditCards, editingCard, onClose, onAdded }: Props) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dialogRef = useModalDialog<HTMLDivElement>(true, () => { if (!busy) onClose(); });
  const [due, changeDue] = useState(String(editingCard?.dueDay ?? ''));
  const [formBank, setFormBank] = useState(editingCard?.bank ?? '');
  const [formShortName, setFormShortName] = useState(editingCard?.shortName ?? '');
  const [formLast4, setFormLast4] = useState(editingCard?.last4 ?? '');
  const [formLimit, setFormLimit] = useState(editingCard?.limit?.toString() ?? '');
  const [cardTone, setCardTone] = useState<CreditCard['cardTone']>(editingCard?.cardTone ?? 'theme');
  const [formStatementDay, setFormStatementDay] = useState(String(editingCard?.statementDay || 20));

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const shortNameClean = formShortName.trim();
      const bankClean = formBank.trim() || 'Bank';
      const limitNum = Number(formLimit);
      const stmtDayNum = parseInt(formStatementDay) || 20;
      const last4Clean = formLast4.trim().replace(/\D/g, '').slice(-4) || '0000';

      if (!shortNameClean) return setError('Enter a nickname.');
      if (cardForPayment(creditCards.filter(c => c.id !== editingCard?.id), shortNameClean)) {
        setError('Choose a different nickname. This one belongs to another card or its history.');
        return;
      }

      if (editingCard) {
        if (stmtDayNum !== editingCard.statementDay && plans.some(p => p.kind === 'bill' && p.cardId === editingCard.id)
            && !await decide('Changing the statement day changes cycle dates. Previously recorded payments stay under their original dates under Cards.', 'Change day')) return;
        const updated = creditCards.map((c) =>
          c.id === editingCard.id
            ? {
                ...c,
                previousNames: c.shortName === shortNameClean ? c.previousNames
                  : [...new Set([...(c.previousNames ?? []), c.shortName])],
                name: `Credit Card - ${shortNameClean}`,
                shortName: shortNameClean,
                bank: bankClean,
                last4: last4Clean,
                limit: limitNum,
                statementDay: stmtDayNum, dueDay: due ? Number(due) : undefined,
                cardTone,
              }
            : c
        );
        if (!(await onUpdateCreditCards(updated))) return setError('Could not save this card. Check storage and retry.');
      } else {
        const newCard: CreditCard = {
          id: `card_${Date.now()}`,
          name: `Credit Card - ${shortNameClean}`,
          shortName: shortNameClean,
          bank: bankClean,
          last4: last4Clean,
          limit: limitNum,
          statementDay: stmtDayNum, dueDay: due ? Number(due) : undefined,
          cardTone,
        };
        const updated = [...creditCards, newCard];
        if (!(await onUpdateCreditCards(updated))) return setError('Could not save this card. Check storage and retry.');
        onAdded?.(newCard);
      }
      onClose();
    } finally { setBusy(false); }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/75 p-3 sm:p-4 flex items-center justify-center animate-fadeIn">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="card-editor-title" tabIndex={-1}
        className="w-full max-w-md max-h-[88vh] overflow-y-auto my-auto bg-white dark:bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-3xl shadow-2xl p-3 sm:p-4 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--brufin-line)] dark:border-[var(--brufin-line)] pb-3">
          <div>
            <h3 id="card-editor-title" className="text-sm font-bold text-slate-900 dark:text-[var(--brufin-on-dark)]">
              {editingCard ? 'Edit Credit Card' : 'Add Credit Card'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-[var(--brufin-muted-on-dark)]">
              Find this card under Payment & cards → Credit cards when adding an expense.
            </p>
          </div>
          <button aria-label="Close card editor" disabled={busy} onClick={onClose} className="text-slate-400 hover:text-slate-700 dark:hover:text-[var(--brufin-on-dark)]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form aria-busy={busy} onSubmit={handleSaveCard} className="space-y-3.5">
          <div>
            <label htmlFor="formShortName" className="block text-xs font-bold text-slate-500 dark:text-[var(--brufin-muted-on-dark)] uppercase tracking-wider mb-1">
              Card nickname <span className="text-rose-700 dark:text-rose-300">*</span>
            </label>
            <input id="formShortName"
              type="text"
              placeholder="e.g. Everyday card"
              value={formShortName}
              onChange={(e) => setFormShortName(e.target.value)}
              className="w-full bg-[var(--brufin-canvas)] dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)] focus:outline-none"
              required
            />
          </div>

          <div>
            <label htmlFor="formBank" className="block text-xs font-bold text-slate-500 dark:text-[var(--brufin-muted-on-dark)] uppercase tracking-wider mb-1">
              Bank / Issuer
            </label>
            <input id="formBank"
              type="text"
              placeholder="e.g. HDFC Bank"
              value={formBank}
              onChange={(e) => setFormBank(e.target.value)}
              className="w-full bg-[var(--brufin-canvas)] dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)] focus:outline-none"
            />
          </div>

          <label className="block text-sm">Payment due day (optional)
            <input type="number" inputMode="numeric" min="1" max="31" placeholder="1–31" value={due}
              onChange={e => changeDue(e.target.value)} className="bf-input w-full"/>
          </label>
          <div className="grid grid-cols-2 items-end gap-2">
            <div>
              <label htmlFor="formLimit" className="block text-xs font-bold text-slate-500 dark:text-[var(--brufin-muted-on-dark)] uppercase tracking-wider mb-1">
                Credit Limit (₹) <span className="text-rose-700 dark:text-rose-300">*</span>
              </label>
              <input id="formLimit" min="0.01" step="0.01"
                type="number"
                placeholder="e.g. 150000"
                value={formLimit}
                onChange={(e) => setFormLimit(e.target.value)}
                className="w-full bg-[var(--brufin-canvas)] dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)] font-bold focus:outline-none"
                required
              />
            </div>

            <div>
              <label htmlFor="formStatementDay" className="block text-xs font-bold text-slate-500 dark:text-[var(--brufin-muted-on-dark)] uppercase tracking-wider mb-1">
                Statement day
              </label>
              <input id="formStatementDay"
                type="number"
                min="1"
                max="31"
                placeholder="e.g. 20"
                value={formStatementDay}
                onChange={(e) => setFormStatementDay(e.target.value)}
                className="w-full bg-[var(--brufin-canvas)] dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="formLast4" className="block text-xs font-bold text-slate-500 dark:text-[var(--brufin-muted-on-dark)] uppercase tracking-wider mb-1">
              Last 4 Digits
            </label>
            <input id="formLast4" inputMode="numeric" pattern="[0-9]{4}"
              type="text"
              maxLength={4}
              placeholder="e.g. 4521"
              value={formLast4}
              onChange={(e) => setFormLast4(e.target.value)}
              className="w-full bg-[var(--brufin-canvas)] dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)] font-mono focus:outline-none"
            />
          </div>

          <fieldset>
            <legend className="text-xs font-semibold">Outline colour · {cardTones.find(t => t.id === cardTone)?.label}</legend>
            <div className="mt-2 grid grid-cols-6 gap-1.5">
              {cardTones.map(tone => (
                <button key={tone.id} type="button" title={tone.label} aria-label={tone.label}
                  aria-pressed={cardTone === tone.id} onClick={() => setCardTone(tone.id)}
                  className={`${tone.style} grid h-10 min-w-0 place-items-center rounded-xl border-2 border-current`}>
                  {cardTone === tone.id ? <Check size={19} /> : <CardIcon size={17} />}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="pt-2 flex justify-between">
            {editingCard && (
              <button
                type="button"
                disabled={busy} onClick={async () => {
                  if (await removeCard(editingCard, { plans, creditCards, onUpdateCreditCards })) onClose();
                }}
                className="text-rose-700 dark:text-rose-300 hover:underline text-xs flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Card</span>
              </button>
            )}
            <div className="flex gap-2 ml-auto">
              <button
                type="button"
                disabled={busy} onClick={onClose}
                className="px-4 py-2 rounded-xl text-slate-500 dark:text-[var(--brufin-muted-on-dark)] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                disabled={busy} type="submit"
                className="px-5 py-2 rounded-xl bg-[var(--brufin-accent-bg)] hover:bg-[var(--brufin-accent-bg-hover)] text-white text-xs font-bold shadow-sm transition-all"
              >
                Save Card
              </button>
            </div>
          </div>
        {error && <p role="alert">{error}</p>}
        </form>
      </div>
    </div>,
    document.body
  );
}
