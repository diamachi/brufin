/**
 * Application coordinator: owns finance state, navigation, imports, and persistence callbacks. Screens receive data and actions through props; storage stays in the utility layer.
 */
import { createPortal } from 'react-dom';
import { Setup, setupStep } from './components/Setup';
import { preferences } from './utils/preferences';
import { decide } from './components/decision';
import { setUserOnboarded } from './utils/storage';
import { Range, type Period } from './components/Range';
import { WorkspaceTools } from './components/WorkspaceTools';
import { Privacy } from './components/Privacy';
import { signature } from './utils/entries';
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { getLocalDatabaseData, saveLocalDatabaseSections } from './utils/localDatabase';
import { validateData } from './utils/validateData';
import { Transaction, RecurringPayment, ViewTab } from './types';
import {
  loadTransactions,
  saveTransactions,
  loadMonthlyTarget,
  loadPaymentMethods,
  loadExpenseCategories,
  loadIncomeCategories,
  postRecurringPaymentToExpenses,
  getRecurringPaymentStatuses,
  clearAllData,
  hasUserOnboarded,
  hasSeenGuidedTour,
  markGuidedTourSeen,
  resetGuidedTour,
  isDemoModeActive,
  setDemoModeActive,
  loadDemoDataset,
  isBalancePromptsEnabled,
  setBalancePromptsEnabled,
  getDismissedBalancePrompts,
  getUnifiedMonthlyBalance,
  isDiagnosticsEnabled,
  setDiagnosticsEnabled,
} from './utils/storage';
import { BackupReminder } from './components/Backups';
import { useBackups } from './hooks/useBackups';
import { useWebUpdate } from './hooks/useWebUpdate';
import { UpdateBanner, WhatsNew, UpdateCheck } from './components/WebUpdates';
import { Navbar } from './components/Navbar';
import { BottomNav } from './components/BottomNav';
import { DiagnosticsBar } from './components/DiagnosticsBar';
import { DesktopNav } from './components/DesktopNav';
import { QuickAddModal } from './components/QuickAddModal';
import { AddRecurringModal } from './components/AddRecurringModal';
import { MonthlyBalancePromptModal, BalancePromptMode } from './components/MonthlyBalancePromptModal';
import { getCurrentMonthKey } from './utils/dateUtils';
import { Smartphone } from 'lucide-react';
import { parseHistoricalDataFile } from './utils/archiveImport';
import type { InvestSubTab } from './components/InvestmentsView';
import { useTheme } from './hooks/useTheme';
import { useToast } from './hooks/useToast';
import { useFinanceData } from './hooks/useFinanceData';

const ArchiveViewerModal = React.lazy(() => import('./components/ArchiveViewerModal').then((module) => ({ default: module.ArchiveViewerModal })));
const DiagnosticsModal = React.lazy(() => import('./components/DiagnosticsModal').then((module) => ({ default: module.DiagnosticsModal })));
const DashboardView = React.lazy(() => import('./components/DashboardView').then((module) => ({ default: module.DashboardView })));
const ExpensesView = React.lazy(() => import('./components/ExpensesView').then((module) => ({ default: module.ExpensesView })));
const IncomeView = React.lazy(() => import('./components/IncomeView').then((module) => ({ default: module.IncomeView })));
const BalancesView = React.lazy(() => import('./components/BalancesView').then((module) => ({ default: module.BalancesView })));
const CreditCardsView = React.lazy(() => import('./components/CreditCardsView').then((module) => ({ default: module.CreditCardsView })));
const InvestmentsView = React.lazy(() => import('./components/InvestmentsView').then((module) => ({ default: module.InvestmentsView })));
const SettingsModal = React.lazy(() => import('./components/SettingsModal').then((module) => ({ default: module.SettingsModal })));
import { PageHelpModal } from './components/PageHelpModal';
const OnboardingModal = React.lazy(() => import('./components/OnboardingModal').then((module) => ({ default: module.OnboardingModal })));
const GuidedTour = React.lazy(() => import('./components/GuidedTour').then((module) => ({ default: module.GuidedTour })));
import { InstallGuide } from './components/InstallGuide';
import { browserDemoOnly, consumeInstallQueryParam, isIOSDevice, isIOSInstallRequest } from './utils/installMode';

const VIEW_TITLES: Record<ViewTab, string> = {
  dashboard: 'Dashboard',
  expenses: 'Expenses',
  income: 'Income',
  balances: 'Balances',
  cards: 'Cards',
  investments: 'Investments & loans',
};

export const App: React.FC = () => {
  const { theme, setTheme, colorPalette, setColorPalette, appScale, updateAppScale } = useTheme();
  const { toast, showToast, dismiss } = useToast();


  // Onboarding & Demo Mode state
  const [hasOnboarded, setHasOnboarded] = useState<boolean>(() => {
    if (browserDemoOnly || hasUserOnboarded()) return true;
    // A missing preference must never send an existing ledger through fresh setup.
    const data = getLocalDatabaseData();
    return [data.transactions, data.investments, data.loans, data.creditCards, data.recurringPayments,
      data.bankAccounts, data.monthlyBalances, data.plans].some(items => items.length > 0);
  });
  const [step, setStep] = useState<ReturnType<typeof setupStep>>(() => hasOnboarded && !browserDemoOnly && !isDemoModeActive() ? setupStep() : '');
  const [firstSession] = useState(!hasOnboarded || !!step);
  function move(next: ReturnType<typeof setupStep>) {
    try { preferences.setItem('bf.setup', next); }
    catch { showToast('Setup progress could not be remembered on this device.'); }
    setStep(next);
  }
  const update = useWebUpdate(hasOnboarded && !step);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => (browserDemoOnly ? true : isDemoModeActive()));
  const backups = useBackups(hasOnboarded && !isDemoMode);
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [shouldStartTour, setShouldStartTour] = useState<boolean>(() => !browserDemoOnly && hasUserOnboarded() && !hasSeenGuidedTour());
  const [showTourOnNextLaunch, setShowTourOnNextLaunch] = useState<boolean>(() => !browserDemoOnly && !hasSeenGuidedTour());
  const [isInstallGuideOpen, setIsInstallGuideOpen] = useState(false);
  const [installGuideIOS, setInstallGuideIOS] = useState<boolean>(() => isIOSInstallRequest() || isIOSDevice());

  // Opening the app from the landing page's iOS button shows the Home Screen guide.
  useEffect(() => {
    if (!browserDemoOnly) return;
    if (consumeInstallQueryParam()) {
      setInstallGuideIOS(true);
      setIsInstallGuideOpen(true);
    }
  }, []);

  const {
    plans, transactions, setTransactions,
    creditCards, setCreditCards,
    recurringPayments, setRecurringPayments,
    monthlyTarget, setMonthlyTarget,
    investments, setInvestments,
    loans, setLoans,
    monthlyBalances, setMonthlyBalances,
    paymentMethods, setPaymentMethods,
    expenseCategories, setExpenseCategories,
    incomeCategories, setIncomeCategories,
    persistWrite,
    handleDeleteTransaction,
    handleUpdateTarget,
    handleUpdateRecurring,
    handleSaveNewRecurring,
    handleUpdateInvestments,
    handleUpdateCreditCards,
    handleUpdatePaymentMethods,
    handleUpdateCategories,
    handleUpdateLoans,
    handleUpdateBalances,
    handleSaveUnifiedBalance,
  } = useFinanceData(showToast);

  const [period, setPeriod] = useState<Period | null>(null);
  const [hidden, mask] = useState(() => {
    const initial = preferences.getItem('bf.private') === 'true';
    document.documentElement.toggleAttribute('data-private', initial);
    return initial;
  });
  React.useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-private', hidden);
  }, [hidden]);
  useEffect(() => {
    function conceal() {
      if (document.hidden && preferences.getItem('bf.background') === 'true') {
        document.documentElement.toggleAttribute('data-private', true);
        mask(true);
      }
    }
    document.addEventListener('visibilitychange', conceal);
    return () => document.removeEventListener('visibilitychange', conceal);
  }, []);
  function toggleAmounts() {
    document.documentElement.toggleAttribute('data-private', !hidden);
    mask(!hidden);
    dismiss();
  }
  const [tool, openTool] = useState<'search'|'plan'|''>('');
  const [activeTab, selectTab] = useState<ViewTab>('dashboard');
  const setActiveTab = useCallback((tab:ViewTab) => {
    openTool('');
    selectTab(tab);
  }, []);
  const switchTool = (next:typeof tool) => {
    openTool(next);
    window.scrollTo(0,0);
  };
  const [investSubTab, setInvestSubTab] = useState<InvestSubTab>('investments');
  const [preferredGoal, setPreferredGoal] = useState('');
  const [preferredCard, prefer] = useState('');
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsAnchor, setSettingsAnchor] = useState<string | undefined>(undefined);
  const [archivePreview, setArchivePreview] = useState<Transaction[] | null>(null);
  const [editingBill, editBill] = useState<RecurringPayment | null>(null);
  const [isAddRecurringOpen, setIsAddRecurringOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isPhoneFrame, setIsPhoneFrame] = useState(false);
  // Warm the lazy route chunks while idle so the first visit to each page is immediate on phones.
  useEffect(() => {
    const preload = () => {
      void import('./components/DashboardView');
      void import('./components/ExpensesView');
      void import('./components/IncomeView');
      void import('./components/BalancesView');
      void import('./components/CreditCardsView');
      void import('./components/InvestmentsView');
      void import('./components/SettingsModal');
      void import('./components/ArchiveViewerModal');
      void import('./components/DiagnosticsModal');
      void import('./components/OnboardingModal');
      void import('./components/GuidedTour');
    };
    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(preload, { timeout: 2500 });
      return () => window.cancelIdleCallback(idleId);
    }
    const timer = window.setTimeout(preload, 800);
    return () => window.clearTimeout(timer);
  }, []);

  // Monthly balance prompt states
  const [balancePromptsEnabled, setBalancePromptsEnabledState] = useState<boolean>(() => isBalancePromptsEnabled());
  const [isBalancePromptOpen, setIsBalancePromptOpen] = useState(false);
  const [balancePromptMode, setBalancePromptMode] = useState<BalancePromptMode>('start_of_month');
  const [balancePromptMonthKey, setBalancePromptMonthKey] = useState<string>(() => getCurrentMonthKey());

  // Start the guided tour after a first-run choice (or when re-enabled in Settings), once blocking dialogs close.
  useEffect(() => {
    if (step || !shouldStartTour || !hasOnboarded || !showTourOnNextLaunch) return;
    if (isTourOpen || isSettingsOpen || isHelpOpen || isQuickAddOpen || isBalancePromptOpen) return;
    const timer = window.setTimeout(() => {
      setActiveTab('dashboard');
      setIsTourOpen(true);
      setShouldStartTour(false);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [step, shouldStartTour, hasOnboarded, showTourOnNextLaunch, isTourOpen, isSettingsOpen, isHelpOpen, isQuickAddOpen, isBalancePromptOpen]);

  // Storage & RAM diagnostics state
  const [isDiagnosticsActive, setIsDiagnosticsActive] = useState<boolean>(() => isDiagnosticsEnabled());
  const [isDiagnosticsExpanded, setIsDiagnosticsExpanded] = useState(false);
  const [isDiagnosticsModalOpen, setIsDiagnosticsModalOpen] = useState(false);

  const handleToggleDiagnostics = (enabled: boolean) => {
    setIsDiagnosticsActive(enabled);
    setDiagnosticsEnabled(enabled);
    if (!enabled) setIsDiagnosticsExpanded(false);
    showToast(enabled ? 'Diagnostics monitor enabled' : 'Diagnostics monitor hidden');
  };

  const handleTapCoffee = useCallback(() => {
    if (isDiagnosticsExpanded) {
      setIsDiagnosticsExpanded(false);
      return;
    }

    if (!isDiagnosticsActive) {
      handleToggleDiagnostics(true);
      // Let the monitor mount in its collapsed state before starting the dropdown animation.
      window.requestAnimationFrame(() => setIsDiagnosticsExpanded(true));
      return;
    }

    setIsDiagnosticsExpanded(true);
  }, [isDiagnosticsActive, isDiagnosticsExpanded]);


  // Automatic Start / End of Month Balance Check-in trigger
  useEffect(() => {
    if (firstSession || browserDemoOnly || !balancePromptsEnabled || !hasOnboarded) return;

    const today = new Date();
    const year = today.getFullYear();
    const monthNum = today.getMonth() + 1;
    const currentMonthKey = `${year}-${monthNum.toString().padStart(2, '0')}`;
    const currentDay = today.getDate();
    const lastDayOfMonth = new Date(year, monthNum, 0).getDate();
    const daysLeft = lastDayOfMonth - currentDay;

    const dismissed = getDismissedBalancePrompts();
    const currentBal = getUnifiedMonthlyBalance(monthlyBalances, currentMonthKey);

    // 1. Check Start of Month: Days 1 to 5
    if (currentDay <= 5) {
      const promptId = `prompt_start_${currentMonthKey}`;
      if (!dismissed.includes(promptId) && !currentBal.hasStart) {
        setBalancePromptMonthKey(currentMonthKey);
        setBalancePromptMode('start_of_month');
        setIsBalancePromptOpen(true);
        return;
      }
    }

    // 2. Check End of Month: Last 4 days (daysLeft <= 4)
    if (daysLeft <= 4) {
      const promptId = `prompt_end_${currentMonthKey}`;
      if (!dismissed.includes(promptId) && !currentBal.hasEnd) {
        setBalancePromptMonthKey(currentMonthKey);
        setBalancePromptMode('end_of_month');
        setIsBalancePromptOpen(true);
        return;
      }
    }
  }, [hasOnboarded, balancePromptsEnabled, monthlyBalances]);

  /** Open the investments workspace on a specific sub-tab (e.g. loans). */
  const openInvestments = useCallback((sub: InvestSubTab) => {
    setInvestSubTab(sub);
    setActiveTab('investments');
  }, []);

  // Compute available months from transactions & balances
  const availableMonths = useMemo(() => {
    const monthSet = new Set<string>();
    transactions.forEach((t) => {
      if (t.date && t.date.length >= 7) {
        monthSet.add(t.date.substring(0, 7));
      }
    });
    monthlyBalances.forEach((b) => {
      if (b.month) monthSet.add(b.month);
    });
    return Array.from(monthSet).sort((a, b) => b.localeCompare(a));
  }, [transactions, monthlyBalances]);

  // Default selected month to the latest available month
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const months = Array.from(
      new Set(
        loadTransactions()
          .map((t) => t.date?.substring(0, 7))
          .filter(Boolean)
      )
    ).sort((a, b) => (b as string).localeCompare(a as string));
    return months[0] || getCurrentMonthKey();
  });

  // Unique recent descriptions for autocompletion
  const recentDescriptions = useMemo(() => {
    const byType = { Expense: new Set<string>(), Income: new Set<string>() };
    for (const { type, description } of transactions) {
      if (description && byType[type]?.size < 5) byType[type].add(description);
      if (byType.Expense.size === 5 && byType.Income.size === 5) break;
    }
    return { Expense: [...byType.Expense], Income: [...byType.Income] };
  }, [transactions]);

  // Stable callbacks so memoized screens do not re-render when theme or dialog state changes.
  const handleEditTransaction = useCallback((t: Transaction) => {
    setEditingTransaction(t);
    setIsQuickAddOpen(true);
  }, []);

  const handleOpenQuickAdd = useCallback(() => {
    setEditingTransaction(null);
    setIsQuickAddOpen(true);
  }, []);

  const handleOpenAddRecurring = useCallback((bill?: RecurringPayment) => {
    editBill(bill ?? null);
    setIsAddRecurringOpen(true);
  }, []);
  const handleOpenSettings = useCallback(() => setIsSettingsOpen(true), []);
  const handleOpenHelp = useCallback(() => setIsHelpOpen(true), []);
  const handleOpenPhonePreview = useCallback(() => setIsPhoneFrame(true), []);
  const goDashboard = useCallback(() => setActiveTab('dashboard'), []);
  const goExpenses = useCallback(() => setActiveTab('expenses'), []);
  const goIncome = useCallback(() => setActiveTab('income'), []);
  const goCards = useCallback(() => setActiveTab('cards'), []);
  const goBalances = useCallback(() => setActiveTab('balances'), []);
  const goLoans = useCallback(() => openInvestments('loans'), [openInvestments]);

  const handleCreateCategory = useCallback((type: 'Expense' | 'Income', name: string) => {
    const list = type === 'Expense' ? expenseCategories : incomeCategories;
    if (list.some((category) => category.toLowerCase() === name.toLowerCase())) return Promise.resolve(false);
    return handleUpdateCategories(type, [...list, name]);
  }, [expenseCategories, incomeCategories, handleUpdateCategories]);

  const handleCreatePaymentMethod = useCallback(async (name: string) => {
    if (paymentMethods.some((method) => method.name.toLowerCase() === name.toLowerCase())) return false;
    return handleUpdatePaymentMethods([
      ...paymentMethods,
      { id: `pm_${Date.now()}`, name, type: 'other', icon: 'HelpCircle', isCustom: true },
    ]);
  }, [paymentMethods, handleUpdatePaymentMethods]);

  // Handlers
  const handleSaveTransaction = async (transactionData: Omit<Transaction, 'id'>, copy = false) => {
    if (transactions !== loadTransactions()) {
      showToast('Records changed. Reopen the form before saving.');
      return false;
    }
    if (editingTransaction && !copy) {
      if (!transactions.includes(editingTransaction)) {
        showToast('This entry changed. Reopen it before editing.');
        return false;
      }
      const updated = transactions.map((t) =>
        t.id === editingTransaction.id ? { ...transactionData, id: editingTransaction.id } : t
      );
      if (!(await persistWrite(saveTransactions(updated)))) return false;
      setTransactions(updated);
      setEditingTransaction(null);
      const saved = updated.find(t => t.id === editingTransaction.id)!;
      showToast('Transaction updated', { label: 'Undo', onAction: async () => {
        const current = loadTransactions();
        if (!current.includes(saved)) return showToast('The entry changed again. Undo stopped.');
        const restored = current.map(row => row === saved ? editingTransaction : row);
        if (await persistWrite(saveTransactions(restored))) showToast('Original entry restored');
      }});
    } else {
      const newTransaction: Transaction = {
        ...transactionData,
        id: `tx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      };
      const updated = [newTransaction, ...transactions];
      if (!(await persistWrite(saveTransactions(updated)))) return false;
      setTransactions(updated);
      showToast('Transaction recorded locally', { label: 'Undo', onAction: async () => {
        const current = loadTransactions();
        if (!current.includes(newTransaction)) {
          const latest = current.find(t => t.id === newTransaction.id);
          return showToast('Entry changed. Undo stopped.', latest ? { label: 'Review', onAction: () => handleEditTransaction(latest) } : undefined);
        }
        if (await persistWrite(saveTransactions(current.filter(t => t !== newTransaction)))) showToast('Entry removed');
      }});
    }
    return true;
  };

  const handlePostRecurring = useCallback(async (rec: RecurringPayment) => {
    const monthKey = selectedMonth === 'All' ? getCurrentMonthKey() : selectedMonth;
    const updated = postRecurringPaymentToExpenses(rec, monthKey, transactions);
    if (updated === transactions || !(await persistWrite(saveTransactions(updated)))) return;
    setTransactions(updated);
    showToast(`Posted ${rec.name} (₹${updated[0].amount}) to expenses`);
  }, [selectedMonth, transactions, persistWrite, showToast]);

  const handlePostAllDueRecurring = useCallback(async () => {
    const monthKey = selectedMonth === 'All' ? getCurrentMonthKey() : selectedMonth;
    const statuses = getRecurringPaymentStatuses(recurringPayments, transactions, monthKey);
    const unposted = statuses.filter((s) => s.isActive && !s.isPaid);

    if (unposted.length === 0) {
      showToast('All recurring bills are already posted for this month!');
      return;
    }

    let currentTx = [...transactions];
    unposted.forEach(({ recurring: rec }) => {
      currentTx = postRecurringPaymentToExpenses(rec, monthKey, currentTx);
    });

    if (!(await persistWrite(saveTransactions(currentTx)))) return;
    setTransactions(currentTx);
    showToast(`Posted ${unposted.length} recurring bills to expenses!`);
  }, [selectedMonth, recurringPayments, transactions, persistWrite, showToast]);

  const handleOpenUpdateBalance = useCallback((monthKey: string) => {
    setBalancePromptMonthKey(monthKey);
    setBalancePromptMode('manual_edit');
    setIsBalancePromptOpen(true);
  }, []);

  const handleToggleBalancePrompts = useCallback((enabled: boolean) => {
    setBalancePromptsEnabled(enabled);
    setBalancePromptsEnabledState(enabled);
    showToast(enabled ? 'Monthly balance prompts turned on' : 'Monthly balance prompts turned off');
  }, [showToast]);

  const handleImportJSON = async (file: File) => {
    try {
      const text = await file.text();
      const data: unknown = JSON.parse(text);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Backup must be an object');
      const backup = data as Record<string, unknown>;
      if (backup.version !== 2) throw new Error('Unsupported backup version');
      const updates = validateData(backup);
      if (updates.transactions) {
        const keys = new Set(updates.transactions.map(signature));
        const repeats = updates.transactions.length - keys.size;
        if (repeats && !await decide('This backup contains ' + repeats + ' possible repeated entries. Restore them exactly as saved?', 'Continue')) return;
      }
      const date = typeof backup.exportedAt === 'string' && Number.isFinite(Date.parse(backup.exportedAt)) ? new Date(backup.exportedAt).toLocaleString() : 'unknown date';
      const existing = getLocalDatabaseData();
      const incoming = new Map(updates.transactions?.map(t => [t.id, t]));
      const changed = existing.transactions.filter(t => incoming.has(t.id) && JSON.stringify(t) !== JSON.stringify(incoming.get(t.id))).length;
      const removed = existing.transactions.filter(t => !incoming.has(t.id)).length;
      const preview = updates.transactions ? `\n${incoming.size} incoming transactions · ${changed} changed IDs · ${removed} current entries absent from backup` : '';
      if (!await decide(`Replace ${Object.keys(updates).join(', ')} with backup from ${date}?${preview}\nSave a private copy first.`, 'Replace data')) return;
      if (getLocalDatabaseData() !== existing) throw new Error('Data changed. Preview again.');
      await saveLocalDatabaseSections(updates, 'before-import');
      setDemoModeActive(false);
      setIsDemoMode(false);
      showToast('Database backup imported successfully!');
      setIsSettingsOpen(false);
    } catch (e) {
      alert(`Backup import failed: ${e instanceof Error ? e.message : 'Invalid format or storage unavailable.'}`);
    }
  };

  const handleOpenArchiveImport = async (file: File) => {
    try {
      const archived = await parseHistoricalDataFile(file);
      if (archived.length === 0) {
        showToast('This file contains no transactions to preview.');
        return;
      }
      setIsSettingsOpen(false);
      setArchivePreview(archived);
    } catch (error) {
      alert(`Could not open historical data: ${error instanceof Error ? error.message : 'Unsupported file format.'}`);
    }
  };

  const handleRestoreArchive = async (archived: Transaction[]) => {
    const merged = [...transactions, ...archived].sort((a, b) =>
      b.date.localeCompare(a.date) || (b.timestamp || '').localeCompare(a.timestamp || '')
    );
    await saveTransactions(merged);
    setTransactions(merged);
    setArchivePreview(null);
    showToast(`Restored ${archived.length} historical transactions to this device.`);
  };

  // Onboarding & Demo Dataset Handlers
  const handleSelectDemo = async () => {
    let data;
    try { data = await loadDemoDataset(); } catch (error) {
      console.error(error);
      showToast('Could not load demo data into local storage.');
      return;
    }
    setTransactions(data.transactions);
    setCreditCards(data.creditCards);
    setRecurringPayments(data.recurringPayments);
    setMonthlyTarget(data.monthlyTarget);
    setInvestments(data.investments);
    setLoans(data.loans);
    setMonthlyBalances(data.monthlyBalances);
    setExpenseCategories(loadExpenseCategories());
    setIncomeCategories(loadIncomeCategories());
    setIsDemoMode(true);
    setHasOnboarded(true);
    markGuidedTourSeen();
    setShowTourOnNextLaunch(false);
    showToast('Sample records loaded.');
  };

  const handleSelectFresh = async () => {
    // The database is already initialized with defaults. Never erase it on welcome.
    setUserOnboarded(true);
    markGuidedTourSeen();
    setShowTourOnNextLaunch(false);
    setHasOnboarded(true);
    move('budget');
  };

  const handleClearDemoAndStartFresh = async () => {
    const prompt = 'Clear demo data and start fresh? This removes sample records and local recovery copies.';
    if (confirm(prompt)) {
      try { await clearAllData(); } catch (error) {
        console.error(error);
        showToast('Could not clear the local database.');
        return;
      }
      setTransactions([]);
      setCreditCards([]);
      setRecurringPayments([]);
      setInvestments([]);
      setLoans([]);
      setMonthlyBalances([]);
      setMonthlyTarget(loadMonthlyTarget());
      setPaymentMethods(loadPaymentMethods());
      setExpenseCategories(loadExpenseCategories());
      setIncomeCategories(loadIncomeCategories());
      setSelectedMonth(getCurrentMonthKey());
      setIsDemoMode(false);
      showToast('Demo data cleared! Your private database is ready.');
      setIsSettingsOpen(false);
    }
  };

  const handleLoadDemoData = async () => {
    let data;
    try { data = await loadDemoDataset(); } catch (error) {
      console.error(error);
      showToast('Could not load demo data into local storage.');
      return;
    }
    setTransactions(data.transactions);
    setCreditCards(data.creditCards);
    setRecurringPayments(data.recurringPayments);
    setMonthlyTarget(data.monthlyTarget);
    setInvestments(data.investments);
    setLoans(data.loans);
    setMonthlyBalances(data.monthlyBalances);
    setExpenseCategories(loadExpenseCategories());
    setIncomeCategories(loadIncomeCategories());
    setIsDemoMode(true);
    showToast('Sample demo data loaded successfully!');
    setIsSettingsOpen(false);
  };

  // Permanently delete all personal data
  const handleDeleteAllPersonalData = async () => {
    try { await clearAllData(); } catch (error) {
      console.error(error);
      showToast('Could not clear the local database.');
      return;
    }
    setTransactions([]);
    setCreditCards([]);
    setRecurringPayments([]);
    setMonthlyBalances([]);
    setInvestments([]);
    setLoans([]);
    setMonthlyTarget(loadMonthlyTarget());
    setPaymentMethods(loadPaymentMethods());
    setExpenseCategories(loadExpenseCategories());
    setIncomeCategories(loadIncomeCategories());
    setSelectedMonth(getCurrentMonthKey());
    setIsDemoMode(false);
    showToast('All data has been permanently cleared from this device');
    setIsSettingsOpen(false);
  };

  const handleStartTour = () => {
    setActiveTab('dashboard');
    setIsPhoneFrame(false);
    setIsSettingsOpen(false);
    setIsHelpOpen(false);
    setIsQuickAddOpen(false);
    setEditingTransaction(null);
    setIsTourOpen(true);
  };

  const handleToggleTourOnNextLaunch = (enabled: boolean) => {
    setShowTourOnNextLaunch(enabled);
    if (enabled) {
      resetGuidedTour();
      setShouldStartTour(true);
      showToast('The guided tour will start when you close Settings');
    } else {
      markGuidedTourSeen();
      setShouldStartTour(false);
      showToast('Guided tour disabled for future launches');
    }
  };

  const handleCloseTour = (action?: 'add-transaction' | 'customize') => {
    setIsTourOpen(false);
    setShouldStartTour(false);
    setShowTourOnNextLaunch(false);
    markGuidedTourSeen();
    if (action === 'add-transaction') {
      setEditingTransaction(null);
      setIsQuickAddOpen(true);
    } else if (action === 'customize') {
      setSettingsAnchor('settings-customize');
      setIsSettingsOpen(true);
    }
  };

  if (isPhoneFrame) {
    const previewSrc = typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : './';
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--brufin-canvas)] p-4 dark:bg-[var(--brufin-canvas)]">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="fixed left-4 top-4 z-40 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--brufin-line)] bg-white/95 px-3.5 text-xs font-bold text-slate-700 shadow-sm transition-colors hover:border-[var(--brufin-accent-border)] hover:text-[var(--brufin-accent-ink)] dark:border-[var(--brufin-line)] dark:bg-[var(--brufin-surface)] dark:text-[var(--brufin-on-dark)] cursor-pointer"
        >
          <span>Exit phone preview</span>
        </button>
        <div className="h-[860px] max-h-[calc(100vh-2rem)] w-[406px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[44px] border-8 border-[var(--brufin-line)] bg-[var(--brufin-canvas)] shadow-2xl">
          <iframe
            key="phone-preview"
            src={previewSrc}
            title="BruFin phone preview"
            className="h-full w-full border-0 bg-[var(--brufin-canvas)]"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--brufin-canvas)] dark:bg-[var(--brufin-canvas)] text-slate-800 dark:text-[var(--brufin-on-dark)] flex flex-col justify-between selection:bg-[var(--brufin-accent-soft)] selection:text-slate-900 dark:selection:bg-[var(--brufin-accent-bg)]/30 dark:selection:text-[var(--brufin-accent-ink)] font-sans antialiased transition-colors duration-200">
      {update.preflight !== null && <UpdateCheck update={update} />}
      {/* Toast Notification */}
      {toast && createPortal(
        <div
          role="status" className="fixed left-1/2 -translate-x-1/2 z-[150] px-4 py-2 rounded-2xl bg-[var(--brufin-accent-bg)] text-white text-xs font-semibold shadow-xl border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] backdrop-blur-md animate-fadeIn flex items-center gap-2"
          style={{
            top: 'calc(var(--app-safe-top, 0px) + 4.5rem)',
          }}
        >
          <span>{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              onClick={() => {
                const onAction = toast.onAction;
                dismiss();
                onAction?.();
              }}
              className="px-2 py-0.5 rounded-lg bg-white/20 hover:bg-white/30 text-white font-bold text-xs shrink-0 cursor-pointer"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>, document.body
      )}

      {/* Desktop navigation + phone-frame preview entry */}
      {!isPhoneFrame && <DesktopNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenQuickAdd={handleOpenQuickAdd}
        onOpenSettings={handleOpenSettings}
        onOpenPhonePreview={handleOpenPhonePreview}
      />}

      {isPhoneFrame && (
        <button
          type="button"
          onClick={() => setIsPhoneFrame(false)}
          className="fixed left-4 top-4 z-40 hidden min-h-11 items-center gap-2 rounded-xl border border-[var(--brufin-line)] bg-white/90 px-3.5 text-xs font-bold text-slate-700 shadow-sm transition-colors hover:border-[var(--brufin-accent-border)] hover:text-[var(--brufin-accent-ink)] dark:border-[var(--brufin-line)] dark:bg-[var(--brufin-surface)] dark:text-[var(--brufin-on-dark)] lg:inline-flex cursor-pointer"
        >
          <span>Exit phone preview</span>
        </button>
      )}

      {/* Main Container */}
      <div
        className={`w-full mx-auto flex-1 flex flex-col ${
          isPhoneFrame
            ? 'max-w-md my-6 rounded-[40px] border-8 border-[var(--brufin-line)] dark:border-[var(--brufin-line)] shadow-2xl overflow-hidden bg-[var(--brufin-canvas)] dark:bg-[var(--brufin-canvas)] relative min-h-[820px]'
          : 'max-w-7xl lg:ml-64 lg:w-[calc(100%-16rem)] lg:max-w-none'
        }`}
      >
        {/* Top App Bar with Light/Dark Mode Switcher */}
        <Navbar tool={tool} open={switchTool} hide={hidden} toggle={toggleAmounts}
          selectedMonth={selectedMonth}
          availableMonths={availableMonths}
          onSelectMonth={month=>{setPeriod(null);setSelectedMonth(month)}}
          onOpenSettings={handleOpenSettings}
          onOpenHelp={handleOpenHelp}
          onTapCoffee={handleTapCoffee}
          diagnosticsExpanded={isDiagnosticsExpanded}
          pageTitle={tool==='search'?'Search':tool==='plan'?'Plan':VIEW_TITLES[activeTab]}
        >
          {/* Compact diagnostics dropdown anchored to the BruFin logo */}
          {isDiagnosticsActive && (
            <DiagnosticsBar
              onOpenDetails={() => {
                setIsDiagnosticsExpanded(false);
                setIsDiagnosticsModalOpen(true);
              }}
            />
          )}
        </Navbar>

        {!step && hasOnboarded && !isQuickAddOpen && !isSettingsOpen && !isTourOpen && <UpdateBanner update={update} />}

        {!step && hasOnboarded && !toast && !isQuickAddOpen && !isSettingsOpen && !isTourOpen && <BackupReminder backups={backups} />}

        {/* Demo Mode Notice Banner */}
        {isDemoMode && (
          <div className="bg-[var(--brufin-surface-alt)] px-4 flex items-center justify-between gap-2.5 text-xs animate-fadeIn">
            <div className="flex min-w-0 items-center gap-2">

              <p className="text-slate-600 dark:text-slate-300">
                <strong className="text-[var(--brufin-accent-ink)]">Demo</strong>
                {browserDemoOnly ? ' · Resets on refresh' : ' · Sample records'}
              </p>
            </div>
            {browserDemoOnly ? (
              <button
                onClick={() => setIsInstallGuideOpen(true)}
                className="inline-flex min-h-10 shrink-0 items-center gap-1 text-xs font-bold text-[var(--brufin-accent-ink)] hover:underline cursor-pointer"
              >
                <Smartphone className="h-3 w-3" />
                <span className="sm:hidden">Install</span>
                <span className="hidden sm:inline">{installGuideIOS ? 'Add to Home Screen' : 'Install app'}</span>
              </button>
            ) : (
              <button
                onClick={handleClearDemoAndStartFresh}
                className="inline-flex min-h-10 shrink-0 items-center gap-1 text-xs font-bold text-[var(--brufin-accent-ink)] hover:underline cursor-pointer"
              >
                <span className="sm:hidden">Start fresh</span>
                <span className="hidden sm:inline">Clear &amp; Start Fresh</span>
              </button>
            )}
          </div>
        )}

        {/* View Content */}
        <main
          className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-4 sm:px-6 lg:px-8 lg:pb-10 lg:pt-7"
        >
          <Privacy.Provider value={hidden}>
          <Range.Provider value={period}>
          <WorkspaceTools setPeriod={setPeriod} month={selectedMonth} rows={transactions} edit={handleEditTransaction} contribute={id => { setPreferredGoal(id); handleOpenQuickAdd(); }}
            tool={tool} open={switchTool}/>
          <div hidden={!!tool}>
          <React.Suspense fallback={<div className="py-10 text-center text-sm text-slate-500">Loading view…</div>}>
          <div key={activeTab} className="animate-viewIn">
          {activeTab === 'dashboard' && (
            <DashboardView add={handleOpenQuickAdd} recurring={recurringPayments} plans={plans}
              viewMonth={month => { setPeriod(null); setSelectedMonth(month); goExpenses(); }} onEditTransaction={handleEditTransaction}
              transactions={transactions}
              monthlyTarget={monthlyTarget}
              creditCards={creditCards}
              monthlyBalances={monthlyBalances}
              selectedMonth={selectedMonth}
              onNavigateToTransactions={goExpenses}
              onNavigateToIncome={goIncome}
              onNavigateToCards={goCards}
              onNavigateToLoans={goLoans}
              onNavigateToBalances={goBalances}
              onOpenUpdateBalance={handleOpenUpdateBalance}
            />
          )}

          {activeTab === 'expenses' && (
            <ExpensesView add={handleOpenQuickAdd} reset={() => { setPeriod(null); setSelectedMonth('All'); }}
              transactions={transactions}
              recurringPayments={recurringPayments}
              selectedMonth={selectedMonth}
              onEditTransaction={handleEditTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onOpenAddRecurring={handleOpenAddRecurring}
              onPostRecurring={handlePostRecurring}
              onPostAllDueRecurring={handlePostAllDueRecurring}
              creditCards={creditCards}
              paymentMethods={paymentMethods}
              expenseCategories={expenseCategories}
            />
          )}

          {activeTab === 'balances' && (
            <BalancesView
              monthlyBalances={monthlyBalances}
              selectedMonth={selectedMonth}
              onUpdateBalances={handleUpdateBalances}
            />
          )}

          {activeTab === 'income' && (
            <IncomeView
              transactions={transactions}
              selectedMonth={selectedMonth}
              onEditTransaction={handleEditTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onOpenQuickAdd={handleOpenQuickAdd}
              onBackToMonitor={goDashboard}
              creditCards={creditCards}
              paymentMethods={paymentMethods}
              incomeCategories={incomeCategories}
            />
          )}

          {activeTab === 'cards' && (
            <CreditCardsView addExpense={name => { prefer(name); handleOpenQuickAdd(); }} plans={plans}
              creditCards={creditCards}
              transactions={transactions}
              selectedMonth={selectedMonth}
              onEditTransaction={handleEditTransaction}
              onUpdateCreditCards={handleUpdateCreditCards}
            />
          )}

          {activeTab === 'investments' && (
            <InvestmentsView
              key={investSubTab}
              investments={investments}
              onUpdateInvestments={handleUpdateInvestments}
              loans={loans}
              onUpdateLoans={handleUpdateLoans}
              initialSubTab={investSubTab}
            />
          )}
          </div>
          </React.Suspense>
          </div>
          </Range.Provider>
          </Privacy.Provider>
        </main>

        {/* Bottom Navigation */}
        <BottomNav
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onOpenQuickAdd={handleOpenQuickAdd}
          onOpenLoans={goLoans}
        />
      </div>

      {/* Modals */}
      <QuickAddModal preferredGoal={preferredGoal} preferredCard={preferredCard} rows={transactions} plans={plans} onUpdateCreditCards={handleUpdateCreditCards}
        isOpen={isQuickAddOpen}
        onClose={() => {
          prefer('');
          setPreferredGoal('');
          setIsQuickAddOpen(false);
          setEditingTransaction(null);
        }}
        onSave={handleSaveTransaction}
        recentDescriptions={recentDescriptions}
        initialData={editingTransaction}
        creditCards={creditCards}
        paymentMethods={paymentMethods}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        onCreateCategory={handleCreateCategory}
        onCreatePaymentMethod={handleCreatePaymentMethod}
      />

      <AddRecurringModal
        defaultMonth={selectedMonth === 'All' ? getCurrentMonthKey() : selectedMonth}
        initialData={editingBill}
        isOpen={isAddRecurringOpen}
        onClose={() => setIsAddRecurringOpen(false)}
        onSave={async bill => {
          if (editingBill && !getLocalDatabaseData().recurringPayments.includes(editingBill)) return false;
          return handleSaveNewRecurring(bill);
        }}
        creditCards={creditCards}
        paymentMethods={paymentMethods}
        expenseCategories={expenseCategories}
      />

      {isSettingsOpen && <React.Suspense fallback={null}><SettingsModal
        plans={plans} creditCards={creditCards} onUpdateCreditCards={handleUpdateCreditCards}
        update={update}
        backups={backups}
        isOpen={isSettingsOpen}
        onClose={() => { setIsSettingsOpen(false); setSettingsAnchor(undefined); }}
        initialAnchor={settingsAnchor}
        monthlyTarget={monthlyTarget}
        onUpdateTarget={handleUpdateTarget}
        recurringPayments={recurringPayments}
        onUpdateRecurring={handleUpdateRecurring}
        editingBill={isAddRecurringOpen}
        openBill={handleOpenAddRecurring}
        paymentMethods={paymentMethods}
        onUpdatePaymentMethods={handleUpdatePaymentMethods}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
        onUpdateCategories={handleUpdateCategories}
        onImportJSON={handleImportJSON}
        onOpenArchiveImport={handleOpenArchiveImport}
        onResetData={handleDeleteAllPersonalData}
        isDemoMode={isDemoMode}
        onLoadDemoData={handleLoadDemoData}
        onClearDemoData={handleClearDemoAndStartFresh}
        balancePromptsEnabled={balancePromptsEnabled}
        onToggleBalancePrompts={handleToggleBalancePrompts}
        diagnosticsEnabled={isDiagnosticsActive}
        onToggleDiagnostics={handleToggleDiagnostics}
        onOpenDiagnostics={() => setIsDiagnosticsModalOpen(true)}
        appScale={appScale}
        onUpdateAppScale={updateAppScale}
        colorPalette={colorPalette}
        onColorPaletteChange={setColorPalette}
        theme={theme}
        onThemeChange={setTheme}
        onStartTour={handleStartTour}
        showTourOnNextLaunch={showTourOnNextLaunch}
        onToggleShowTourOnNextLaunch={handleToggleTourOnNextLaunch}
      /></React.Suspense>}

      {archivePreview && (
        <React.Suspense fallback={null}>
          <ArchiveViewerModal
            transactions={archivePreview}
            existingTransactions={transactions}
            onClose={() => setArchivePreview(null)}
            onRestore={handleRestoreArchive}
          />
        </React.Suspense>
      )}

      {/* System Diagnostics & 1-Year Retention Center Modal */}
      {isDiagnosticsModalOpen && <React.Suspense fallback={null}><DiagnosticsModal
        isOpen={isDiagnosticsModalOpen}
        onClose={() => setIsDiagnosticsModalOpen(false)}
        onToggleDiagnostics={handleToggleDiagnostics}
        isDiagnosticsActive={isDiagnosticsActive}
      /></React.Suspense>}

      {/* Monthly Balance Prompt / Manual Edit Modal */}
      <MonthlyBalancePromptModal
        isOpen={isBalancePromptOpen}
        onClose={() => setIsBalancePromptOpen(false)}
        monthKey={balancePromptMonthKey}
        mode={balancePromptMode}
        monthlyBalances={monthlyBalances}
        onSaveBalance={handleSaveUnifiedBalance}
        onDisablePrompts={() => handleToggleBalancePrompts(false)}
      />

      {isHelpOpen && <PageHelpModal
        tab={activeTab}
        isOpen={isHelpOpen}
        onClose={() => setIsHelpOpen(false)}
      />}

      {!firstSession && update.showNotes && hasOnboarded && !shouldStartTour && !isTourOpen && !isBalancePromptOpen &&
        !isQuickAddOpen && !isAddRecurringOpen && !isSettingsOpen && !isHelpOpen && !archivePreview &&
        !isDiagnosticsModalOpen && !isInstallGuideOpen && <WhatsNew onClose={update.closeNotes} />}

      {/* First-time Welcome & Onboarding Modal */}
      {!hasOnboarded && !browserDemoOnly && <React.Suspense fallback={null}><OnboardingModal
        isOpen={!hasOnboarded}
        onSelectDemo={handleSelectDemo}
        onSelectFresh={handleSelectFresh}
      /></React.Suspense>}

      {step && !isSettingsOpen && <Setup step={step} move={move} budget={monthlyTarget}
        saveBudget={handleUpdateTarget} methods={paymentMethods} creditCards={creditCards}
        plans={plans} onUpdateCreditCards={handleUpdateCreditCards} expense={handleOpenQuickAdd}
        manage={() => { setSettingsAnchor('setup-payment'); setIsSettingsOpen(true); }} tour={handleStartTour} />}
      {isTourOpen && <React.Suspense fallback={null}><GuidedTour
        isOpen={isTourOpen}
        isDemoMode={isDemoMode}
        onClose={handleCloseTour}
      /></React.Suspense>}

      <InstallGuide
        isOpen={isInstallGuideOpen}
        iosMode={installGuideIOS}
        onClose={() => setIsInstallGuideOpen(false)}
      />
    </div>
  );
};

export default App;
