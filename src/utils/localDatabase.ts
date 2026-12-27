import { validateData } from './validateData';
/**
 * Local persistence boundary: maintains an in-memory snapshot backed by IndexedDB. Writes are serialized so overlapping UI updates cannot reorder database commits.
 */
import { browserDemoOnly } from './installMode';
import {
  Transaction,
  CreditCard,
  RecurringPayment,
  InvestmentItem,
  LoanItem,
  BankAccount,
  MonthlyAccountBalance,
  PaymentMethodItem,
} from '../types';
import { DEFAULT_MONTHLY_TARGET } from '../data/dummyData';
import { DEFAULT_BASE_PAYMENT_MODES, EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './categories';

const DATABASE_NAME = 'brufin-local';
const DATABASE_VERSION = 3;
const SECTION_STORE = 'sections';
const TRANSACTIONS_STORE = 'transactions';
const SYNC_STORE = 'sync_metadata';

const LEGACY_KEYS = {
  transactions: 'brufin_transactions_v2',
  creditCards: 'brufin_cards_v2',
  recurringPayments: 'brufin_recurring_v2',
  monthlyTarget: 'brufin_target_v2',
  investments: 'brufin_investments_v2',
  loans: 'brufin_loans_v2',
  bankAccounts: 'brufin_accounts_v2',
  monthlyBalances: 'brufin_balances_v2',
  paymentMethods: 'brufin_payment_methods_v2',
  expenseCategories: 'brufin_expense_categories_v2',
  incomeCategories: 'brufin_income_categories_v2',
} as const;

export interface LocalDatabaseData {
  transactions: Transaction[];
  creditCards: CreditCard[];
  recurringPayments: RecurringPayment[];
  monthlyTarget: number;
  investments: InvestmentItem[];
  loans: LoanItem[];
  bankAccounts: BankAccount[];
  monthlyBalances: MonthlyAccountBalance[];
  paymentMethods: PaymentMethodItem[];
  expenseCategories: string[];
  incomeCategories: string[];
}

export type LocalDatabaseUpdates = Partial<LocalDatabaseData>;
type SectionName = keyof LocalDatabaseData;
type StoredSection = { name: SectionName; value: unknown };

const EMPTY_DATA: LocalDatabaseData = {
  transactions: [],
  creditCards: [],
  recurringPayments: [],
  monthlyTarget: DEFAULT_MONTHLY_TARGET,
  investments: [],
  loans: [],
  bankAccounts: [],
  monthlyBalances: [],
  paymentMethods: DEFAULT_BASE_PAYMENT_MODES,
  expenseCategories: EXPENSE_CATEGORIES.map((category) => category.name),
  incomeCategories: INCOME_CATEGORIES.map((category) => category.name),
};

let databasePromise: Promise<IDBDatabase> | null = null;
let cachedData: LocalDatabaseData = { ...EMPTY_DATA };
let isInitialized = false;
let writeQueue: Promise<void> = Promise.resolve();
let pendingWrites = 0;
export const hasPendingWrites = () => pendingWrites > 0;

/** Open the IndexedDB connection and create or upgrade its stores when the schema version changes. */
function openDatabase(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = (event) => {
      const database = request.result;
      const oldVersion = event.oldVersion;
      if (!database.objectStoreNames.contains(SECTION_STORE)) {
        database.createObjectStore(SECTION_STORE, { keyPath: 'name' });
      }
      if (!database.objectStoreNames.contains(TRANSACTIONS_STORE)) {
        database.createObjectStore(TRANSACTIONS_STORE, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(SYNC_STORE)) {
        database.createObjectStore(SYNC_STORE, { keyPath: 'key' });
      }
      if (oldVersion === 1) {
        const upgradeTransaction = request.transaction;
        const oldSections = upgradeTransaction?.objectStore(SECTION_STORE);
        const oldTransactions = oldSections?.get('transactions');
        if (oldSections && oldTransactions) {
          oldTransactions.onsuccess = () => {
            const value = (oldTransactions.result as StoredSection | undefined)?.value;
            if (oldTransactions.result) {
              try {
                validateData({ transactions: value });
                const store = upgradeTransaction!.objectStore(TRANSACTIONS_STORE);
                for (const item of value as Transaction[]) store.add(item);
              } catch {
                upgradeTransaction!.abort();
                return;
              }
            }
            oldSections.delete('transactions');
          };
        }
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        databasePromise = null;
      };
      resolve(database);
    };
    request.onerror = () => reject(request.error || new Error('Could not open the local database.'));
    request.onblocked = () => reject(new Error('The local database is busy in another app tab. Close other BruFin tabs and retry.'));
  }).catch((error) => {
    databasePromise = null;
    throw error;
  });
  return databasePromise;
}

function readLegacyValue<T>(key: string, fallback: T): T {
  const raw = localStorage.getItem(key);
  if (raw === null) return fallback;
  const value = JSON.parse(raw) as T;
  if (key === LEGACY_KEYS.monthlyTarget ? typeof value !== 'number' || !(value > 0) : !Array.isArray(value)) {
    throw new Error('Invalid legacy data. Migration stopped.');
  }
  return value;
}

function normalizeSection<K extends SectionName>(name: K, value: unknown): LocalDatabaseData[K] {
  if (name === 'monthlyTarget') {
    return (typeof value === 'number' && Number.isFinite(value) && value > 0
      ? value
      : EMPTY_DATA.monthlyTarget) as LocalDatabaseData[K];
  }
  if (name === 'paymentMethods') {
    return (Array.isArray(value) && value.length > 0 ? value : EMPTY_DATA.paymentMethods) as LocalDatabaseData[K];
  }
  if (name === 'expenseCategories' || name === 'incomeCategories') {
    const uniqueNames = Array.isArray(value)
      ? [...new Set(value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean))]
      : [];
    return (uniqueNames.length > 0 ? uniqueNames : EMPTY_DATA[name]) as LocalDatabaseData[K];
  }
  return (Array.isArray(value) ? value : EMPTY_DATA[name]) as LocalDatabaseData[K];
}

/** Resolve only when IndexedDB commits; reject on transaction failure so callers do not treat an aborted write as saved. */
function waitForTransaction(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Local database operation failed.'));
    transaction.onabort = () => reject(transaction.error || new Error('Local database operation was cancelled.'));
  });
}

// Read and compare inside the same transaction as the write. Never replace a
// section another tab changed while this instance was open.
function checkStoredData(
  transaction: IDBTransaction, expected: LocalDatabaseData, keys: SectionName[],
  onMatch: () => void, initializing = false
) {
  const sections = transaction.objectStore(SECTION_STORE).getAll() as IDBRequest<StoredSection[]>;
  const rows = keys.includes('transactions')
    ? transaction.objectStore(TRANSACTIONS_STORE).getAll() as IDBRequest<Transaction[]> : null;
  // IndexedDB dispatches requests in order. Queue writes synchronously in the last callback.
  (rows ?? sections).onsuccess = () => {
    try {
      const stored = new Map(sections.result.map(section => [section.name, section.value]));
      if (initializing) {
        if (stored.size || rows?.result.length) throw new Error('Database already populated');
      } else {
        for (const key of keys) {
          if (key === 'transactions') {
            const byId = new Map(rows!.result.map(row => [row.id, row]));
            if (byId.size !== expected.transactions.length ||
                expected.transactions.some(row => JSON.stringify(byId.get(row.id)) !== JSON.stringify(row))) {
              throw new Error('Transactions changed');
            }
          } else {
            const value = stored.has(key) ? stored.get(key) : EMPTY_DATA[key];
            if (JSON.stringify(value) !== JSON.stringify(expected[key])) throw new Error('Section changed');
          }
        }
      }
      onMatch();
    } catch {
      transaction.abort();
    }
  };
}

export async function verifyLocalDatabase(): Promise<void> {
  if (browserDemoOnly) return;
  if (!isInitialized || !databasePromise || hasPendingWrites()) throw new Error('Storage is busy or unavailable');
  const expected = cachedData;
  const database = await databasePromise;
  const tx = database.transaction([SECTION_STORE, TRANSACTIONS_STORE], 'readonly');
  checkStoredData(tx, expected, Object.keys(EMPTY_DATA) as SectionName[], () => {});
  await waitForTransaction(tx);
  if (expected !== cachedData || hasPendingWrites()) throw new Error('Records changed during verification');
}

async function writeSectionsDirect(database: IDBDatabase, data: LocalDatabaseUpdates, previous?: LocalDatabaseData, metadata: Record<string, unknown> = {}) {
  const tx = database.transaction([SECTION_STORE, TRANSACTIONS_STORE, SYNC_STORE], 'readwrite');
  checkStoredData(tx, previous ?? EMPTY_DATA, Object.keys(data) as SectionName[],
    () => {
      queueWrites(tx, data, previous?.transactions ?? []);
      for (const [key, value] of Object.entries(metadata)) tx.objectStore(SYNC_STORE).put({ key, value });
    }, !previous);
  await waitForTransaction(tx);
}

function queueWrites(transaction: IDBTransaction, data: LocalDatabaseUpdates, previousTransactions: Transaction[]) {
  const sectionStore = transaction.objectStore(SECTION_STORE);
  for (const [name, value] of Object.entries(data) as [SectionName, LocalDatabaseData[SectionName]][]) {
    if (name === 'transactions') {
      const transactionsStore = transaction.objectStore(TRANSACTIONS_STORE);
      const nextTransactions = value as Transaction[];
      const nextById = new Map(nextTransactions.map((item) => [item.id, item]));
      previousTransactions.forEach((item) => {
        if (!nextById.has(item.id)) transactionsStore.delete(item.id);
      });
      const previousById = new Map(previousTransactions.map((item) => [item.id, item]));
      nextTransactions.forEach((item) => {
        if (JSON.stringify(previousById.get(item.id)) !== JSON.stringify(item)) transactionsStore.put(item);
      });
    } else {
      sectionStore.put({ name, value } satisfies StoredSection);
    }
  }
}

/** Hydrate the in-memory snapshot from IndexedDB, importing supported legacy values before exposing the database to the UI. */
export async function initializeLocalDatabase(): Promise<void> {
  if (isInitialized) return;
  if (browserDemoOnly) {
    isInitialized = true;
    return;
  }
  const database = await openDatabase();
  const readTransaction = database.transaction([SECTION_STORE, TRANSACTIONS_STORE], 'readonly');
  const sectionRequest = readTransaction.objectStore(SECTION_STORE).getAll() as IDBRequest<StoredSection[]>;
  const transactionsRequest = readTransaction.objectStore(TRANSACTIONS_STORE).getAll() as IDBRequest<Transaction[]>;
  const { sections, transactions } = await new Promise<{ sections: StoredSection[]; transactions: Transaction[] }>((resolve, reject) => {
    let sectionRows: StoredSection[] | undefined;
    let transactionRows: Transaction[] | undefined;
    const finish = () => {
      if (sectionRows && transactionRows) resolve({ sections: sectionRows, transactions: transactionRows });
    };
    sectionRequest.onsuccess = () => { sectionRows = sectionRequest.result || []; finish(); };
    transactionsRequest.onsuccess = () => { transactionRows = transactionsRequest.result || []; finish(); };
    sectionRequest.onerror = () => reject(sectionRequest.error || new Error('Could not read local database sections.'));
    transactionsRequest.onerror = () => reject(transactionsRequest.error || new Error('Could not read local transactions.'));
  });

  let loaded: LocalDatabaseData;
  if (sections.length > 0 || transactions.length > 0) {
    loaded = { ...EMPTY_DATA, transactions };
    for (const section of sections) {
      if (section.name in EMPTY_DATA) {
        if (section.name === 'transactions' || section.value == null ||
            (section.name !== 'monthlyTarget' && !Array.isArray(section.value))) {
          throw new Error('Unreadable local records. Initialization stopped.');
        }
        (loaded as unknown as Record<string, unknown>)[section.name] = normalizeSection(section.name, section.value);
      }
    }
  } else {
    // One-time migration from the app's previous localStorage layout.
    loaded = {
      transactions: readLegacyValue(LEGACY_KEYS.transactions, []),
      creditCards: readLegacyValue(LEGACY_KEYS.creditCards, []),
      recurringPayments: readLegacyValue(LEGACY_KEYS.recurringPayments, []),
      monthlyTarget: readLegacyValue(LEGACY_KEYS.monthlyTarget, DEFAULT_MONTHLY_TARGET),
      investments: readLegacyValue(LEGACY_KEYS.investments, []),
      loans: readLegacyValue(LEGACY_KEYS.loans, []),
      bankAccounts: readLegacyValue(LEGACY_KEYS.bankAccounts, []),
      monthlyBalances: readLegacyValue(LEGACY_KEYS.monthlyBalances, []),
      paymentMethods: readLegacyValue(LEGACY_KEYS.paymentMethods, DEFAULT_BASE_PAYMENT_MODES),
      expenseCategories: readLegacyValue(LEGACY_KEYS.expenseCategories, EMPTY_DATA.expenseCategories),
      incomeCategories: readLegacyValue(LEGACY_KEYS.incomeCategories, EMPTY_DATA.incomeCategories),
    };
    validateData({ ...loaded }, true);
    loaded = Object.fromEntries(
      Object.entries(loaded).map(([name, value]) => [name, normalizeSection(name as SectionName, value)])
    ) as unknown as LocalDatabaseData;
    await writeSectionsDirect(database, loaded);

    // Remove old copies only after the IndexedDB transaction has committed.
    for (const key of Object.values(LEGACY_KEYS)) {
      try { localStorage.removeItem(key); } catch { /* IndexedDB copy is already committed. */ }
    }
  }

  cachedData = loaded;
  isInitialized = true;
}

export function getLocalDatabaseData(): LocalDatabaseData {
  if (!isInitialized) throw new Error('Local database has not finished initializing.');
  return cachedData;
}

/** Queue section updates behind earlier writes, keeping the memory snapshot and persisted state in commit order. */
export function saveLocalDatabaseSections(updates: LocalDatabaseUpdates, metadata?: Record<string, unknown>): Promise<void> {
  if (!isInitialized) return Promise.reject(new Error('Local database has not finished initializing.'));
  const expected = cachedData;
  const normalized = Object.fromEntries(
    Object.entries(updates).map(([name, value]) => [name, normalizeSection(name as SectionName, value)])
  ) as LocalDatabaseUpdates;

  pendingWrites++;
  const operation = writeQueue.then(async () => {
    validateData({ ...updates });
    const keys = Object.keys(updates) as SectionName[];
    if (keys.some(key => updates[key] === undefined || expected[key] !== cachedData[key])) {
      throw new Error('Overlapping edits. Review the latest records before retrying.');
    }
    if (!browserDemoOnly) {
      if (!databasePromise) throw new Error('Database connection closed');
      const database = await databasePromise;
      await writeSectionsDirect(database, normalized, cachedData, metadata);
    }
    cachedData = { ...cachedData, ...normalized };
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('brufin:data-changed'));
  }).finally(() => { pendingWrites--; });
  writeQueue = operation.catch(() => undefined);
  return operation;
}

export function replaceLocalDatabaseData(data: LocalDatabaseData, metadata?: Record<string, unknown>): Promise<void> {
  return saveLocalDatabaseSections(data, metadata);
}

export async function loadSyncMetadata<T>(key: string): Promise<T | null> {
  if (browserDemoOnly) return null;
  if (!databasePromise) throw new Error('Database connection closed');
  const database = await databasePromise;
  const transaction = database.transaction(SYNC_STORE, 'readonly');
  const request = transaction.objectStore(SYNC_STORE).get(key) as IDBRequest<{ key: string; value: T } | undefined>;
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result?.value ?? null);
    request.onerror = () => reject(request.error || new Error('Could not read sync metadata.'));
  });
}

export async function saveSyncMetadata<T>(key: string, value: T): Promise<void> {
  if (browserDemoOnly) return;
  if (!databasePromise) throw new Error('Database connection closed');
  const database = await databasePromise;
  const transaction = database.transaction(SYNC_STORE, 'readwrite');
  transaction.objectStore(SYNC_STORE).put({ key, value });
  await waitForTransaction(transaction);
}
