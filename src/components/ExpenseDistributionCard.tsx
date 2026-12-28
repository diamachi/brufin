import { OptionPicker } from './CardPicker';
import { Range, inPeriod, periodLabel, periodDays } from './Range';
import { Privacy } from './Privacy';
/**
 * Shows expense shares with selectable segments and a keyboard-accessible legend.
 */
import { Entries } from './WorkspaceTools';
import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { Transaction } from '../types';
import { formatINR, formatMonthYear, formatDateLabel, getTodayDateString } from '../utils/dateUtils';
import { EXPENSE_CATEGORIES } from '../utils/categories';


export type DistributionFilterMode = 'monthly' | 'day_wise' | 'specific_date';
export type DistributionChartMode = 'category' | 'method';

interface Props {
  transactions: Transaction[];
  selectedMonth: string; // YYYY-MM or 'All'
  onNavigateToExpenses?: () => void;
  onEditTransaction?: (transaction: Transaction) => void;
  title?: string;
  subtitle?: string;
  className?: string;
}

const METHOD_COLORS = [
  'var(--chart-color-1)',
  'var(--chart-color-2)',
  'var(--chart-color-3)',
  'var(--chart-color-4)',
  'var(--chart-color-5)',
  'var(--chart-color-6)',
  'var(--chart-color-7)',
  'var(--chart-color-8)',
  'var(--chart-color-9)',
  'var(--chart-color-10)',
  'var(--chart-color-11)',
  'var(--chart-color-12)',
  'var(--chart-color-13)',
];

const getCategoryChartColor = (name: string) => {
  const knownIndex = EXPENSE_CATEGORIES.findIndex((category) => category.name.toLowerCase() === name.toLowerCase());
  if (knownIndex >= 0) return METHOD_COLORS[knownIndex % METHOD_COLORS.length];

  let hash = 0;
  for (const character of name.toLowerCase()) hash = (hash * 31 + character.charCodeAt(0)) | 0;
  return METHOD_COLORS[Math.abs(hash) % METHOD_COLORS.length];
};

const ExpenseDistributionCardComponent: React.FC<Props> = ({
  transactions,
  selectedMonth,
  onNavigateToExpenses,
  onEditTransaction,
  title = 'Expense Distribution',
  subtitle,
  className = '',
}) => {
  const period = React.useContext(Range);
  React.useContext(Privacy);
  const [expanded, expand] = useState('');
  const [filterMode, setFilterMode] = useState<DistributionFilterMode>('monthly');
  const [chartMode, setChartMode] = useState<DistributionChartMode>('category');
  const [specificDate, setSpecificDate] = useState<string>(() => {
    // If selectedMonth is current, default to today; otherwise default to 1st of selectedMonth
    const today = getTodayDateString();
    if (selectedMonth !== 'All' && !today.startsWith(selectedMonth)) {
      return `${selectedMonth}-01`;
    }
    return today;
  });

  // Calculate elapsed days in the period for Day-wise burn velocity
  const { daysElapsed } = useMemo(() => {
    const today = new Date();
    if (period) return { daysElapsed: periodDays(period) };
    if (selectedMonth === 'All') {
      const dates = transactions.filter((t) => t.type === 'Expense' && t.date).map((t) => t.date).sort();
      if (dates.length === 0) return { daysElapsed: 1 };
      const [year, month, day] = dates[0].split('-').map(Number);
      const firstExpense = new Date(year, month - 1, day);
      const elapsed = Math.floor((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - firstExpense.getTime()) / 86_400_000) + 1;
      return { daysElapsed: Math.max(1, elapsed) };
    }
    const [y, m] = selectedMonth.split('-').map(Number);
    const totalDays = new Date(y, m, 0).getDate();
    const isCurrent = today.getFullYear() === y && today.getMonth() + 1 === m;
    const elapsed = isCurrent ? Math.min(today.getDate(), totalDays) : totalDays;
    return { daysElapsed: Math.max(1, elapsed) };
  }, [selectedMonth, period, transactions]);

  // Filtered expense transactions according to the active filter mode
  const activeExpenses = useMemo(() => {
    return transactions.filter((t) => {
      if (t.type !== 'Expense') return false;

      if (filterMode === 'specific_date') {
        return t.date === specificDate;
      }

      // For 'monthly' and 'day_wise', filter by selectedMonth
      if (!inPeriod(t.date,period,selectedMonth)) {
        return false;
      }

      return true;
    });
  }, [transactions, selectedMonth, period, filterMode, specificDate]);

  const totalExpenseAmount = useMemo(() => {
    return activeExpenses.reduce((sum, t) => sum + t.amount, 0);
  }, [activeExpenses]);

  // Category breakdown
  const categoryBreakdown = useMemo(() => {
    const map: Record<string, { amount: number; count: number }> = Object.create(null);
    activeExpenses.forEach((t) => {
      if (!map[t.category]) map[t.category] = { amount: 0, count: 0 };
      map[t.category].amount += t.amount;
      map[t.category].count += 1;
    });

    return Object.entries(map)
      .map(([name, data]) => {
        const percent = totalExpenseAmount > 0 ? (data.amount / totalExpenseAmount) * 100 : 0;
        const avgDaily = Math.round(data.amount / daysElapsed);

        const color = getCategoryChartColor(name);
        return { name, amount: data.amount, count: data.count, percent, avgDaily, color };
      })
      .sort((a, b) => b.amount - a.amount);
  }, [activeExpenses, totalExpenseAmount, daysElapsed]);

  // Payment Method breakdown
  const methodBreakdown = useMemo(() => {
    const map: Record<string, { amount: number; count: number }> = Object.create(null);
    activeExpenses.forEach((t) => {
      const mode = t.paymentMode || 'Other';
      if (!map[mode]) map[mode] = { amount: 0, count: 0 };
      map[mode].amount += t.amount;
      map[mode].count += 1;
    });

    return Object.entries(map)
      .map(([name, data], idx) => {
        const percent = totalExpenseAmount > 0 ? (data.amount / totalExpenseAmount) * 100 : 0;
        const avgDaily = Math.round(data.amount / daysElapsed);
        const color = METHOD_COLORS[idx % METHOD_COLORS.length];
        return { name, amount: data.amount, count: data.count, percent, avgDaily, color };
      })
      .sort((a, b) => b.amount - a.amount);
  }, [activeExpenses, totalExpenseAmount, daysElapsed]);

  // Helpers to shift specific date by +/- 1 day
  const groups = chartMode === 'category' ? categoryBreakdown : methodBreakdown;
  let offset = 0;
  const slices = groups.map(item => {
    const gap = groups.length === 1 ? 0 : Math.min(0.55, item.percent / 6);
    const start = offset + gap / 2;
    offset += item.percent;
    return { ...item, start, arc: item.percent - gap };
  });
  const keyFor = (name:string) => JSON.stringify([chartMode,filterMode,specificDate,name]);
  const selected = slices.find(item => keyFor(item.name) === expanded);
  const toggle = (name:string) => expand(selected?.name === name ? '' : keyFor(name));

  const handleShiftDate = (days: number) => {
    if (!specificDate) return;
    const d = new Date(`${specificDate}T12:00:00`);
    if (isNaN(d.getTime())) return;
    d.setDate(d.getDate() + days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    setSpecificDate(`${y}-${m}-${day}`);
  };

  const handleSetToday = () => {
    setSpecificDate(getTodayDateString());
  };

  return (
    <div
      className={`expense-distribution-container p-3.5 sm:p-5 rounded-3xl bg-white dark:bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] shadow-sm space-y-3 sm:space-y-4 transition-colors ${className}`}
    >
      {/* Top Header: Title, Subtitle, and Optional "View All" link */}
      <div className="expense-distribution-header flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center space-x-2.5">
          <div className="w-8 h-8 rounded-2xl bg-[var(--brufin-accent-bg)] dark:bg-[var(--brufin-accent-soft)] dark:text-[var(--brufin-accent-ink)] text-[var(--brufin-accent-on)] flex items-center justify-center shadow-sm shrink-0">
            <BarChart3 className="w-4 h-4 stroke-[2.5]" />
          </div>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-[var(--brufin-on-dark)] tracking-tight">
                {title}
              </h3>
              {filterMode === 'monthly' && (
                <span className="text-xs sm:text-xs font-bold px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300">
                  {period ? periodLabel(period) : selectedMonth === 'All' ? 'All Time' : formatMonthYear(selectedMonth)}
                </span>
              )}
              {filterMode === 'day_wise' && (
                <span className="text-xs sm:text-xs font-bold px-1.5 py-0.2 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                  {daysElapsed} {daysElapsed === 1 ? 'day' : 'days'} average
                </span>
              )}
              {filterMode === 'specific_date' && (
                <span className="text-xs sm:text-xs font-bold px-1.5 py-0.2 rounded bg-[var(--brufin-accent-soft)] text-[var(--brufin-accent-ink)]">
                  Single Day
                </span>
              )}
            </div>
            {subtitle && <p className="text-xs">{subtitle}</p>}
          </div>
        </div>

        {onNavigateToExpenses && (
          <button
            onClick={onNavigateToExpenses}
            className="hidden min-h-11 shrink-0 items-center gap-1 rounded-lg px-1 text-xs font-bold text-[var(--brufin-accent-deep)] transition-transform hover:underline active:scale-95 dark:text-[var(--brufin-accent-ink)] sm:flex"
          >
            <span>View expenses</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex gap-2 max-w-md">
        <OptionPicker label="Time period"
          options={[{id:'monthly',name:period?'Range':selectedMonth==='All'?'All time':'Monthly'},
            {id:'day_wise',name:'Daily avg.'},{id:'specific_date',name:'Date'}]}
          selected={['monthly','day_wise','specific_date'].indexOf(filterMode)}
          onSelect={index=>setFilterMode((['monthly','day_wise','specific_date'] as const)[index])}/>
        <OptionPicker label="Group by" options={[{id:'category',name:'Category'},{id:'method',name:'Method'}]}
          selected={chartMode==='category'?0:1} onSelect={index=>setChartMode(index===0?'category':'method')}/>
      </div>

      {/* Specific Date Picker Toolbar (visible when 'specific_date' is active) */}
      {filterMode === 'specific_date' && (
        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] flex flex-wrap items-center justify-between gap-2 text-xs animate-fadeIn">
          <div className="flex items-center space-x-1.5">
            <button
              type="button"
              onClick={() => handleShiftDate(-1)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white dark:bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] hover:bg-slate-100 dark:hover:bg-[var(--brufin-surface-alt)] text-slate-700 dark:text-white transition-colors"
              title="Previous Day"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <input
              type="date"
              value={specificDate}
              onChange={(e) => setSpecificDate(e.target.value)}
              className="min-h-11 bg-white dark:bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-2.5 py-1 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none cursor-pointer"
            />

            <button
              type="button"
              onClick={() => handleShiftDate(1)}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-white dark:bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] hover:bg-slate-100 dark:hover:bg-[var(--brufin-surface-alt)] text-slate-700 dark:text-white transition-colors"
              title="Next Day"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleSetToday}
              className="min-h-11 rounded-xl bg-[var(--brufin-canvas)] dark:bg-[var(--brufin-surface)] text-[var(--brufin-accent-deep)] dark:text-[var(--brufin-accent-ink)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] px-3 text-xs font-bold hover:bg-[var(--brufin-accent-soft)]/40 transition-colors"
            >
              Today
            </button>
          </div>

        </div>
      )}

      {/* Content Area: Chart & Breakdown or Empty State */}
      {activeExpenses.length === 0 ? (
        <div className="space-y-1.5 border-t border-[var(--brufin-line)] px-4 py-8 text-center text-xs text-slate-500 dark:border-[var(--brufin-line)] dark:text-slate-400">
          <Sparkles className="mx-auto h-5 w-5 text-[var(--brufin-accent-ink)]" />
          <p className="font-semibold text-slate-600 dark:text-slate-400">
            {filterMode === 'specific_date'
              ? `No expenses recorded on ${formatDateLabel(specificDate)}`
              : 'No expenses recorded for this period.'}
          </p>
          <p className="text-xs">
            {filterMode === 'specific_date' ? 'Select another date or add an expense for this day.' : 'Tap + to add your first expense.'}
          </p>
        </div>
      ) : (
        <>
          <div className="grid items-center gap-4 sm:grid-cols-[minmax(12rem,2fr)_3fr]">
            <div className="relative mx-auto w-full max-w-[12rem] sm:max-w-[15rem]">
              <svg viewBox="0 0 120 120" aria-hidden="true" className="w-full -rotate-90">
                {slices.map(item => (
                  <circle key={item.name} cx="60" cy="60" r="48" fill="none" pathLength="100"
                    stroke={item.color} strokeWidth={selected===item?21:16}
                    strokeDasharray={item.arc+' '+(100-item.arc)} strokeDashoffset={-item.start}
                    opacity={!selected || selected===item?1:0.4}
                    className="cursor-pointer transition-opacity" onClick={()=>toggle(item.name)}/>
                ))}
              </svg>
              <div aria-live="polite" className="pointer-events-none absolute inset-[20%] flex flex-col justify-center text-center text-xs">
                <span>{filterMode==='day_wise'?'Daily average':selected?'Selected':'Total spent'}</span>
                <strong className="text-base break-words">{formatINR(filterMode==='day_wise' ? selected?.avgDaily ?? Math.round(totalExpenseAmount/daysElapsed) : selected?.amount ?? totalExpenseAmount)}</strong>
              </div>
            </div>
            <div key={JSON.stringify([chartMode, filterMode, specificDate, selectedMonth, period])}
              role="group" aria-label="Expense shares, highest first"
              className="max-h-[8.25rem] overflow-y-auto snap-y snap-mandatory">
              {slices.map(item=><button key={item.name} type="button" aria-expanded={selected===item}
                className="flex h-11 snap-start w-full items-center gap-3 rounded-xl px-3 text-left text-xs hover:bg-[var(--brufin-surface-alt)] aria-expanded:bg-[var(--brufin-surface-alt)]"
                onClick={()=>toggle(item.name)}>
                <span className="size-3 shrink-0 rounded-full" style={{backgroundColor:item.color}}/>
                <span title={item.name} className="grow min-w-0 font-semibold line-clamp-2 leading-4 break-words">{item.name}</span>
                <span>{item.percent < 0.1 ? '<0.1' : +item.percent.toFixed(1)}%</span>
              </button>)}
            </div>
          </div>
          {selected && <div className="border-t border-[var(--brufin-line)] pt-3 text-xs">
            <strong>{selected.name} · {formatINR(selected.amount)}</strong>
            <Entries key={expanded} rows={activeExpenses.filter(t=>(chartMode==='category'?t.category:t.paymentMode)===selected.name)} edit={t=>onEditTransaction?.(t)}/>
          </div>}
        </>
      )}
    </div>
  );
};

export const ExpenseDistributionCard = React.memo(ExpenseDistributionCardComponent);
