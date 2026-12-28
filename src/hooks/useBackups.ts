import { useEffect, useState } from 'react';
import { backupFile, DAY, reminderDue, saveBackupFile, type Schedule } from '../utils/backups';
import { getLocalDatabaseData, hasPendingWrites, recoveryHistory, saveDailyRecovery, setRecoveryEnabled,
  verifyLocalDatabase, type LocalDatabaseData } from '../utils/localDatabase';
import { preferences } from '../utils/preferences';
import { getTodayDateString } from '../utils/dateUtils';
import { browserDemoOnly } from '../utils/installMode';
import { isDemoModeActive } from '../utils/storage';

const key = 'brufin_backup_schedule';
function readSchedule(): Schedule {
  const now = Date.now();
  const initial = { started: now, days: 7, confirmed: 0, changed: 0, snooze: 0 };
  try {
    const saved = JSON.parse(preferences.getItem(key) || 'null');
    if (saved && [0, 1, 7, 30].includes(saved.days) &&
        Object.keys(initial).every(field => Number.isFinite(saved[field]))) return saved;
  } catch { /* The controls still work for this session. */ }
  return initial;
}

export function useBackups(active: boolean) {
  const [schedule, setSchedule] = useState(readSchedule);
  const [history, setHistory] = useState<Awaited<ReturnType<typeof recoveryHistory>>>();
  const [warning, setWarning] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState<LocalDatabaseData | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);

  function change(patch: Partial<Schedule>) {
    const next = { ...readSchedule(), ...patch };
    try { preferences.setItem(key, JSON.stringify(next)); }
    catch { setMessage('Unable to store reminder preferences on this device.'); }
    setSchedule(next);
    setNow(Date.now());
  }

  async function refresh() {
    if (!active || browserDemoOnly || isDemoModeActive()) return;
    try {
      await saveDailyRecovery();
      setHistory(await recoveryHistory());
      setWarning('');
    } catch {
      setWarning('Local copy unavailable. Save a file now and check device storage.');
      try { setHistory(await recoveryHistory()); } catch { setHistory(undefined); }
    }
  }

  useEffect(() => {
    if (!active || browserDemoOnly) return;
    let activeDate = getTodayDateString();
    const tick = () => {
      if (document.hidden) return;
      setNow(Date.now());
      setSchedule(readSchedule());
      const today = getTodayDateString();
      if (today !== activeDate) {
        activeDate = today;
        void refresh();
      }
    };
    function changed(event: Event) {
      const action = (event as CustomEvent).detail;
      if (action === 'sample' || isDemoModeActive()) return;
      if (action === 'erase') change({ started: Date.now(), changed: 0, confirmed: 0, snooze: 0 });
      else change({ changed: Date.now() });
      setPending(null);
      setMessage('');
      void refresh();
    }
    const data = getLocalDatabaseData();
    if (!readSchedule().changed && [data.transactions, data.creditCards, data.monthlyBalances, data.loans, data.plans,
      data.recurringPayments, data.investments, data.bankAccounts].some(rows => rows.length)) change({ changed: Date.now() });
    void refresh();
    const timer = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('brufin:data-changed', changed);
    window.addEventListener('storage', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('brufin:data-changed', changed);
      window.removeEventListener('storage', tick);
    };
  }, [active]);

  async function confirmSaved(data: LocalDatabaseData) {
    setPending(null);
    try {
      await verifyLocalDatabase();
      if (getLocalDatabaseData() !== data) throw new Error();
      setMessage('');
      change({ confirmed: Date.now(), snooze: 0 });
    } catch { setMessage('Records have changed or could not be verified. Check other tabs before saving a fresh copy.'); }
  }

  async function save() {
    if (busy || !active) return;
    if (hasPendingWrites()) return setMessage('Finishing a save. Try again shortly.');
    setBusy(true);
    setMessage('');
    setPending(null);
    try {
      const data = getLocalDatabaseData();
      const result = await saveBackupFile(backupFile(data));
      if (result === 'written') await confirmSaved(data);
      else if (result === 'requested') setPending(data);
    } catch { setMessage('Could not save the file. Check storage and try again.'); }
    finally { setBusy(false); }
  }

  async function toggle() {
    if (!history) return;
    if (history.enabled && !window.confirm('Turn off local backups and delete all recovery copies on this device? Your current records and exported files will stay intact.')) return;
    try {
      await setRecoveryEnabled(!history.enabled);
      await refresh();
    } catch { setWarning('Could not change automatic backups. Please retry.'); }
  }

  return { schedule, history, warning, message, busy, save, toggle, pending,
    due: active && reminderDue(schedule, now),
    setDays: (days: number) => change({ days, snooze: 0 }),
    snooze: () => { setPending(null); change({ snooze: Date.now() + DAY }); },
    confirm: () => pending && confirmSaved(pending),
  };
}

export type Backups = ReturnType<typeof useBackups>;
