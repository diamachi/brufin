import { preferences } from '../utils/preferences';
import { getRecurringPaymentStatuses } from '../utils/storage';
import { getTodayDateString } from '../utils/dateUtils';
import { cardSummary } from '../utils/cardSummary';
import { Privacy } from './Privacy';
/**
 * Aggregates monthly income, expenses, balances, and portfolio figures into the overview dashboard.
 */
import React, { useMemo } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Wallet,
  Banknote,
  Landmark,
  Edit2,
} from 'lucide-react';
import { Transaction, CreditCard, MonthlyAccountBalance } from '../types';
import { formatINR, getGreetingMessage, formatMonthYear, getCurrentMonthKey } from '../utils/dateUtils';
import { getUnifiedMonthlyBalance } from '../utils/storage';
import { ExpenseDistributionCard } from './ExpenseDistributionCard';

import { MonthReview } from './WorkspaceTools';
interface Props {
  recurring: import('../types').RecurringPayment[];
  plans: import('../types').Plan[];
  add: () => void;
  viewMonth: (month: string) => void;
  onEditTransaction: (row:Transaction)=>void;
  transactions: Transaction[];
  monthlyTarget: number;
  creditCards: CreditCard[];
  monthlyBalances?: MonthlyAccountBalance[];
  selectedMonth: string; // YYYY-MM or 'All'
  onNavigateToTransactions: () => void;
  onNavigateToIncome: () => void;
  onNavigateToCards: () => void;
  onNavigateToLoans?: () => void;
  onNavigateToBalances?: () => void;
  onOpenUpdateBalance?: (monthKey: string) => void;
}

const DashboardViewComponent: React.FC<Props> = ({
  transactions, recurring, plans, add, viewMonth,
  monthlyTarget,
  creditCards,
  monthlyBalances = [],
  selectedMonth,
  onNavigateToTransactions,
  onNavigateToIncome,
  onNavigateToCards,
  onNavigateToLoans,
  onNavigateToBalances,
  onEditTransaction, onOpenUpdateBalance,
}) => {
  React.useContext(Privacy);
  const greeting = getGreetingMessage();

  const activeMonthKey = selectedMonth === 'All'
    ? getCurrentMonthKey()
    : selectedMonth;

  const { totalExpense, ccSpending } = useMemo(() => {
    let expense = 0;

    let cardSpend = 0;
    transactions.forEach((t) => {
      if (!t.date?.startsWith(activeMonthKey)) return;
      if (t.type === 'Expense') {
        expense += t.amount;
        if ((t.paymentMode || '').toLowerCase().includes('credit card')) cardSpend += t.amount;
      }
    });
    return { totalExpense: expense, ccSpending: cardSpend };
  }, [transactions, activeMonthKey]);

  const [year, month] = activeMonthKey.split('-').map(Number);
  const previous = getCurrentMonthKey(new Date(year, month - 2, 1));
  const prior = useMemo(() => transactions.filter(t => t.type === 'Expense' && t.date.startsWith(previous)), [transactions, previous]);
  const current = activeMonthKey === getCurrentMonthKey();
  const today = getTodayDateString();
  const showBills = preferences.getItem('bf.bills') !== 'false';
  const bills = useMemo(() => {
    if (!current || !showBills) return [];
    const end = new Date(year,month,0).getDate();
    const scheduled = getRecurringPaymentStatuses(recurring,transactions,activeMonthKey)
      .filter(item => item.isActive && !item.isPaid)
      .map(({recurring:r}) => ({name:r.name, amount:r.amount, card:false,
        date:r.dueDay ? activeMonthKey + '-' + String(Math.min(end,r.dueDay)).padStart(2,'0') : ''}));
    const cards = cardSummary(creditCards,transactions,plans,today).filter(c => c.outstanding > 0)
      .map(c => ({name:c.card.shortName, amount:c.outstanding, card:true, date:c.dueDate || ''}));
    return [...scheduled,...cards].sort((a,b) => (a.date || 'z').localeCompare(b.date || 'z'));
  }, [showBills,current,year,month,activeMonthKey,recurring,transactions,creditCards,plans,today]);
  const remainingBudget = monthlyTarget - totalExpense;
  const isBudgetOvershot = monthlyTarget > 0 && remainingBudget < 0;
  const spentPercent = monthlyTarget > 0 ? Math.round(totalExpense / monthlyTarget * 100) : 0;

  // Unified Bank & Cash Balance for active month (single total balance)
  const unifiedBal = useMemo(() => {
    return getUnifiedMonthlyBalance(monthlyBalances, activeMonthKey);
  }, [monthlyBalances, activeMonthKey]);

  const unifiedDiff = unifiedBal.difference;
  const currentLiquidDisplay = unifiedBal.current;

  return (
    <div className="dashboard-container space-y-4 animate-fadeIn">
      <div className="dashboard-summary-grid grid grid-cols-1 items-start gap-4">
      {/* 2. Budget Health Card with Direct Link to Expenses Page */}
      <div data-tour="budget-card" className={`p-4 sm:p-5 rounded-3xl border transition-all shadow-sm dark:shadow-xl ${
        isBudgetOvershot
          ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/40'
          : 'bg-white dark:bg-[var(--brufin-surface)] border-[var(--brufin-line)] dark:border-[var(--brufin-line)]'
      }`}>
        <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[var(--brufin-muted-on-dark)]">
            Budget · {activeMonthKey === getCurrentMonthKey() ? (greeting.daysLeft === 0 ? 'Last day' : greeting.daysLeft + ' days left') : formatMonthYear(activeMonthKey)}
          </span>
          <span className={`px-3 py-1 rounded-full text-xs font-bold border flex items-center gap-1.5 shrink-0 ${
            isBudgetOvershot
              ? 'bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/40'
              : 'bg-[var(--brufin-positive-soft)] dark:bg-[var(--brufin-accent-active)]/15 text-[var(--brufin-positive-ink)] dark:text-[var(--brufin-positive-ink)] border-[var(--brufin-positive-border)] dark:border-[var(--brufin-accent-border)]/30'
          }`}>
            {!monthlyTarget ? 'No budget' : isBudgetOvershot ? (
              <>
                <AlertCircle className="w-3 h-3" />
                <span>Overshot</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3" />
                <span>On Track</span>
              </>
            )}
          </span>
        </div>

        {/* Dynamic Status Message */}
        <div className="mb-4">
          <h2 className={`text-2xl sm:text-3xl font-black tracking-tight ${
            isBudgetOvershot ? 'text-rose-700 dark:text-rose-400' : 'text-[var(--brufin-positive-ink)] dark:text-[var(--brufin-positive-ink)]'
          }`}>
            {!monthlyTarget ? formatINR(totalExpense) + ' spent'
              : totalExpense === 0 ? formatINR(monthlyTarget) + ' available'
              : isBudgetOvershot
                ? `Overshot by ${formatINR(Math.abs(remainingBudget))}`
                : `Budget remaining ${formatINR(remainingBudget)}`}
          </h2>
        </div>

        {current && monthlyTarget > 0 && <p className="mb-3 text-sm">
          {formatINR(Math.max(0,remainingBudget) / (greeting.daysLeft + 1),true)} per day including today
        </p>}
        {prior.length > 0 && <button className="text-sm underline min-h-11" onClick={() => viewMonth(previous)}>
          {formatMonthYear(previous)} · {formatINR(prior.reduce((sum,t) => sum + t.amount,0))} spent ↗
        </button>}
        {totalExpense === 0 && (transactions.some(t => t.type === 'Expense')
          ? <button className="bf-btn" onClick={() => viewMonth('All')}>No matches · View all expenses</button>
          : <button className="bf-btn bf-main" onClick={add}>Add first expense</button>)}
        {/* Progress Bar */}
        <div className="space-y-1.5 mb-1">
          <div className="flex justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={onNavigateToTransactions}
              className="-my-2.5 inline-flex min-h-11 items-center gap-1 underline decoration-slate-400/50 underline-offset-2 transition-colors hover:text-slate-900 dark:hover:text-white"
            >
              <span>{formatINR(totalExpense)} spent of {formatINR(monthlyTarget)}</span>
              <ArrowRight className="w-3 h-3 inline" />
            </button>
            <span>{spentPercent}%</span>
          </div>
          <div className="w-full h-2 bg-slate-100 dark:bg-[var(--brufin-surface-alt)] rounded-full overflow-hidden p-0.5 border border-[var(--brufin-line)] dark:border-[var(--brufin-line)]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                spentPercent > 100
                  ? 'bg-rose-500 dark:bg-rose-400'
                  : spentPercent > 80
                  ? 'bg-amber-500 dark:bg-amber-400'
                  : 'bg-[var(--brufin-positive-ink)] dark:bg-[var(--brufin-positive-ink)]'
              }`}
              style={{ width: `${Math.min(100, spentPercent)}%` }}
            />
          </div>
        </div>

      </div>
      <section className="bf-panel flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="!mb-1"><Landmark/> Bank &amp; cash</h3>
            <strong className="text-xl">{unifiedBal.hasEnd || unifiedBal.hasStart ? formatINR(currentLiquidDisplay) : 'Not recorded'}</strong>
            {unifiedBal.hasStart && !unifiedBal.hasEnd && <span className="ml-2 text-xs">Opening balance</span>}
          </div>
          {onOpenUpdateBalance && <button className="bf-btn inline-flex items-center gap-2" onClick={()=>onOpenUpdateBalance(activeMonthKey)}><Edit2 size={14}/><span>Update<span className="hidden min-[380px]:inline"> balance</span></span></button>}
        </div>
        <MonthReview month={activeMonthKey} rows={transactions} income={onNavigateToIncome}
          expenses={onNavigateToTransactions} history={onNavigateToBalances}>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div>Opening<strong className="block mt-1">{unifiedBal.hasStart ? formatINR(unifiedBal.startBalance) : 'Not recorded'}</strong></div>
            <ArrowRight size={16} aria-hidden className="text-[var(--brufin-accent-ink)]"/>
            <div className="text-right">Closing<strong className="block mt-1">{unifiedBal.hasEnd ? formatINR(unifiedBal.endBalance) : 'Not recorded'}</strong></div>
          </div>
          {unifiedDiff !== null && <div className="mt-3 flex justify-between gap-2">
            <span>Net change</span>
            <strong>{unifiedDiff > 0 ? '+' : ''}{formatINR(unifiedDiff)}</strong>
          </div>}
          {unifiedBal.notes && <p className="mt-2 italic">{unifiedBal.notes}</p>}
        </MonthReview>
      </section>
      </div>

      {bills.length > 0 && <section className="bf-panel">
        <h3>Upcoming and unpaid bills</h3>
        {bills.map((bill,i) => <button key={i} className="w-full flex flex-wrap justify-between gap-2 min-h-11 text-sm items-center"
          onClick={bill.card ? onNavigateToCards : onNavigateToTransactions}>
          <span>{bill.name} · {bill.date || 'Date unset'}</span><strong>{formatINR(bill.amount)} ↗</strong>
        </button>)}
      </section>}
      {preferences.getItem('bf.distribution') !== 'false' && <ExpenseDistributionCard onEditTransaction={onEditTransaction}
        key={selectedMonth}
        transactions={transactions}
        selectedMonth={selectedMonth}
        onNavigateToExpenses={onNavigateToTransactions}
      />}

      {/* 7. Quick Portfolio Teasers (Cards & Loans) */}
      <div className="dashboard-portfolio-grid grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Credit Card Quick Teaser */}
        <div
          role="button" tabIndex={0}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigateToCards(); } }}
            onClick={onNavigateToCards}
          className="p-4 rounded-2xl bg-white dark:bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer transition-all flex items-center justify-between shadow-sm"
        >
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-[var(--brufin-surface-alt)] text-slate-700 dark:text-slate-300 flex items-center justify-center border border-[var(--brufin-line)] dark:border-[var(--brufin-line)]">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800 dark:text-white">Credit Cards</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{creditCards.length} cards tracked</p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-300">{formatINR(ccSpending)}</span>
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </div>
        </div>

        {/* Loans & Liabilities Teaser */}
        {onNavigateToLoans && (
          <div
            role="button" tabIndex={0}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigateToLoans(); } }}
            onClick={onNavigateToLoans}
            className="p-4 rounded-2xl bg-white dark:bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer transition-all flex items-center justify-between shadow-sm"
          >
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center border border-rose-200 dark:border-rose-800/40">
                <Banknote className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-white">Loans & Debt</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Payoff Predictor</p>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <span className="text-xs font-bold text-rose-600 dark:text-rose-400">Schedule</span>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const DashboardView = React.memo(DashboardViewComponent);
