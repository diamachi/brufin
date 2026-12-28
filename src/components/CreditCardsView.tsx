import { EmptyArt } from './EmptyArt';
import { Privacy } from './Privacy';
/**
 * Displays card billing-cycle spending and available limits; manages card selection and add/edit forms through parent callbacks.
 */
import React, { useState, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  CreditCard as CardIcon,
  ChevronLeft,
  ChevronRight,
  Check,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Transaction, CreditCard } from '../types';
import { formatINR, formatDateLabel, formatMonthYear, getCurrentMonthKey } from '../utils/dateUtils';
import { getCategoryMeta, getThemedCategoryColor } from '../utils/categories';
import { CategoryIcon } from './CategoryIcon';
import { cardForPayment, statementBalance } from '../utils/financeMath';
import { CardPicker } from './CardPicker';
import { CardFace, cardTones } from './CardFace';
import { ScreenToolbar } from './ScreenHeaders';

import { Statement } from './Planning';
interface Props {
  plans: import('../types').Plan[];
  creditCards: CreditCard[];
  transactions: Transaction[];
  selectedMonth: string;
  onEditTransaction: (t: Transaction) => void;
  onUpdateCreditCards: (cards: CreditCard[]) => Promise<boolean>;
}

const CreditCardsViewComponent: React.FC<Props> = ({
  plans, creditCards,
  transactions,
  selectedMonth,
  onEditTransaction,
  onUpdateCreditCards,
}) => {
  React.useContext(Privacy);
  const [currentIndex, setCurrentIndex] = useState(0);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCard | null>(null);
  const [formBank, setFormBank] = useState('');
  const [formShortName, setFormShortName] = useState('');
  const [formLast4, setFormLast4] = useState('');
  const [formLimit, setFormLimit] = useState('');
  const [cardTone, setCardTone] = useState<CreditCard['cardTone']>('theme');
  const [formStatementDay, setFormStatementDay] = useState('20');

  // Touch swipe handling
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);

  // Calculate card stats
  const cardStats = useMemo(() => {
    return creditCards.map((card) => {
      const today = new Date();
      const [selectedYear, selectedMonthNumber] = (selectedMonth === 'All' ? getCurrentMonthKey() : selectedMonth).split('-').map(Number);
      const selectedIsCurrent = selectedMonth === 'All';
      const statementMonthDate = selectedIsCurrent && today.getDate() <= card.statementDay
        ? new Date(today.getFullYear(), today.getMonth() - 1, 1)
        : new Date(selectedYear, selectedMonthNumber - 1, 1);
      const statementYear = statementMonthDate.getFullYear();
      const statementMonthIndex = statementMonthDate.getMonth();
      const endDay = Math.min(card.statementDay, new Date(statementYear, statementMonthIndex + 1, 0).getDate());
      const end = new Date(statementYear, statementMonthIndex, endDay);
      const priorStatementDay = Math.min(card.statementDay, new Date(statementYear, statementMonthIndex, 0).getDate());
      const start = new Date(statementYear, statementMonthIndex - 1, priorStatementDay);
      start.setDate(start.getDate() + 1);
      const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const cycleStart = dateKey(start);
      const cycleEnd = dateKey(end);
      const cardExpenses = transactions.filter((t) => {
        const matchesMonth = !!t.date && t.date >= cycleStart && t.date <= cycleEnd;
        return matchesMonth && t.type === 'Expense' && cardForPayment(creditCards, t.paymentMode)?.id === card.id;
      });

      const spent = cardExpenses.reduce((sum, t) => sum + t.amount, 0);
      const payment = plans.find(p => p.kind === 'bill' && p.statement === cycleEnd && p.cardId === card.id);
      const paid = payment?.kind === 'bill' ? payment.paid : 0;

      return {
        ...card,
        spent,
        ...statementBalance(spent, paid, card.limit),
        expenses: cardExpenses,
        cycleStart,
        cycleEnd,
      };
    });
  }, [creditCards, transactions, selectedMonth, plans]);

  // Keep index in valid bounds
  const safeIndex = cardStats.length > 0 ? Math.min(currentIndex, cardStats.length - 1) : 0;
  const activeCard = cardStats[safeIndex];

  const handlePrev = () => {
    if (cardStats.length === 0) return;
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : cardStats.length - 1));
  };

  const handleNext = () => {
    if (cardStats.length === 0) return;
    setCurrentIndex((prev) => (prev < cardStats.length - 1 ? prev + 1 : 0));
  };

  /** Handle touch start. Returns the value derived from the inputs and state below. */
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.targetTouches[0].clientX;
  };

  /** Handle touch move. Returns the value derived from the inputs and state below. */
  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.targetTouches[0].clientX;
  };

  const handleTouchEnd = () => {
    if (!touchStartX.current || !touchEndX.current) return;
    const diff = touchStartX.current - touchEndX.current;
    if (diff > 50) {
      handleNext();
    } else if (diff < -50) {
      handlePrev();
    }
    touchStartX.current = null;
    touchEndX.current = null;
  };

  const handleOpenAdd = () => {
    setEditingCard(null);
    setCardTone('theme');
    setFormBank('');
    setFormShortName('');
    setFormLast4('');
    setFormLimit('');
    setFormStatementDay('20');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (card: CreditCard) => {
    setEditingCard(card);
    setCardTone(cardTones.find(t => t.id === card.cardTone)?.id ?? 'theme');
    setFormBank(card.bank);
    setFormShortName(card.shortName);
    setFormLast4(card.last4);
    setFormLimit(card.limit ? card.limit.toString() : '');
    setFormStatementDay(card.statementDay ? card.statementDay.toString() : '20');
    setIsModalOpen(true);
  };

  const handleDeleteCard = async (card: CreditCard) => {
    const confirmMsg = `Remove ${card.shortName}? This will also remove it from the payment options in expenses.`;
    if (plans.some(p => p.kind === 'bill' && p.cardId === card.id)) {
      alert('Remove the saved payments for this card in Plan before deleting the card.');
      return;
    }
    if (confirm(confirmMsg)) {
      const updated = creditCards.filter((c) => c.id !== card.id);
      if (!(await onUpdateCreditCards(updated))) return;
      if (currentIndex >= updated.length) {
        setCurrentIndex(Math.max(0, updated.length - 1));
      }
    }
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const shortNameClean = formShortName.trim();
    const bankClean = formBank.trim() || 'Bank';
    const limitNum = Number(formLimit);
    const stmtDayNum = parseInt(formStatementDay) || 20;
    const last4Clean = formLast4.trim().replace(/\D/g, '').slice(-4) || '0000';

    if (!shortNameClean) return;
    if (cardForPayment(creditCards.filter(c => c.id !== editingCard?.id), shortNameClean)) {
      alert('Choose a different nickname. This one belongs to another card or its history.');
      return;
    }

    if (editingCard) {
      if (stmtDayNum !== editingCard.statementDay && plans.some(p => p.kind === 'bill' && p.cardId === editingCard.id)
          && !confirm('Changing the statement day changes cycle dates. Previously recorded payments stay under their original dates in Plan. Continue?')) return;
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
              statementDay: stmtDayNum,
              cardTone,
            }
          : c
      );
      if (!(await onUpdateCreditCards(updated))) return;
    } else {
      const newCard: CreditCard = {
        id: `card_${Date.now()}`,
        name: `Credit Card - ${shortNameClean}`,
        shortName: shortNameClean,
        bank: bankClean,
        last4: last4Clean,
        limit: limitNum,
        statementDay: stmtDayNum,
        cardTone,
      };
      const updated = [...creditCards, newCard];
      if (!(await onUpdateCreditCards(updated))) return;
      setCurrentIndex(updated.length - 1);
    }

    setIsModalOpen(false);
  };

  const totalSpentAcrossAll = cardStats.reduce((sum, c) => sum + c.spent, 0);

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* 1. Header Overview Bar */}
      <ScreenToolbar
        icon={CardIcon}
        title="Credit Cards"
        subtitle={
          <>
            Cycle spending across cards{' '}
            <strong className="font-bold text-slate-800 dark:text-[var(--brufin-on-dark)]">
              {formatINR(totalSpentAcrossAll)}
            </strong>{' '}
            ({selectedMonth === 'All' ? 'Latest statements' : formatMonthYear(selectedMonth)})
          </>
        }
        meta={cardStats.length > 0 ? `${safeIndex + 1} / ${cardStats.length}` : undefined}
        action={
          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--brufin-accent-bg)] px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition-all hover:bg-[var(--brufin-accent-bg-hover)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>Add credit card</span>
          </button>
        }
      />

      {/* 2. Empty State if no cards exist */}
      {cardStats.length === 0 ? (
        <div className="p-8 text-center rounded-3xl bg-white dark:bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] shadow-sm space-y-3">
          <EmptyArt kind="card"/>
          <h3 className="text-sm font-bold text-slate-800 dark:text-[var(--brufin-on-dark)]">No Credit Cards Added</h3>
          <p className="text-xs text-slate-500 dark:text-[var(--brufin-muted-on-dark)] max-w-xs mx-auto">
            Add a card to track its credit limit and statement cycle. After saving, it will appear in the payment options for new expenses.
          </p>
          <button
            onClick={handleOpenAdd}
            className="px-4 py-2 rounded-xl bg-[var(--brufin-accent-bg)] hover:bg-[var(--brufin-accent-bg-hover)] text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            Add your first credit card
          </button>
        </div>
      ) : (
        activeCard && (
          <section aria-label="Card details" className="space-y-3">
            {cardStats.length > 1 && (
              <div className="flex items-center gap-2">
                <button type="button" aria-label="Previous card" onClick={handlePrev} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--brufin-line)] hover:bg-[var(--brufin-surface-alt)]"><ChevronLeft size={18} /></button>
                <CardPicker cards={cardStats} selected={safeIndex} onSelect={setCurrentIndex} />
                <button type="button" aria-label="Next card" onClick={handleNext} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--brufin-line)] hover:bg-[var(--brufin-surface-alt)]"><ChevronRight size={18} /></button>
              </div>
            )}
            <div onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd} className="touch-pan-y select-none">
              <CardFace card={activeCard} onEdit={() => handleOpenEdit(activeCard)} onDelete={() => handleDeleteCard(activeCard)} />
            </div>
            <Statement key={activeCard.id+activeCard.cycleEnd} plans={plans} cardId={activeCard.id} statement={activeCard.cycleEnd} spent={activeCard.spent}/>
          </section>
        )
      )}

      {/* 4. Filtered Transactions for this single active card */}
      {activeCard && (
        <div className="p-5 rounded-3xl bg-white dark:bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="min-w-0 break-words text-xs font-bold text-slate-900 dark:text-[var(--brufin-on-dark)] uppercase tracking-wider">
              {activeCard.shortName} Expenses
            </h4>
            <span className="text-xs text-slate-500 dark:text-[var(--brufin-muted-on-dark)]">
              Total: {formatINR(activeCard.spent)}
            </span>
          </div>

          {activeCard.expenses.length === 0 ? (
            <div className="border-t border-[var(--brufin-line)] py-8 text-center text-xs text-slate-500 dark:text-[var(--brufin-muted-on-dark)]">
              No expenses recorded for this billing cycle.
            </div>
          ) : (
            <div className="divide-y divide-[var(--brufin-line)] border-t border-[var(--brufin-line)]">
              {activeCard.expenses.map((t) => {
                const meta = getCategoryMeta(t.category);
                return (
                  <div
                    key={t.id}
                    onClick={() => onEditTransaction(t)}
                    className="flex cursor-pointer items-start justify-between gap-3 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-[var(--brufin-hover-dark)]/30 sm:items-center"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div
                        className="category-chip w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                        style={{ '--cat-color': getThemedCategoryColor(meta.name, meta.color) } as React.CSSProperties}
                      >
                        <CategoryIcon name={meta.icon} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 break-words text-xs font-bold leading-snug text-slate-800 dark:text-[var(--brufin-on-dark)]">
                          {t.description || t.category}
                        </p>
                        <p className="mt-0.5 break-words text-xs leading-snug text-slate-500 dark:text-[var(--brufin-muted-on-dark)]">
                          {formatDateLabel(t.date)} {t.remarks && `• ${t.remarks}`}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 whitespace-nowrap text-xs font-black text-rose-600 dark:text-rose-400">
                      -{formatINR(t.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 5. Modal to Add or Edit Credit Card */}
      {isModalOpen && createPortal(
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/75 p-4 flex items-center justify-center animate-fadeIn">
          <div 
            className="w-full max-w-md max-h-[88vh] overflow-y-auto my-auto bg-white dark:bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-3xl shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--brufin-line)] dark:border-[var(--brufin-line)] pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-[var(--brufin-on-dark)]">
                  {editingCard ? 'Edit Credit Card' : 'Add Credit Card'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-[var(--brufin-muted-on-dark)]">
                  Available as a payment method for expenses.
                </p>
              </div>
              <button aria-label="Close card editor" onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-700 dark:hover:text-[var(--brufin-on-dark)]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCard} className="space-y-3.5">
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
                    onClick={() => {
                      handleDeleteCard(editingCard);
                      setIsModalOpen(false);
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
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-slate-500 dark:text-[var(--brufin-muted-on-dark)] text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-[var(--brufin-accent-bg)] hover:bg-[var(--brufin-accent-bg-hover)] text-white text-xs font-bold shadow-sm transition-all"
                  >
                    Save Card
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export const CreditCardsView = React.memo(CreditCardsViewComponent);
