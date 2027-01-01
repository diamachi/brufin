import type { LocalDatabaseData, LocalDatabaseUpdates } from './localDatabase';
import { isDate } from './archiveImport';

const collections = [
  'transactions', 'creditCards', 'recurringPayments', 'investments', 'loans', 'plans',
  'bankAccounts', 'monthlyBalances', 'paymentMethods', 'expenseCategories', 'incomeCategories',
] as const;

const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim();
const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positive = (value: unknown) => number(value) && value > 0;
const month = (value: unknown) => text(value) && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

// Validate before replacing any local records. Older v2 backups may omit entire collections.
export function validateData(data: Record<string, unknown>, complete = false): LocalDatabaseUpdates {
  const updates: Record<string, unknown> = {};
  if (complete || data.monthlyTarget !== undefined) {
    if (!positive(data.monthlyTarget)) throw new Error('Invalid monthly target');
    updates.monthlyTarget = data.monthlyTarget;
  }
  for (const key of collections) {
    const rows = data[key];
    if ((!complete || key === 'plans') && rows === undefined) continue;
    if (!Array.isArray(rows)) throw new Error(`Invalid ${key}`);
    const ids = new Set<string>();
    const categories = key === 'expenseCategories' || key === 'incomeCategories';
    if (categories && !rows.length) throw new Error(`Empty ${key}`);
    for (const [index, row] of rows.entries()) {
      const id = categories ? row : row?.id;
      const invalid = () => new Error(`Invalid or duplicate ${key} record ${index + 1}`);
      if (!text(id) || ids.has(id.trim())) throw invalid();
      ids.add(id.trim());
      if (categories) continue;
      for (const field of ['name', 'description', 'paymentMode', 'category', 'timestamp', 'remarks', 'institution', 'lender', 'notes', 'validTill']) {
        if (row[field] != null && typeof row[field] !== 'string') throw invalid();
      }
      switch (key) {
        case 'transactions':
          if ((row.goalId != null && (!text(row.goalId) || row.type !== 'Expense')) || !isDate(row.date) || !['Expense', 'Income'].includes(row.type) || !positive(row.amount) ||
              typeof row.description !== 'string' || !text(row.category) || !text(row.paymentMode)) throw invalid();
          break;
        case 'creditCards':
          if (!text(row.shortName) || !text(row.name) || !text(row.bank) || typeof row.last4 !== 'string' ||
              (row.archived != null && typeof row.archived !== 'boolean') ||
              (row.dueDay != null && (!Number.isInteger(row.dueDay) || row.dueDay < 1 || row.dueDay > 31)) ||
              !positive(row.limit) || !Number.isInteger(row.statementDay) || row.statementDay < 1 || row.statementDay > 31 ||
              (row.previousNames != null && (!Array.isArray(row.previousNames) || !row.previousNames.every(text)))) throw invalid();
          break;
        case 'recurringPayments':
          if (!text(row.name) || !positive(row.amount) || !text(row.paymentMode) ||
              (row.startMonth && !month(row.startMonth)) ||
              (row.durationMonths != null && (!Number.isInteger(row.durationMonths) || row.durationMonths < 1)) ||
              (row.billingType === 'total_split' && (!positive(row.totalAmount) || !row.durationMonths || !month(row.startMonth)))) throw invalid();
          break;
        case 'investments':
          if (!text(row.name) || !['mutual_fund', 'pf', 'fd', 'stock'].includes(row.type) ||
              !number(row.investedAmount) || row.investedAmount < 0 ||
              (row.currentValue != null && (!number(row.currentValue) || row.currentValue < 0)) ||
              (row.interestRate != null && !number(row.interestRate)) || (row.maturityDate && !isDate(row.maturityDate))) throw invalid();
          break;
        case 'plans':
          if (row.kind === 'goal') {
            if (!text(row.name) || !positive(row.target) || !number(row.saved) || row.saved < 0) throw invalid();
          } else if (row.kind === 'worth') {
            if (!month(row.month) || row.id !== 'worth:' + row.month || !number(row.cash) ||
                !number(row.assets) || row.assets < 0 || !number(row.debt) || row.debt < 0) throw invalid();
          } else if (row.kind === 'bill') {
            if (!text(row.cardId) || !isDate(row.statement) || !isDate(row.due) || row.due < row.statement ||
                row.id !== 'bill:' + row.cardId + ':' + row.statement || !number(row.paid) || row.paid < 0) throw invalid();
          } else throw invalid();
          break;
        case 'loans':
          if (!text(row.name) || !number(row.currentPrincipal) || row.currentPrincipal < 0 ||
              !number(row.interestRate) || row.interestRate < 0 || !positive(row.monthlyPayment)) throw invalid();
          break;
        case 'monthlyBalances':
          if (!month(row.month) || !number(row.startBalance) || !number(row.endBalance) ||
              [row.hasStart, row.hasEnd].some(flag => flag != null && typeof flag !== 'boolean')) throw invalid();
          break;
        case 'bankAccounts':
          if (!text(row.bankName) || !text(row.accountName)) throw invalid();
          break;
        case 'paymentMethods':
          if (!text(row.name)) throw invalid();
          break;
      }
    }
    updates[key] = rows;
  }
  if (!Object.keys(updates).length) throw new Error('No BruFin data found');
  return updates as LocalDatabaseUpdates;
}

export function validateSnapshot(data: LocalDatabaseData) {
  validateData({ ...data }, true);
}
