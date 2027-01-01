/**
 * Creates or edits transactions. Form state is initialized from an existing record or defaults, validated, and passed to onSave.
 */
import { decide } from './decision';
import { preferences } from '../utils/preferences';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Check, RotateCcw, Plus, Calculator } from 'lucide-react';
import { Transaction, TransactionType, PaymentMethodItem } from '../types';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, getCategoryMeta, getCategoryOptions, getPaymentModes, getThemedCategoryColor } from '../utils/categories';
import { calculateAmount, favourites, signature } from '../utils/entries';
import { formatINR, getTodayDateString, getCurrentTimestampString } from '../utils/dateUtils';
import { CategoryIcon } from './CategoryIcon';
import { useModalDialog } from '../hooks/useModalDialog';

import { CardEditor, type CardActions } from './CardEditor';

interface Props extends CardActions {
  preferredGoal?: string;
  preferredCard?: string;
  rows: Transaction[];
  isOpen: boolean;
  onClose: () => void;
  onSave: (transaction: Omit<Transaction, 'id'>, copy?: boolean) => Promise<boolean>;
  recentDescriptions?: Record<TransactionType, string[]>;
  initialData?: Transaction | null;
  paymentMethods?: PaymentMethodItem[];
  expenseCategories?: string[];
  incomeCategories?: string[];
  onCreateCategory?: (type: TransactionType, name: string) => Promise<boolean>;
  onCreatePaymentMethod?: (name: string) => Promise<boolean>;
}

export const QuickAddModal: React.FC<Props> = ({
  rows, preferredCard, preferredGoal,
  isOpen,
  onClose,
  onSave,
  recentDescriptions: suggestions,
  initialData = null,
  creditCards, plans, onUpdateCreditCards,
  paymentMethods = [],
  expenseCategories,
  incomeCategories,
  onCreateCategory,
  onCreatePaymentMethod,
}) => {
  const [goalId, setGoal] = useState('');
  const goals = plans.filter(p => p.kind === 'goal');
  const [type, setType] = useState<TransactionType>('Expense');
  const recentDescriptions = suggestions?.[type] ?? [];
  const [category, setCategory] = useState<string>('Dining out / Food Delivery');
  const [customCategory, setCustomCategory] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<string>('UPI');
  const [customPaymentMode, setCustomPaymentMode] = useState<string>('');
  const [date, setDate] = useState<string>(getTodayDateString());
  const [remarks, setRemarks] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>('');
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryCreateError, setCategoryCreateError] = useState('');
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [showNewPaymentMethod, setShowNewPaymentMethod] = useState(false);
  const [newPaymentMethodName, setNewPaymentMethodName] = useState('');
  const [paymentCreateError, setPaymentCreateError] = useState('');
  const [isCreatingPaymentMethod, setIsCreatingPaymentMethod] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const [addingCard, setAddingCard] = useState(false);
  const close = () => { if (!saving) onClose(); };
  const dialogRef = useModalDialog<HTMLDivElement>(isOpen && !addingCard, close, { initialFocusRef: amountRef });

  const active = useMemo(() => creditCards.filter(c => !c.archived), [creditCards]);
  const paymentModes = useMemo(() => getPaymentModes(active, paymentMethods), [active, paymentMethods]);
  function label(name: string) {
    const card = active.find(c => c.name === name);
    return card ? card.shortName + (card.last4 && card.last4 !== '0000' ? ' · ' + card.last4 : '') : name;
  }
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!isOpen || !viewport || addingCard) return;
    const fit = () => {
      const sheet = dialogRef.current?.parentElement;
      if (sheet) {
        sheet.style.top = viewport.offsetTop + 'px';
        sheet.style.height = viewport.height + 'px';
      }
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
    };
  }, [isOpen, addingCard, dialogRef]);
  const categories = useMemo(
    () => getCategoryOptions(type, type === 'Expense' ? expenseCategories : incomeCategories),
    [type, expenseCategories, incomeCategories]
  );
  const frequent = useMemo(() => isOpen ? favourites(rows, type).filter(t =>
    categories.some(c => c.name === t.category) && paymentModes.some(m => m.name === t.paymentMode)) : [],
    [rows, type, categories, paymentModes, isOpen]);
  const choices = useMemo(() => {
    const counts = new Map<string, number>();
    if (isOpen) for (const row of rows) if (row.type === type)
      counts.set(row.paymentMode, (counts.get(row.paymentMode) || 0) + 1);
    const top = paymentModes.map(p => p.name).filter(name => name !== 'Other')
      .sort((a,b) => (counts.get(b) || 0) - (counts.get(a) || 0)).slice(0,3);
    if (type === 'Expense' && active.length && !active.some(c => top.includes(c.name)))
      top.splice(2,1,active[0].name);
    return top;
  }, [rows, type, active, paymentModes, isOpen]);
  const recent = useMemo(() => [...new Set([...frequent].sort((a,b) => b.date.localeCompare(a.date))
    .map(t => t.category).concat(categories.map(c => c.name)))].filter(c => c !== 'Other').slice(0,3), [frequent, categories]);
  const value = calculateAmount(amount);
  const suggestion = description.trim() && frequent.find(t =>
    t.description.trim().toLowerCase() === description.trim().toLowerCase());
  const [calculator, showCalculator] = useState(false);
  const [copying, setCopying] = useState(false);
  const editing = copying ? null : initialData;
  const categoryOptions = initialData && !categories.some((item) => item.name === category)
    ? [...categories, getCategoryMeta(category, type === 'Income')]
    : categories;

  useEffect(() => {
    setGoal(initialData?.goalId || preferredGoal || '');
    setAddingCard(false);
    setCopying(false);
    showCalculator(false);
    if (initialData) {
      setError('');
      setCustomPaymentMode('');
      setCustomCategory('');
      setType(initialData.type);
      setCategory(initialData.category);
      setDescription(initialData.description || '');
      setAmount(initialData.amount ? initialData.amount.toString() : '');
      setPaymentMode(initialData.paymentMode || 'UPI');
      setDate(initialData.date || getTodayDateString());
      setRemarks(initialData.remarks || '');
    } else {
      handleClear();
    }
  }, [initialData, isOpen]);

  const handleClear = () => {
    setGoal(preferredGoal || '');
    setType('Expense');
    setCategory(getCategoryOptions('Expense', expenseCategories)[0]?.name || EXPENSE_CATEGORIES[0].name);
    setCustomCategory('');
    setDescription('');
    setAmount('');
    if (frequent[0]?.type === 'Expense') setCategory(frequent[0].category);
    setPaymentMode(active.find(c => c.name === preferredCard)?.name ||
      (frequent[0]?.type === 'Expense' ? frequent[0].paymentMode : paymentModes[0]?.name || 'UPI'));
    setCustomPaymentMode('');
    setDate(getTodayDateString());
    setRemarks('');
    setError('');
    setShowNewCategory(false);
    setNewCategoryName('');
    setCategoryCreateError('');
    setShowNewPaymentMethod(false);
    setNewPaymentMethodName('');
    setPaymentCreateError('');
  };

  const handleTypeChange = (newType: TransactionType) => {
    setType(newType);
    const categoryNames = newType === 'Expense' ? expenseCategories : incomeCategories;
    const options = getCategoryOptions(newType, categoryNames);
    const preferred = !editing && favourites(rows,newType).find(t =>
      options.some(c=>c.name===t.category) && paymentModes.some(m=>m.name===t.paymentMode));
    if (preferred) setPaymentMode(preferred.paymentMode);
    setCategory(preferred?.category || options[0]?.name || (newType === 'Expense' ? EXPENSE_CATEGORIES[0].name : INCOME_CATEGORIES[0].name));
    setShowNewCategory(false);
    setNewCategoryName('');
    setCategoryCreateError('');
  };

  const handleCreateCategory = async () => {
    const name = newCategoryName.trim();
    if (!name || !onCreateCategory) return;
    if (categories.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      setCategoryCreateError('That category already exists.');
      return;
    }
    if (categories.length >= 40) {
      setCategoryCreateError('You can have up to 40 categories in this group.');
      return;
    }
    setIsCreatingCategory(true);
    setCategoryCreateError('');
    try {
      if (await onCreateCategory(type, name)) {
        setCategory(name);
        setNewCategoryName('');
        setShowNewCategory(false);
      } else {
        setCategoryCreateError('Could not add this category. Try again.');
      }
    } finally {
      setIsCreatingCategory(false);
    }
  };

  const handleCreatePaymentMethod = async () => {
    const name = newPaymentMethodName.trim();
    if (!name || !onCreatePaymentMethod) return;
    if (paymentModes.some((mode) => mode.name.toLowerCase() === name.toLowerCase())) {
      setPaymentCreateError('That payment method already exists.');
      return;
    }
    setIsCreatingPaymentMethod(true);
    setPaymentCreateError('');
    try {
      if (await onCreatePaymentMethod(name)) {
        setPaymentMode(name);
        setNewPaymentMethodName('');
        setShowNewPaymentMethod(false);
      } else {
        setPaymentCreateError('Could not add this payment method. Try again.');
      }
    } finally {
      setIsCreatingPaymentMethod(false);
    }
  };

  const handleQuickAmount = (val: number) => {
    setAmount(val.toString());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    const numAmount = calculateAmount(amount);
    if (!amount || !Number.isFinite(numAmount) || numAmount <= 0) {
      setError('Enter a positive amount or a complete calculation.');
      amountRef.current?.focus();
      return;
    }

    if (type === 'Expense' && goalId && !goals.some(g => g.id === goalId)) return setError('This goal is unavailable. Select another goal or None.');
    if (!category) return setError('Choose a category.');
    if (!editing && !paymentModes.some(m => m.name === paymentMode)) return setError('Select an available payment method.');
    const again = (e.nativeEvent as SubmitEvent).submitter?.id === 'another';
    const finalCategory = category === 'Other' && customCategory.trim() ? customCategory.trim() : category;
    const finalPaymentMode = paymentMode === 'Other' && customPaymentMode.trim() ? customPaymentMode.trim() : paymentMode;

    setSaving(true);
    try {
      const entry = {
        type,
        category: finalCategory,
        description: description.trim(),
        amount: numAmount,
        paymentMode: finalPaymentMode,
        date: date || getTodayDateString(),
        ...(type === 'Expense' && goalId ? {goalId} : {}),
        ...(type === 'Expense' && editing?.recurringId ? { recurringId: editing.recurringId } : {}),
        timestamp: editing?.timestamp || getCurrentTimestampString(),
        remarks: remarks.trim(),
      };
      const key = signature(entry);
      if (rows.some(row => row.id !== editing?.id && row.date === entry.date && signature(row) === key)
          && !await decide('A matching entry already exists for this date, amount, category and payment method. Save another?', 'Save another')) return;
      const saved = await onSave(entry, copying);
      if (!saved) {
        setError('Could not save your entry. Check device storage and try again.');
        return;
      }
      try {
        if (preferences.getItem('bf.vibrate') === 'true') navigator.vibrate?.(18);
      } catch { /* A device preference must never prevent a committed entry from closing. */ }
      if (again) {
        setGoal(''); setAmount(''); setCategory(''); setCustomCategory(''); setDescription(''); setRemarks(''); setError('');
        showCalculator(false);
        requestAnimationFrame(() => amountRef.current?.focus());
        return;
      }
    } finally {
      setSaving(false);
    }
    handleClear();
    onClose();
  };

  if (!isOpen) return null;
  if (addingCard) return <CardEditor plans={plans} creditCards={creditCards}
    onUpdateCreditCards={onUpdateCreditCards} onClose={() => setAddingCard(false)}
    onAdded={card => {
      setPaymentMode(card.name);
      setCustomPaymentMode('');
      setShowNewPaymentMethod(false);
    }} />;

  return createPortal(
    <div className="bf-entry fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 transition-all animate-fadeIn" onClick={close}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-add-title"
        tabIndex={-1}
        className="w-full max-w-lg max-h-full sm:max-h-[85dvh] bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden text-slate-800 dark:text-slate-100 outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-2 border-b border-[var(--brufin-line)] dark:border-[var(--brufin-line)] flex items-center justify-between bg-[var(--brufin-surface)] sticky top-0 z-10">
          <div className="flex min-w-0 items-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--brufin-accent-bg)]" />
            <h2 id="quick-add-title" className="truncate text-base font-bold text-slate-900 dark:text-white tracking-tight">
              {editing ? 'Edit transaction' : type === 'Expense' && goalId ? 'Add to ' + (goals.find(g => g.id === goalId)?.name || 'goal') : 'Add transaction'}
            </h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close transaction form"
            className="flex shrink-0 h-11 w-11 items-center justify-center rounded-full hover:bg-slate-100 dark:hover:bg-[var(--brufin-hover-dark)] text-slate-500 hover:text-slate-800 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="min-h-0 flex flex-col">
          <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 pb-6 space-y-3">
          {error && (
            <div role="alert" className="sticky top-0 z-10 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-medium">
              {error}
            </div>
          )}

          {/* Type Toggle (Expense / Income) */}
          <div>
            <span id="quick-add-type-label" className="sr-only text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
              Transaction type <span className="text-rose-600 dark:text-rose-400">*</span>
            </span>
            <div role="group" aria-labelledby="quick-add-type-label" className="grid grid-cols-2 gap-2 p-1 bg-[var(--brufin-surface-alt)] rounded-2xl border border-[var(--brufin-line)] dark:border-[var(--brufin-line)]">
              <button
                type="button"
                aria-pressed={type === 'Expense'}
                onClick={() => handleTypeChange('Expense')}
                className={`min-h-11 py-2 px-2 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  type === 'Expense'
                    ? 'brufin-selected font-bold'
                    : 'border border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <span>Expense</span>
              </button>
              <button
                type="button"
                aria-pressed={type === 'Income'}
                onClick={() => handleTypeChange('Income')}
                className={`min-h-11 py-2 px-2 rounded-xl border text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  type === 'Income'
                    ? 'brufin-selected-positive font-bold'
                    : 'border border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <span>Income</span>
              </button>
            </div>
          </div>

          {initialData && !copying && <button type="button" className="bf-btn" onClick={() => {
            if (!paymentModes.some(m => m.name === paymentMode)) setPaymentMode(paymentModes[0]?.name || 'Other');
            setCopying(true); setDate(getTodayDateString()); setError('');
          }}>Copy as new entry</button>}
          {copying && <p className="text-xs">New copy dated today. The original will stay unchanged.</p>}
          {/* Amount Input */}
          <div>
            <label htmlFor="quick-add-amount" className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
              Amount (₹) <span className="text-rose-600 dark:text-rose-400">*</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400 text-xl font-bold">
                ₹
              </div>
              <input
                id="quick-add-amount"
                ref={amountRef}
                type="text"
                inputMode="decimal"
                maxLength={120}
                required
                aria-required="true"
                placeholder="0.00"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (error) setError('');
                }}
                className="w-full bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] focus:border-[var(--brufin-accent-border)] rounded-2xl pl-9 pr-24 py-3 text-2xl font-black text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
              />
              {!editing && amount && <button type="button" aria-label="Clear form" className="absolute inset-y-0 right-12 w-10 grid place-items-center" onClick={handleClear}><RotateCcw size={16}/></button>}
              <button type="button" className="absolute inset-y-0 right-1 w-12 grid place-items-center" aria-label="Calculator" aria-expanded={calculator} onClick={()=>showCalculator(!calculator)}><Calculator size={19}/></button>
            </div>
            {(calculator || /[+*/-]/.test(amount)) && <div className="flex gap-1 items-center mt-2 flex-wrap">
              {['+','-','*','/'].map(op => <button type="button" className="bf-btn" key={op} onClick={() => {
                setAmount(a => a.replace(/[+*/-]$/, '') + op); amountRef.current?.focus();
              }}>{op}</button>)}
              {/[+*/-]/.test(amount) && Number.isFinite(calculateAmount(amount)) && <strong>= {formatINR(calculateAmount(amount))}</strong>}
            </div>}
            {/* Quick Amount Chips */}
            {!initialData && frequent.length===0 && <div className="flex items-center gap-1.5 mt-2 overflow-x-auto pb-1 text-xs">
              {[50, 100, 200, 500, 1000, 2000].map((quickVal) => (
                <button
                  key={quickVal}
                  type="button"
                  onClick={() => handleQuickAmount(quickVal)}
                  className="min-h-11 px-3 py-1 rounded-xl bg-slate-100 dark:bg-[var(--brufin-canvas)] hover:bg-slate-200 dark:hover:bg-[var(--brufin-surface-alt)] text-slate-700 dark:text-slate-300 font-medium whitespace-nowrap border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] transition-colors text-xs cursor-pointer"
                >
                  {formatINR(quickVal)}
                </button>
              ))}
            </div>}
          </div>

          <div className="bf-options" role="group" aria-label="Recent categories">
            {recent.map(name => <button key={name} type="button" aria-pressed={category === name}
              onClick={() => setCategory(name)}>{name}</button>)}
          </div>
          <details className="bf-choice">
            <summary><span id="quick-add-category-label">Category</span><b>{category==='Other' && customCategory || category || 'Choose'}</b></summary>
            <div role="group" aria-labelledby="quick-add-category-label" className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-1 min-[520px]:grid-cols-2 sm:grid-cols-3">
              {categoryOptions.map((c) => {
                const isSelected = category === c.name;
                return (
                  <button
                    key={c.name}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={e=>{setCategory(c.name); if (c.name!=='Other') e.currentTarget.closest('details')!.open=false;}}
                    className={`flex min-h-11 items-center gap-2 px-3 py-2 rounded-xl text-left text-xs transition-all border cursor-pointer ${
                      isSelected
                        ? 'brufin-selected font-bold'
                        : 'border-[var(--brufin-line)] bg-[var(--brufin-surface-alt)] hover:border-[var(--brufin-accent-border)]/50 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div
                      className="category-chip w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                      style={{ '--cat-color': getThemedCategoryColor(c.name, c.color) } as React.CSSProperties}
                    >
                      <CategoryIcon name={c.icon} className="w-3.5 h-3.5" />
                    </div>
                    <span className="break-words text-left leading-snug">{c.name}</span>
                  </button>
                );
              })}
            </div>
            {onCreateCategory && (
              <div className="mt-2">
                {!showNewCategory ? (
                  <button
                    type="button"
                    onClick={() => { setShowNewCategory(true); setCategoryCreateError(''); }}
                    className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--brufin-line)] px-3 py-2 text-xs font-semibold text-slate-500 transition-colors hover:border-[var(--brufin-accent-border)] hover:text-[var(--brufin-accent-ink)] dark:border-[var(--brufin-line)] dark:text-slate-400 dark:hover:text-[var(--brufin-accent-ink)] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add your own {type.toLowerCase()} category</span>
                  </button>
                ) : (
                  <div className="space-y-2 rounded-xl border border-[var(--brufin-line)] bg-slate-50 p-2 dark:border-[var(--brufin-line)] dark:bg-[var(--brufin-canvas)] animate-fadeIn">
                    <div className="flex gap-2">
                      <input
                        autoFocus
                        type="text"
                        maxLength={36}
                        placeholder={type === 'Expense' ? 'e.g. Pet care' : 'e.g. Freelance'}
                        value={newCategoryName}
                        onChange={(event) => { setNewCategoryName(event.target.value); setCategoryCreateError(''); }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void handleCreateCategory();
                          }
                        }}
                        aria-label={`New ${type.toLowerCase()} category name`}
                        className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--brufin-line)] bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none dark:border-[var(--brufin-line)] dark:bg-[var(--brufin-surface-alt)] dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCreateCategory()}
                        disabled={!newCategoryName.trim() || isCreatingCategory}
                        className="min-h-11 rounded-lg bg-[var(--brufin-accent-bg)] px-3 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[var(--brufin-accent-bg-hover)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                      >
                        {isCreatingCategory ? 'Adding…' : 'Add'}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowNewCategory(false); setNewCategoryName(''); setCategoryCreateError(''); }}
                        aria-label="Cancel new category"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[var(--brufin-hover-dark)] dark:hover:text-white cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    {categoryCreateError && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{categoryCreateError}</p>}
                  </div>
                )}
              </div>
            )}
            {category === 'Other' && (
              <input
                type="text"
                aria-label="Custom category name"
                placeholder={type === 'Expense' ? 'e.g. Home repairs' : 'e.g. Rental income'}
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                className="mt-2 w-full bg-white dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] focus:border-[var(--brufin-accent-border)] focus:ring-1 focus:ring-[var(--brufin-accent-ink)] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)] placeholder-slate-400 focus:outline-none"
              />
            )}
          </details>

          <div className="bf-options" role="group" aria-label="Frequent payments">
            {choices.map(name => <button type="button" key={name} aria-pressed={paymentMode === name}
              onClick={() => setPaymentMode(name)}>{label(name)}</button>)}
            {type === 'Expense' && !active.length && <button type="button" onClick={() => setAddingCard(true)}>+ Add credit card</button>}
          </div>
          <details className="bf-choice">
            <summary className="py-2">
              <span id="quick-add-payment-label">
                {type === 'Expense' ? 'Payment & cards · More' : 'Payment · More'}
                {type === 'Expense' && (
                  <small className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-[var(--brufin-accent-ink)]">
                    <CategoryIcon name="CreditCard" className="h-3.5 w-3.5" />
                    {active.length === 0 ? 'Add your first card'
                      : active.length === 1 ? '1 card available' : `${active.length} cards available`}
                  </small>
                )}
              </span>
              <b>{paymentMode === 'Other' && customPaymentMode || label(paymentMode)}</b>
            </summary>
            {type === 'Expense' && (
              <div role="group" aria-label="Credit cards" className="mb-3 space-y-2 border-b border-[var(--brufin-line)] pb-3">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-xs">Credit cards</strong>
                  <button type="button" onClick={() => setAddingCard(true)}
                    className="flex min-h-11 items-center gap-1 text-xs font-semibold text-[var(--brufin-accent-ink)]">
                    <Plus size={15}/> Add credit card
                  </button>
                </div>
                {active.length === 0 && <p className="text-xs">Add a card here or in Settings → Credit cards. It will appear here for future expenses.</p>}
                <div className="flex flex-wrap gap-1.5">
                  {paymentModes.filter(pm => 'cardId' in pm).map(pm => (
                    <button key={pm.id} type="button" aria-pressed={paymentMode === pm.name}
                      className={`flex min-h-11 max-w-full items-center gap-2 rounded-xl border px-3 text-xs ${paymentMode === pm.name ? 'brufin-selected font-bold' : 'border-[var(--brufin-line)]'}`}
                      onClick={event => {
                        setPaymentMode(pm.name);
                        event.currentTarget.closest('details')!.open = false;
                      }}>
                      <CategoryIcon name={pm.icon} className="h-4 w-4 shrink-0" />
                      <span className="min-w-0 break-words">{paymentMode === pm.name && '✓ '}{label(pm.name)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div role="group" aria-labelledby="quick-add-payment-label" className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
              {paymentModes.filter(pm => type !== 'Expense' || !('cardId' in pm)).map((pm) => {
                const isSelected = paymentMode === pm.name;
                return (
                  <button
                    key={pm.name}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={e=>{setPaymentMode(pm.name); if (pm.name!=='Other') e.currentTarget.closest('details')!.open=false;}}
                    className={`min-h-11 px-3 py-1.5 rounded-xl text-xs transition-all border flex items-center gap-1.5 cursor-pointer ${
                      isSelected
                        ? 'brufin-selected font-bold'
                        : 'border-[var(--brufin-line)] bg-[var(--brufin-surface-alt)] text-slate-700 dark:text-slate-300 hover:border-[var(--brufin-accent-border)]/50'
                    }`}
                  >
                    <CategoryIcon name={pm.icon} className="w-3.5 h-3.5" />
                    <span>{isSelected && '✓ '}{label(pm.name)}</span>
                  </button>
                );
              })}
            </div>
            {onCreatePaymentMethod && (
              <div className="mt-2">
                {!showNewPaymentMethod ? (
                  <button
                    type="button"
                    onClick={() => { setShowNewPaymentMethod(true); setPaymentCreateError(''); }}
                    className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--brufin-line)] px-3 py-2 text-xs font-semibold text-slate-500 transition-colors hover:border-[var(--brufin-accent-border)] hover:text-[var(--brufin-accent-ink)] dark:border-[var(--brufin-line)] dark:text-slate-400 dark:hover:text-[var(--brufin-accent-ink)] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add your own payment method</span>
                  </button>
                ) : (
                  <div className="space-y-2 rounded-xl border border-[var(--brufin-line)] bg-slate-50 p-2 dark:border-[var(--brufin-line)] dark:bg-[var(--brufin-canvas)] animate-fadeIn">
                    <div className="flex gap-2">
                      <input
                        autoFocus
                        type="text"
                        maxLength={36}
                        placeholder="e.g. Cheque"
                        value={newPaymentMethodName}
                        onChange={(event) => { setNewPaymentMethodName(event.target.value); setPaymentCreateError(''); }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void handleCreatePaymentMethod();
                          }
                        }}
                        aria-label="New payment method name"
                        className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--brufin-line)] bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none dark:border-[var(--brufin-line)] dark:bg-[var(--brufin-surface-alt)] dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCreatePaymentMethod()}
                        disabled={!newPaymentMethodName.trim() || isCreatingPaymentMethod}
                        className="min-h-11 rounded-lg bg-[var(--brufin-accent-bg)] px-3 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[var(--brufin-accent-bg-hover)] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                      >
                        {isCreatingPaymentMethod ? 'Adding…' : 'Add'}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowNewPaymentMethod(false); setNewPaymentMethodName(''); setPaymentCreateError(''); }}
                        aria-label="Cancel new payment method"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[var(--brufin-hover-dark)] dark:hover:text-white cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    {paymentCreateError && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">{paymentCreateError}</p>}
                  </div>
                )}
              </div>
            )}
            {paymentMode === 'Other' && (
              <input
                type="text"
                aria-label="Custom payment mode name"
                placeholder="e.g. Bank transfer"
                value={customPaymentMode}
                onChange={(e) => setCustomPaymentMode(e.target.value)}
                className="mt-2 w-full bg-white dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] focus:border-[var(--brufin-accent-border)] focus:ring-1 focus:ring-[var(--brufin-accent-ink)] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)] placeholder-slate-400 focus:outline-none"
              />
            )}
          </details>

          {type === 'Expense' && (goals.length > 0 || goalId) && <div>
            <label className="text-sm font-semibold">Savings goal (optional)
              <select className="bf-input w-full" value={goalId} onChange={e => setGoal(e.target.value)}>
                <option value="">None</option>
                {goalId && !goals.some(g => g.id === goalId) && <option disabled value={goalId}>Unavailable goal</option>}
                {goals.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
            {goalId && <p className="mt-1 text-sm">This counts as spending and adds to your goal.</p>}
          </div>}
          {/* Description */}
          <div>
            <label htmlFor="quick-add-description" className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
              Description
            </label>
            <div className="relative">
              <input
                id="quick-add-description" list="recent-descriptions"
                type="text"
                placeholder={type === 'Expense' ? 'e.g. Lunch or groceries' : 'e.g. Salary or interest'}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="min-h-11 w-full bg-white dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] focus:border-[var(--brufin-accent-border)] focus:ring-1 focus:ring-[var(--brufin-accent-ink)] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)] placeholder-slate-400 focus:outline-none transition-colors"
              />
            </div>
            {/* Suggestions */}
            {suggestion && suggestion.category !== category && <button className="bf-btn mt-2" type="button" onClick={() => setCategory(suggestion.category)}>
              Use previous category · {suggestion.category}
            </button>}
            {suggestion && suggestion.paymentMode !== paymentMode && <button type="button" className="bf-btn" onClick={() => setPaymentMode(suggestion.paymentMode)}>Use {label(suggestion.paymentMode)}</button>}
            <datalist id="recent-descriptions">{recentDescriptions.map(desc=><option value={desc} key={desc}/>)}</datalist>
          </div>

          <details className="bf-choice">
            <summary><span>Date & notes</span><b>{date===getTodayDateString()?'Today':date}{remarks?' · 1 note':''}</b></summary>
          {/* Date Picker */}
          <div className="pt-2">
            <div className="flex items-center justify-between mb-2">
              <label htmlFor="quick-add-date" className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Date
              </label>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setDate(getTodayDateString())}
                  className="min-h-9 text-xs px-3 py-1 rounded-lg bg-slate-100 dark:bg-[var(--brufin-surface-alt)] text-slate-600 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                >
                  Today
                </button>
              </div>
            </div>
            <input
              id="quick-add-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-11 w-full bg-white dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] focus:border-[var(--brufin-accent-border)] focus:ring-1 focus:ring-[var(--brufin-accent-ink)] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)] focus:outline-none accent-[var(--brufin-accent-bg)] [color-scheme:light] dark:[color-scheme:dark]"
            />
          </div>

          {/* Remarks / Custom Labels */}
          <div>
            <label htmlFor="quick-add-remarks" className="block mt-5 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2">
              Notes
            </label>
            <input
              id="quick-add-remarks"
              type="text"
              placeholder={type === 'Expense' ? 'e.g. Split with a friend' : 'e.g. Includes a bonus'}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="w-full bg-white dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] focus:border-[var(--brufin-accent-border)] focus:ring-1 focus:ring-[var(--brufin-accent-ink)] rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)] placeholder-slate-400 focus:outline-none"
            />
          </div>

          </details>
          </div>
          {/* Action Buttons */}
          <div className="bf-entry-actions px-3 pt-2 flex flex-wrap shrink-0 items-center justify-between gap-1 border-t border-[var(--brufin-line)] dark:border-[var(--brufin-line)]">
            <button
              type="button"
              disabled={saving} onClick={close}
              className="min-h-11 px-4 py-2.5 rounded-xl border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] hover:bg-slate-100 dark:hover:bg-[var(--brufin-hover-dark)] text-slate-600 dark:text-slate-400 text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving}
              className="min-h-11 flex-1 py-2.5 rounded-xl bg-[var(--brufin-accent-bg)] hover:bg-[var(--brufin-accent-bg-hover)] text-white text-xs font-bold shadow-md transition-all flex items-center justify-center gap-1.5 active:scale-[0.98] cursor-pointer"
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>{saving ? 'Saving…' : editing ? 'Update entry' : copying ? 'Save copy' : 'Save ' + (value > 0 ? formatINR(value, !Number.isInteger(value)) + ' ' : '') + type.toLowerCase()}</span>
            </button>
            {!initialData && type === 'Expense' && <button id="another" type="submit" className="w-full text-sm font-semibold" disabled={saving}>Save &amp; add another</button>}
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
