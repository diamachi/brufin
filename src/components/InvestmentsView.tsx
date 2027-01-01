import { Privacy } from './Privacy';
/**
 * Groups portfolio holdings, growth estimates and loan planning.
 */
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  TrendingUp,
  PieChart,
  Plus,
  Landmark,
  ShieldCheck,
  Building,
  Edit2,
  Trash2,
  X,
  Banknote,
} from 'lucide-react';
import { InvestmentItem, InvestmentType, LoanItem } from '../types';
import { formatINR, getTodayDateString } from '../utils/dateUtils';
import { LoansView } from './LoansView';
import { Change, PortfolioOverview } from './PortfolioOverview';
import { holdingValue } from '../utils/portfolio';

export type InvestSubTab = 'investments' | 'loans';

const groups = [
  ['mutual_fund', 'Mutual funds', 'Add Fund', PieChart],
  ['fd', 'Fixed deposits', 'Add FD', Landmark],
  ['pf', 'Provident funds', 'Add PF', ShieldCheck],
  ['stock', 'Stocks', 'Add Stock', Building],
] as const;

const investmentFields = {
  stock: { title: 'stock', name: 'Company or ticker', example: 'e.g. Infosys or INFY', provider: 'Broker', platform: 'e.g. Zerodha' },
  mutual_fund: { title: 'mutual fund', name: 'Scheme name', example: 'e.g. UTI Nifty 50 Index Fund', provider: 'Platform or fund house', platform: 'e.g. Groww' },
  fd: { title: 'fixed deposit', name: 'Deposit name', example: 'e.g. 1-year fixed deposit', provider: 'Bank or issuer', platform: 'e.g. HDFC Bank' },
  pf: { title: 'provident fund', name: 'Account name', example: 'e.g. Employee PF', provider: 'Institution', platform: 'e.g. EPFO' },
} satisfies Record<InvestmentType, Record<string, string>>;

interface Props {
  investments: InvestmentItem[];
  onUpdateInvestments: (items: InvestmentItem[]) => Promise<boolean>;
  loans?: LoanItem[];
  onUpdateLoans?: (loans: LoanItem[]) => Promise<boolean>;
  initialSubTab?: InvestSubTab;
}

const InvestmentsViewComponent: React.FC<Props> = ({
  investments,
  onUpdateInvestments,
  loans = [],
  onUpdateLoans = async () => false,
  initialSubTab = 'investments',
}) => {
  React.useContext(Privacy);
  const [activeSubTab, setActiveSubTab] = useState<InvestSubTab>(initialSubTab);

  // Modal state for adding/editing investments
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InvestmentItem | null>(null);
  const [formType, setFormType] = useState<InvestmentType>('mutual_fund');
  const fields = investmentFields[formType];
  const [formName, setFormName] = useState('');
  const [formInstitution, setFormInstitution] = useState('');
  const [formInvested, setFormInvested] = useState('');
  const [formCurrent, setFormCurrent] = useState('');
  const [formRate, setFormRate] = useState('');
  const [formMaturity, setFormMaturity] = useState('');

  // Handlers for manual investment updates
  const handleOpenAddModal = (type: InvestmentType) => {
    setEditingItem(null);
    setFormType(type);
    setFormName('');
    setFormInstitution('');
    setFormInvested('');
    setFormCurrent('');
    setFormRate(type === 'fd' ? '7.1' : type === 'pf' ? '8.25' : '');
    setFormMaturity('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (item: InvestmentItem) => {
    setEditingItem(item);
    setFormType(item.type);
    setFormName(item.name);
    setFormInstitution(item.institution || '');
    setFormInvested(item.investedAmount.toString());
    setFormCurrent(holdingValue(item).toString());
    setFormRate(item.interestRate?.toString() ?? '');
    setFormMaturity(item.maturityDate || '');
    setIsModalOpen(true);
  };

  const handleSaveInvestment = async (e: React.FormEvent) => {
    e.preventDefault();
    const invNum = parseFloat(formInvested) || 0;
    const currentValue = formCurrent === '' ? invNum : Number(formCurrent);
    const rateNum = formRate === '' ? undefined : Number(formRate);

    if (!formName.trim()) return;

    if (editingItem) {
      const updated = investments.map((i) =>
        i.id === editingItem.id
          ? {
              ...i,
              name: formName.trim(),
              institution: formInstitution.trim(),
              investedAmount: invNum,
              currentValue,
              interestRate: rateNum,
              maturityDate: formMaturity || undefined,
              lastUpdated: getTodayDateString(),
            }
          : i
      );
      if (!(await onUpdateInvestments(updated))) return;
    } else {
      const newItem: InvestmentItem = {
        id: `inv_${Date.now()}`,
        type: formType,
        name: formName.trim(),
        institution: formInstitution.trim(),
        investedAmount: invNum,
        currentValue,
        interestRate: rateNum,
        maturityDate: formMaturity || undefined,
        lastUpdated: getTodayDateString(),
      };
      if (!(await onUpdateInvestments([...investments, newItem]))) return;
    }

    setIsModalOpen(false);
  };

  const handleDeleteInvestment = (id: string) => {
    if (confirm('Delete this investment item?')) {
      onUpdateInvestments(investments.filter((i) => i.id !== id));
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      <div role="group" aria-label="Investment views" className="flex gap-1 rounded-2xl border border-[var(--brufin-line)] bg-[var(--brufin-surface)] p-1 shadow-sm">
        {([
          ['investments', 'Investments', TrendingUp],
          ['loans', 'Loans / EMI', Banknote],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            aria-pressed={activeSubTab === id}
            onClick={() => setActiveSubTab(id)}
            className="investment-tab flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-1 py-2.5 text-[0.8125rem] font-bold sm:flex-row sm:gap-2 sm:text-sm"
          >
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="max-w-full break-words leading-tight">{label}</span>
          </button>
        ))}
      </div>

      <div hidden={activeSubTab !== 'investments'} className="space-y-4">
        {investments.length ? <PortfolioOverview investments={investments} /> :
          <section className="bf-panel text-center space-y-3">
            <p>Track your first holding and its current value.</p>
            <button className="bf-btn bf-main" onClick={() => handleOpenAddModal('mutual_fund')}>Add investment</button>
          </section>}
        {groups.map(([type, title, action, Icon]) => {
          const items = investments.filter(item => item.type === type);
          return (
            <section key={type} className="rounded-3xl border border-[var(--brufin-line)] bg-[var(--brufin-surface)] px-4 py-2 shadow-sm sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-x-2 py-1">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-[var(--brufin-on-dark)]">
                  <Icon size={18} className="text-[var(--brufin-accent-ink)]" />{title}
                </h3>
                <button type="button" onClick={() => handleOpenAddModal(type)}
                  className="flex min-h-10 items-center gap-1 text-xs font-bold text-[var(--brufin-accent-ink)]">
                  <Plus size={15} />{action}
                </button>
              </div>
              {items.map(item => {
                const value = holdingValue(item);
                const details = [item.institution, item.interestRate != null && `${item.interestRate}% p.a.`,
                  item.maturityDate && `Due ${item.maturityDate}`].filter(Boolean).join(' · ');
                return (
                  <div key={item.id} className="grid grid-cols-[1fr_auto] items-center gap-2 border-t border-[var(--brufin-line)] py-3 text-xs text-slate-600 dark:text-[var(--brufin-muted-on-dark)] sm:grid-cols-[1fr_auto_auto] sm:gap-4">
                    <div className="min-w-0 break-words">
                      <p className="text-sm font-bold text-slate-900 dark:text-[var(--brufin-on-dark)]">{item.name}</p>
                      {details && <p className="mt-1">{details}</p>}
                    </div>
                    <dl className="col-span-2 grid grid-cols-3 gap-2 break-words tabular-nums sm:col-span-1 sm:w-[21rem] sm:text-right">
                      <div><dt>Invested</dt><dd className="mt-1 font-semibold">{formatINR(item.investedAmount)}</dd></div>
                      <div><dt>Current</dt><dd className="mt-1 font-bold text-slate-900 dark:text-[var(--brufin-on-dark)]">{formatINR(value)}</dd></div>
                      <div><dt>Gain / loss</dt><dd className="mt-1 font-semibold"><Change amount={Math.round((value - item.investedAmount) * 100) / 100} /></dd></div>
                    </dl>
                    <button aria-label={`Edit ${item.name}`} onClick={() => handleOpenEditModal(item)}
                      className="col-start-2 row-start-1 grid h-10 w-10 place-items-center rounded-xl hover:bg-[var(--brufin-surface-alt)] sm:col-start-3">
                      <Edit2 size={16} />
                    </button>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>

      {/* Sub-Tab 2: Loans & EMI Payoff Tracker */}
      {activeSubTab === 'loans' && (
        <div className="animate-fadeIn">
          <LoansView
            loans={loans}
            onUpdateLoans={onUpdateLoans}
          />
        </div>
      )}

      {/* MODAL FOR ADDING / EDITING INVESTMENTS */}
      {isModalOpen && createPortal(
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/75 p-4 flex items-center justify-center animate-fadeIn">
          <div className="w-full max-w-md max-h-[88vh] overflow-y-auto my-auto bg-white dark:bg-[var(--brufin-surface)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-3xl shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--brufin-line)] dark:border-[var(--brufin-line)] pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[var(--brufin-on-dark)]">
                {editingItem ? 'Edit' : 'Add'} {fields.title}
              </h3>
              <button aria-label="Close investment editor" onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-[var(--brufin-on-dark)]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveInvestment} className="space-y-3">
              <div>
                <label htmlFor="formName" className="block text-xs font-bold text-slate-500 dark:text-[var(--brufin-muted-on-dark)] uppercase tracking-wider mb-1">
                  {fields.name}
                </label>
                <input id="formName"
                  type="text"
                  placeholder={fields.example}
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)]"
                  required
                />
              </div>

              <div className="grid grid-cols-2 items-end gap-2">
                <div>
                  <label htmlFor="formInvested" className="block text-xs font-bold text-slate-500 dark:text-[var(--brufin-muted-on-dark)] uppercase tracking-wider mb-1">
                    Invested (₹)
                  </label>
                  <input id="formInvested" min="0" step="0.01"
                    type="number"
                    value={formInvested}
                    onChange={(e) => setFormInvested(e.target.value)}
                    placeholder="e.g. 50000"
                    className="w-full bg-slate-50 dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)] font-bold"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="holding-value" className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[var(--brufin-muted-on-dark)]">
                    Current value (₹)
                  </label>
                  <input id="holding-value" type="number" min="0" step="0.01" value={formCurrent}
                    onChange={e => setFormCurrent(e.target.value)} placeholder="Same as cost"
                    className="w-full rounded-xl border border-[var(--brufin-line)] bg-[var(--brufin-surface-alt)] px-3 py-2 text-sm font-bold text-slate-900 dark:text-[var(--brufin-on-dark)]" />
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-[var(--brufin-muted-on-dark)]">
                {formType === 'stock' && 'Use totals for all shares. '}
                A blank value uses the invested amount. Enter 0 to record zero.
              </p>
              <div>
                <label htmlFor="formInstitution" className="block text-xs font-bold text-slate-500 dark:text-[var(--brufin-muted-on-dark)] uppercase tracking-wider mb-1">
                  {fields.provider}
                </label>
                <input id="formInstitution"
                  type="text"
                  value={formInstitution}
                  onChange={(e) => setFormInstitution(e.target.value)}
                  placeholder={fields.platform}
                  className="w-full bg-slate-50 dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)]"
                />
              </div>

              {(formType === 'fd' || formType === 'pf') && (
                <div className="grid grid-cols-2 items-end gap-2">
                  <div>
                    <label htmlFor="formRate" className="block text-xs font-bold text-slate-500 dark:text-[var(--brufin-muted-on-dark)] uppercase tracking-wider mb-1">
                      Interest Rate (% p.a.)
                    </label>
                    <input id="formRate"
                      type="number"
                      step="0.05"
                      value={formRate}
                      onChange={(e) => setFormRate(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)]"
                    />
                  </div>
                  {formType === 'fd' && (
                    <div>
                      <label htmlFor="formMaturity" className="block text-xs font-bold text-slate-500 dark:text-[var(--brufin-muted-on-dark)] uppercase tracking-wider mb-1">
                        Maturity Date
                      </label>
                      <input id="formMaturity"
                        type="date"
                        value={formMaturity}
                        onChange={(e) => setFormMaturity(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-[var(--brufin-surface-alt)] border border-[var(--brufin-line)] dark:border-[var(--brufin-line)] rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-[var(--brufin-on-dark)]"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 flex flex-wrap justify-between gap-y-2">
                {editingItem && (
                  <button
                    type="button"
                    onClick={() => {
                      handleDeleteInvestment(editingItem.id);
                      setIsModalOpen(false);
                    }}
                    className="text-rose-700 dark:text-rose-300 hover:underline text-xs flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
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
                    Save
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

export const InvestmentsView = React.memo(InvestmentsViewComponent);
