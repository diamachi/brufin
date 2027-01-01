/**
 * Collects recurring bill details, derives monthly equivalents, and submits the validated schedule to its parent.
 */
import { useModalDialog } from '../hooks/useModalDialog';
import { instalment } from '../utils/financeMath';
import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Check, Calculator, CalendarClock, Repeat } from 'lucide-react';
import { RecurringPayment, CreditCard, PaymentMethodItem } from '../types';
import { EXPENSE_CATEGORIES, getCategoryMeta, getCategoryOptions, getPaymentModes } from '../utils/categories';
import { formatINR, getCurrentMonthKey } from '../utils/dateUtils';

interface Props {
  defaultMonth?: string;
  isOpen: boolean;
  onClose: () => void;
  onSave: (payment: RecurringPayment) => Promise<boolean>;
  initialData?: RecurringPayment | null;
  creditCards?: CreditCard[];
  paymentMethods?: PaymentMethodItem[];
  expenseCategories?: string[];
}

export const AddRecurringModal: React.FC<Props> = ({
  defaultMonth = getCurrentMonthKey(),
  isOpen,
  onClose,
  onSave,
  initialData,
  creditCards = [],
  paymentMethods = [],
  expenseCategories,
}) => {
  // Mode: 'monthly' (Fixed amount every month) or 'total_split' (Total amount / N months)
  const [billingMode, setBillingMode] = useState<'monthly' | 'total_split'>(
    initialData?.billingType || (initialData?.totalAmount ? 'total_split' : 'monthly')
  );

  const defaultCategory = expenseCategories?.[0] || EXPENSE_CATEGORIES[0].name;
  const [name, setName] = useState(initialData?.name || '');
  const [category, setCategory] = useState(initialData?.category || defaultCategory);
  const [monthlyAmount, setMonthlyAmount] = useState(initialData?.amount ? initialData.amount.toString() : '');
  const [totalAmount, setTotalAmount] = useState(initialData?.totalAmount ? initialData.totalAmount.toString() : '');
  const [durationMonths, setDurationMonths] = useState(initialData?.durationMonths ? initialData.durationMonths.toString() : '6');
  const [isOngoing, setIsOngoing] = useState(!initialData?.durationMonths);
  const [paymentMode, setPaymentMode] = useState(initialData?.paymentMode || 'UPI');
  const [dueDay, setDueDay] = useState(initialData?.dueDay ? initialData.dueDay.toString() : '5');
  const [busy, wait] = useState(false);
  const dialog = useModalDialog<HTMLDivElement>(isOpen, () => { if (!busy) onClose(); });
  const [error, setError] = useState('');

  const [startMonth, setStartMonth] = useState(defaultMonth);
  // Sync when initialData changes
  useEffect(() => {
    setError('');
    setStartMonth(initialData ? initialData.startMonth ?? '' : defaultMonth);
    if (initialData) {
      setName(initialData.name || '');
      setCategory(initialData.category || defaultCategory);
      setMonthlyAmount(initialData.amount ? initialData.amount.toString() : '');
      setTotalAmount(initialData.totalAmount ? initialData.totalAmount.toString() : '');
      setDurationMonths(initialData.durationMonths ? initialData.durationMonths.toString() : '6');
      setIsOngoing(!initialData.durationMonths);
      setPaymentMode(initialData.paymentMode || 'UPI');
      setDueDay(initialData.dueDay ? initialData.dueDay.toString() : '5');
      setBillingMode(initialData.billingType || (initialData.totalAmount ? 'total_split' : 'monthly'));
    } else {
      setName('');
      setCategory(defaultCategory);
      setMonthlyAmount('');
      setTotalAmount('');
      setDurationMonths('6');
      setIsOngoing(true);
      setPaymentMode(paymentMethods.find(m => m.name === 'UPI')?.name ?? paymentMethods[0]?.name ?? 'UPI');
      setDueDay('5');
      setBillingMode('monthly');
      setError('');
    }
  }, [initialData, isOpen, defaultCategory, defaultMonth]);

  const paymentModes = useMemo(() => getPaymentModes(creditCards.filter(c => !c.archived), paymentMethods), [creditCards, paymentMethods]);
  const categoryOptions = useMemo(() => {
    const options = getCategoryOptions('Expense', expenseCategories);
    return initialData && !options.some((item) => item.name === category)
      ? [...options, getCategoryMeta(category)]
      : options;
  }, [expenseCategories, initialData, category]);

  // Computed monthly amount based on mode
  const computedMonthly = useMemo(() => {
    if (billingMode === 'monthly') {
      return parseFloat(monthlyAmount) || 0;
    }
    const tot = parseFloat(totalAmount) || 0;
    const mos = parseInt(durationMonths) || 1;
    return mos > 0 ? instalment(tot, mos, 0) : 0;
  }, [billingMode, monthlyAmount, totalAmount, durationMonths]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a bill or subscription name (e.g. Netflix, Rent, Wifi)');
      return;
    }

    let finalMonthly = 0;
    let finalTotal: number | undefined;
    let finalMonths: number | undefined;
    let validityText = 'Ongoing';



    if (billingMode === 'total_split') {
      const tot = parseFloat(totalAmount);
      const mos = parseInt(durationMonths);
      if (isNaN(tot) || tot <= 0) {
        setError('Please enter a valid total amount');
        return;
      }
      if (isNaN(mos) || mos <= 0) {
        setError('Please enter the number of months (e.g. 6 or 12)');
        return;
      }
      if (Math.round(tot * 100) < mos) {
        setError('Each instalment must be at least ₹0.01');
        return;
      }
      finalTotal = tot;
      finalMonths = mos;
      finalMonthly = instalment(tot, mos, 0);
      validityText = `${mos} Mos (Split ₹${tot.toLocaleString('en-IN')})`;
    } else {
      const mo = parseFloat(monthlyAmount);
      if (isNaN(mo) || mo <= 0) {
        setError('Please enter a valid monthly bill amount');
        return;
      }
      finalMonthly = mo;
      if (!isOngoing) {
        const mos = parseInt(durationMonths) || 12;
        finalMonths = mos;
        validityText = `${mos} Months`;
      } else {
        validityText = 'Ongoing';
      }
    }

    if (busy) return;
    wait(true);
    try {
      const saved = await onSave({
        ...initialData,
        id: initialData?.id || `rec_${Date.now()}`,
        name: name.trim(),
        category,
        amount: finalMonthly,
        totalAmount: finalTotal,
        durationMonths: finalMonths,
        billingType: billingMode,
        startMonth: startMonth || undefined,
        validTill: validityText,
        frequency: 'Monthly',
        paymentMode,
        dueDay: parseInt(dueDay) || 5,
      });
      if (saved) onClose();
      else setError('Bill not saved. Check storage or reopen the latest bill to retry.');
    } finally { wait(false); }
  };

  return createPortal(
    <div className="bf-bill fixed inset-0 z-50 overflow-y-auto bg-black/75 p-4 flex items-center justify-center animate-fadeIn">
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="bill-title" tabIndex={-1}
        className="w-full max-w-md bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-3xl shadow-2xl p-5 space-y-4 max-h-[88dvh] overflow-y-auto my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--brufin-line)] dark:border-[var(--brufin-line)] pb-3">
          <div>
            <h3 id="bill-title" className="text-sm font-bold text-[var(--brufin-accent-deep)] dark:text-[var(--brufin-accent-ink)] flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-[var(--brufin-accent-ink)]" />
              <span>{initialData ? 'Edit recurring bill' : 'Add recurring bill'}</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {initialData ? 'Changes apply to unposted bills. Recorded expenses stay unchanged.' : 'Record the payment from Expenses each month.'}
            </p>
          </div>
          <button
            disabled={busy} aria-label="Close bill editor" onClick={onClose}
            className="p-1 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[var(--brufin-hover-dark)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs">
            {error}
          </div>
        )}

        {/* 1. Mode Selector: Monthly vs Split Total */}
        <div>
          <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
            How is this bill calculated?
          </label>
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-[var(--brufin-surface)] rounded-2xl border border-[var(--brufin-line)]/40 dark:border-[var(--brufin-line)]">
            <button
              type="button"
              onClick={() => setBillingMode('monthly')}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                billingMode === 'monthly'
                  ? 'bg-white dark:bg-[var(--brufin-surface-alt)] text-[var(--brufin-accent-deep)] dark:text-[var(--brufin-accent-ink)] shadow-sm border border-[var(--brufin-line)] dark:border-[var(--brufin-line)]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Repeat className="w-3.5 h-3.5" />
              <span>Monthly</span>
            </button>
            <button
              type="button"
              onClick={() => setBillingMode('total_split')}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                billingMode === 'total_split'
                  ? 'bg-white dark:bg-[var(--brufin-surface-alt)] text-[var(--brufin-accent-deep)] dark:text-[var(--brufin-accent-ink)] shadow-sm border border-[var(--brufin-line)] dark:border-[var(--brufin-line)]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>Split over months</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Bill Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
              Bill / Subscription Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              placeholder="e.g. Rent or internet bill"
              aria-label="Bill name" value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              className="w-full bg-slate-50 dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white font-medium focus:outline-none focus:ring-1 focus:ring-[var(--brufin-accent-ink)]"
              required
            />
          </div>

          {/* Amount Inputs based on Mode */}
          {billingMode === 'monthly' ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                  Monthly Amount (₹) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-2.5 text-xs font-bold text-slate-400">₹</span>
                  <input
                    type="number"
                    step="0.01" min="0.01" placeholder="1500"
                    aria-label="Monthly amount" value={monthlyAmount}
                    onChange={(e) => {
                      setMonthlyAmount(e.target.value);
                      setError('');
                    }}
                    className="w-full bg-slate-50 dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl pl-8 pr-3.5 py-2.5 text-xs text-slate-900 dark:text-white font-bold focus:outline-none focus:ring-1 focus:ring-[var(--brufin-accent-ink)]"
                    required
                  />
                </div>
              </div>

              {/* Duration: Ongoing vs Months */}
              <div className="flex items-center justify-between p-2.5 bg-slate-50 dark:bg-[var(--brufin-surface-alt)] rounded-xl border border-[var(--brufin-line)]/50 dark:border-[var(--brufin-line)]">
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="ongoing-check"
                    checked={isOngoing}
                    onChange={(e) => setIsOngoing(e.target.checked)}
                    className="w-4 h-4 rounded text-[var(--brufin-accent-ink)] focus:ring-[var(--brufin-accent-ink)] border-[var(--brufin-line)]"
                  />
                  <label htmlFor="ongoing-check" className="text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    Ongoing indefinite bill (no end date)
                  </label>
                </div>
                {!isOngoing && (
                  <div className="flex items-center space-x-1 shrink-0">
                    <input
                      type="number"
                      min="1"
                      max="120"
                      value={durationMonths}
                      onChange={(e) => setDurationMonths(e.target.value)}
                      className="w-14 bg-white dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-lg px-2 py-1 text-xs text-center font-bold text-slate-900 dark:text-white"
                    />
                    <span className="text-xs text-slate-500 dark:text-slate-400">mos</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3 p-3 rounded-2xl bg-[var(--brufin-canvas)] dark:bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)]">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                    Total Amount (₹) <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">₹</span>
                    <input
                      type="number"
                      step="0.01" min="0.01" placeholder="60000"
                      value={totalAmount}
                      onChange={(e) => {
                        setTotalAmount(e.target.value);
                        setError('');
                      }}
                      className="w-full bg-white dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl pl-7 pr-3 py-2 text-xs text-slate-900 dark:text-white font-bold focus:outline-none"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                    Split Across (Months) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="120"
                    placeholder="6"
                    value={durationMonths}
                    onChange={(e) => {
                      setDurationMonths(e.target.value);
                      setError('');
                    }}
                    className="w-full bg-white dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-bold text-center focus:outline-none"
                    required
                  />
                </div>
              </div>

              {/* Calculated Monthly Banner */}
              <div className="p-2 rounded-xl bg-white/80 dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  First instalment
                </span>
                <span className="text-xs font-black text-[var(--brufin-accent-deep)] dark:text-[var(--brufin-accent-ink)]">
                  {formatINR(computedMonthly)}
                </span>
              </div>
            </div>
          )}

          <label className="block text-xs font-semibold">First payment month
            <input className="mt-1.5 block w-full min-w-0 rounded-xl border border-[var(--brufin-line)] bg-[var(--brufin-surface-alt)] p-3"
              type="month" required={!initialData || !!initialData.startMonth || !isOngoing || billingMode === 'total_split'} pattern="[0-9]{4}-(0[1-9]|1[0-2])" placeholder="YYYY-MM"
              value={startMonth} onChange={e=>setStartMonth(e.target.value)}/>
            {initialData && !initialData.startMonth && !startMonth && <small>Leave blank to keep the existing open start date.</small>}
          </label>
          {/* Due Day & Payment Mode */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                Due Day of Month
              </label>
              <input
                type="number"
                min="1"
                max="31"
                placeholder="5"
                aria-label="Due day of month" required value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-bold focus:outline-none"
              />
              <div className="flex flex-wrap gap-1 mt-1">
                {[1, 5, 10, 15, 25].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDueDay(d.toString())}
                    className={`rounded border px-2 py-1 text-xs font-bold transition-colors cursor-pointer ${
                      dueDay === d.toString()
                        ? 'brufin-selected'
                        : 'border-transparent bg-[var(--brufin-surface-alt)] text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                Payment Mode
              </label>
              <select
                aria-label="Payment method" value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3 py-2 text-xs text-slate-800 dark:text-white font-medium focus:outline-none"
              >
                {!paymentModes.some(m => m.name === paymentMode) && <option value={paymentMode}>{paymentMode} (previous)</option>}
                {paymentModes.map((pm) => (
                  <option key={pm.name} value={pm.name}>{pm.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
              Category
            </label>
            <select
              aria-label="Bill category" value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3 py-2 text-xs text-slate-800 dark:text-white font-medium focus:outline-none"
            >
              {categoryOptions.map((c) => (
                <option key={c.name} value={c.name}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* Live Preview Card */}
          <div className="p-3 rounded-2xl bg-amber-50/60 dark:bg-[var(--brufin-surface-alt)]/60 border border-amber-200/60 dark:border-[var(--brufin-line)] flex items-center justify-between">
            <div className="break-words pr-2">
              <span className="text-xs text-amber-800 dark:text-[var(--brufin-accent-ink)] font-bold uppercase block tracking-wider">
                Monthly Card Preview
              </span>
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200 break-words">
                {name || 'Bill Name'} • Due on {dueDay || '5'}th
              </p>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Via {paymentMode} • {category}
              </span>
            </div>
            <div className="text-right shrink-0">
              <span className="text-sm font-black text-[var(--brufin-accent-deep)] dark:text-[var(--brufin-accent-ink)] block">
                {formatINR(computedMonthly)}
              </span>
              <span className="text-xs text-slate-400">per month</span>
            </div>
          </div>

          {/* Actions */}
          <div className="sticky bottom-0 bg-[var(--brufin-surface)] py-2 flex justify-end gap-2">
            <button
              type="button"
              disabled={busy} onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-800 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              disabled={busy} type="submit"
              className="px-5 py-2.5 rounded-xl bg-[var(--brufin-accent-bg)] hover:bg-[var(--brufin-accent-bg-hover)] text-white text-xs font-black shadow-md flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>{initialData ? 'Save changes' : 'Save bill'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
