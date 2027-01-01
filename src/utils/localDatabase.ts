import { version } from '../../package.json';
import { getTodayDateString } from './dateUtils';
import { validateData, validateSnapshot } from './validateData';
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
const DATABASE_VERSION = 4;
const SECTION_STORE = 'sections';
const TRANSACTIONS_STORE = 'transactions';
const RECOVERY_STORE = 'recovery';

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
  plans: import('../types').Plan[];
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
  plans: [],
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
    let blocked = false;
    request.onupgradeneeded = (event) => {
      const database = request.result;
      const oldVersion = event.oldVersion;
      if (!database.objectStoreNames.contains(SECTION_STORE)) {
        database.createObjectStore(SECTION_STORE, { keyPath: 'name' });
      }
      if (!database.objectStoreNames.contains(TRANSACTIONS_STORE)) {
        database.createObjectStore(TRANSACTIONS_STORE, { keyPath: 'id' });
      }
      // Rename in the upgrade transaction so historical recovery points and opt-out survive.
      if (database.objectStoreNames.contains('sync_metadata')) {
        const legacy = request.transaction!.objectStore('sync_metadata');
        legacy.name = RECOVERY_STORE;
        legacy.delete('server_sync_base');
        legacy.delete('server_sync_conflicts');
      } else if (!database.objectStoreNames.contains(RECOVERY_STORE)) {
        database.createObjectStore(RECOVERY_STORE, { keyPath: 'key' });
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
      if (blocked) { database.close(); return; }
      database.onversionchange = () => {
        database.close();
        databasePromise = null;
      };
      resolve(database);
    };
    request.onerror = () => reject(request.error || new Error('Could not open the local database.'));
    request.onblocked = () => { blocked = true; reject(new Error('The local database is busy in another app tab. Close other BruFin tabs and retry.')); };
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

// Device-only recovery points share the local metadata store. They never enter
// the user's ledger, or exported backup.
const DAY_PREFIX = 'recovery:day:';
const RECOVERY_OFF = 'recovery:disabled';
const BEFORE_UPDATE = 'recovery:before-update';
const LAST_VERSION = 'app-version';
const BEFORE_DELETE = 'recovery:before-delete';
const BEFORE_IMPORT = 'recovery:before-import';
const dailyRange = () => IDBKeyRange.bound(DAY_PREFIX, DAY_PREFIX + '\uffff');
export interface RecoveryPoint {
  created: string;
  data: LocalDatabaseData;
}

export async function recoveryHistory() {
  if (browserDemoOnly || !databasePromise) throw new Error('Device storage is unavailable');
  const tx = (await databasePromise).transaction(RECOVERY_STORE, 'readonly');
  const store = tx.objectStore(RECOVERY_STORE);
  const keys = store.getAllKeys(dailyRange());
  const disabled = store.getKey(RECOVERY_OFF);
  const deletion = store.getKey(BEFORE_DELETE);
  const previous = store.getKey(BEFORE_IMPORT);
  const update = store.getKey(BEFORE_UPDATE);
  await waitForTransaction(tx);
  return {
    enabled: !disabled.result,
    days: keys.result.map(key => String(key).slice(DAY_PREFIX.length)).reverse(),
    beforeUpdate: Boolean(update.result),
    beforeDelete: Boolean(deletion.result),
    beforeImport: Boolean(previous.result),
  };
}

export async function readRecoveryPoint(day: string): Promise<RecoveryPoint> {
  const saved = await readRecoveryMetadata<RecoveryPoint>(day === 'before-delete' ? BEFORE_DELETE : day === 'before-update' ? BEFORE_UPDATE : day === 'before-import' ? BEFORE_IMPORT : DAY_PREFIX + day);
  if (!saved || !Number.isFinite(Date.parse(saved.created))) throw new Error('Copy unavailable');
  validateSnapshot(saved.data);
  return saved;
}

export async function setRecoveryEnabled(enabled: boolean) {
  if (browserDemoOnly || !databasePromise) throw new Error('Device storage is unavailable');
  const tx = (await databasePromise).transaction(RECOVERY_STORE, 'readwrite');
  const store = tx.objectStore(RECOVERY_STORE);
  if (enabled) store.delete(RECOVERY_OFF);
  else {
    store.put({ key: RECOVERY_OFF, value: true });
    store.delete(dailyRange());
    store.delete(BEFORE_DELETE);
    store.delete(BEFORE_IMPORT);
    store.delete(BEFORE_UPDATE);
  }
  await waitForTransaction(tx);
}

// Keep the first non-empty state of each active day. An independent transaction
// lets a full backup store fail without rolling back a successful finance edit.
export async function saveDailyRecovery(): Promise<void> {
  if (browserDemoOnly || !databasePromise) return;
  const day = getTodayDateString();
  const history = await recoveryHistory();
  if (!history.enabled || history.days.includes(day)) return;
  const database = await databasePromise;
  const data = getLocalDatabaseData();
  if (!database || JSON.stringify(data) === JSON.stringify(EMPTY_DATA)) return;
  validateSnapshot(data);
  const tx = database.transaction([SECTION_STORE, TRANSACTIONS_STORE, RECOVERY_STORE], 'readwrite');
  const store = tx.objectStore(RECOVERY_STORE);
  const disabled = store.getKey(RECOVERY_OFF);
  const keys = store.getAllKeys(dailyRange());
  checkStoredData(tx, data, Object.keys(EMPTY_DATA) as SectionName[], () => {
    if (disabled.result || keys.result.includes(DAY_PREFIX + day)) return;
    store.add({ key: DAY_PREFIX + day, value: { created: new Date().toISOString(), data } });
    for (const old of keys.result.slice(0, -6)) store.delete(old);
  });
  await waitForTransaction(tx);
}

type RecoveryAction = 'before-delete' | 'erase' | 'before-import' | 'sample';

async function writeSectionsDirect(database: IDBDatabase, data: LocalDatabaseUpdates, previous?: LocalDatabaseData, recovery?: RecoveryAction) {
  const tx = database.transaction([SECTION_STORE, TRANSACTIONS_STORE, RECOVERY_STORE], 'readwrite');
  const store = tx.objectStore(RECOVERY_STORE);
  const disabled = recovery === 'before-import' || recovery === 'before-delete' ? store.getKey(RECOVERY_OFF) : null;
  checkStoredData(tx, previous ?? EMPTY_DATA, Object.keys(disabled ? EMPTY_DATA : data) as SectionName[],
    () => {
      if (recovery === 'erase') {
        store.delete(dailyRange());
        store.delete(BEFORE_DELETE);
        store.delete(BEFORE_IMPORT);
        store.delete(BEFORE_UPDATE);
      } else if (disabled && !disabled.result && previous) {
        store.put({ key: recovery === 'before-delete' ? BEFORE_DELETE : BEFORE_IMPORT, value: { created: new Date().toISOString(), data: previous } });
      }
      queueWrites(tx, data, previous?.transactions ?? []);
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
      plans: [],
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

  // Remove legacy connection preferences only after the local ledger has loaded.
  for (const key of ['brufin_server_sync_config_v1', 'brufin_device_name_v1', 'brufin_allow_http_server_v1']) {
    try { localStorage.removeItem(key); } catch { /* Preferences may be disabled. */ }
  }
  cachedData = loaded;
  isInitialized = true;
}

export function getLocalDatabaseData(): LocalDatabaseData {
  if (!isInitialized) throw new Error('Local database has not finished initializing.');
  return cachedData;
}

/** Queue section updates behind earlier writes, keeping the memory snapshot and persisted state in commit order. */
export function saveLocalDatabaseSections(updates: LocalDatabaseUpdates, recovery?: RecoveryAction): Promise<void> {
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
      await writeSectionsDirect(database, normalized, cachedData, recovery);
    }
    cachedData = { ...cachedData, ...normalized };
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('brufin:data-changed', { detail: recovery }));
  }).finally(() => { pendingWrites--; });
  writeQueue = operation.catch(() => undefined);
  return operation;
}

export function replaceLocalDatabaseData(data: LocalDatabaseData, recovery?: RecoveryAction): Promise<void> {
  return saveLocalDatabaseSections(data, recovery);
}

async function readRecoveryMetadata<T>(key: string): Promise<T | null> {
  if (browserDemoOnly) return null;
  if (!databasePromise) throw new Error('Database connection closed');
  const database = await databasePromise;
  const transaction = database.transaction(RECOVERY_STORE, 'readonly');
  const request = transaction.objectStore(RECOVERY_STORE).get(key) as IDBRequest<{ key: string; value: T } | undefined>;
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result?.value ?? null);
    request.onerror = () => reject(request.error || new Error('Could not read recovery metadata.'));
  });
}

// Run before the first edit on a new release. Commit the marker and copy together.
export async function checkpointAppVersion(): Promise<void> {
  if (browserDemoOnly || !databasePromise) return;
  const database = await databasePromise;
  const data = getLocalDatabaseData();
  const tx = database.transaction([SECTION_STORE, TRANSACTIONS_STORE, RECOVERY_STORE], 'readwrite');
  const store = tx.objectStore(RECOVERY_STORE);
  const disabled = store.getKey(RECOVERY_OFF);
  const previous = store.get(LAST_VERSION);
  previous.onsuccess = () => {
    if (previous.result?.value === version) return;
    const mark = () => store.put({ key: LAST_VERSION, value: version });
    if (disabled.result || JSON.stringify(data) === JSON.stringify(EMPTY_DATA)) {
      mark();
      return;
    }
    checkStoredData(tx, data, Object.keys(EMPTY_DATA) as SectionName[], () => {
      validateSnapshot(data);
      store.put({ key: BEFORE_UPDATE, value: { created: new Date().toISOString(), data } });
      mark();
    });
  };
  await waitForTransaction(tx);
}
