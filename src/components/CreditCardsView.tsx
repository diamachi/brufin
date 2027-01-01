import { getTodayDateString } from '../utils/dateUtils';
import { cardSummary, paymentDue } from '../utils/cardSummary';
import { EmptyArt } from './EmptyArt';
import { Privacy } from './Privacy';
/**
 * Displays card billing-cycle spending and available limits; manages card selection and add/edit forms through parent callbacks.
 */
import React, { useState, useMemo, useRef } from 'react';
import { CardEditor, removeCard } from './CardEditor';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react';
import { Transaction, CreditCard } from '../types';
import { formatINR, formatDateLabel, getCurrentMonthKey } from '../utils/dateUtils';
import { getCategoryMeta, getThemedCategoryColor } from '../utils/categories';
import { CategoryIcon } from './CategoryIcon';
import { cardForPayment, statementBalance } from '../utils/financeMath';
import { CardPicker } from './CardPicker';
import { CardFace } from './CardFace';


import { PayBill } from './Planning';
interface Props {
  addExpense: (name: string) => void;
  plans: import('../types').Plan[];
  creditCards: CreditCard[];
  transactions: Transaction[];
  selectedMonth: string;
  onEditTransaction: (t: Transaction) => void;
  onUpdateCreditCards: (cards: CreditCard[]) => Promise<boolean>;
}

const CreditCardsViewComponent: React.FC<Props> = ({
  plans, creditCards, addExpense,
  transactions,
  selectedMonth,
  onEditTransaction,
  onUpdateCreditCards,
}) => {
  React.useContext(Privacy);
  const todayKey = getTodayDateString();
  const summary = useMemo(() => cardSummary(creditCards, transactions, plans, todayKey),
    [creditCards, transactions, plans, todayKey]);
  const [currentIndex, setCurrentIndex] = useState(0);

  const [editor, setEditor] = useState<CreditCard | 'new' | null>(null);
  const handleOpenAdd = () => setEditor('new');
  const handleOpenEdit = (card: CreditCard) => setEditor(card);
  const handleDeleteCard = async (card: CreditCard) => {
    if (await removeCard(card, { plans, creditCards, onUpdateCreditCards })) {
      setCurrentIndex(index => Math.max(0, Math.min(index, creditCards.length - 2)));
    }
  };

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

  const totalSpentAcrossAll = cardStats.reduce((sum, c) => sum + c.spent, 0);

  return (
    <div className="space-y-3 animate-fadeIn">
      {/* 1. Header Overview Bar */}
      <header className="flex items-center justify-between gap-3">
        <div><h2 className="font-bold">Credit cards</h2><p className="text-xs">{formatINR(totalSpentAcrossAll)} spent across cards this cycle</p></div>
        {creditCards.length > 0 && <button className="bf-btn flex items-center gap-1" onClick={handleOpenAdd}><Plus size={15}/>Add credit card</button>}
      </header>

      {summary.length > 0 && <section className="bf-panel bf-numbers space-y-2">
        <h3>Today · latest statement and new purchases</h3>
        <p className="text-sm">Usage includes the unpaid part of the latest statement and unbilled spending. Older balances are excluded.</p>
        {summary.map(({card, billed, outstanding, unbilled, utilization, dueDate}, index) =>
          <button key={card.id} className="block w-full text-left text-sm py-2 border-b border-[var(--brufin-line)]"
            aria-pressed={safeIndex === index} onClick={() => setCurrentIndex(index)}>
            <strong>{safeIndex === index ? '✓ ' : ''}{card.shortName}{card.archived && ' · Archived'}</strong> · {utilization.toFixed(1)}% used
            <span className="block">Billed {formatINR(billed)} · Unbilled {formatINR(unbilled)}</span>
            <span>{formatINR(outstanding)} unpaid · {dueDate ? 'Due ' + dueDate : 'Due day unset'}</span>
          </button>)}
      </section>}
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
            {!activeCard.archived && <button className="bf-btn w-full" onClick={() => addExpense(activeCard.name)}>Add expense · {activeCard.shortName}</button>}
            <PayBill due={paymentDue(activeCard.cycleEnd, activeCard.dueDay)} key={activeCard.id+activeCard.cycleEnd} plans={plans} cardId={activeCard.id} statement={activeCard.cycleEnd} spent={activeCard.spent}/>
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
                    role="button" tabIndex={0}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEditTransaction(t); } }}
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
                    <span className="bf-numbers max-w-[45%] text-right text-sm font-black text-rose-600 dark:text-rose-400">
                      -{formatINR(t.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {editor && <CardEditor plans={plans} creditCards={creditCards} onUpdateCreditCards={onUpdateCreditCards}
        editingCard={editor === 'new' ? undefined : editor} onAdded={() => setCurrentIndex(creditCards.length)}
        onClose={() => setEditor(null)} />}
    </div>
  );
};

export const CreditCardsView = React.memo(CreditCardsViewComponent);
