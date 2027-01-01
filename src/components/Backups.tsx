import { useState } from 'react';
import { Download, History, ShieldCheck } from 'lucide-react';
import type { Backups } from '../hooks/useBackups';
import { backupFile } from '../utils/backups';
import { isIOSDevice } from '../utils/installMode';
import { readRecoveryPoint } from '../utils/localDatabase';

const secondary = 'min-h-11 px-3 rounded-xl border border-[var(--brufin-line)] text-xs font-semibold hover:bg-[var(--brufin-surface-alt)]';
const note = 'text-xs leading-relaxed text-slate-600 dark:text-[var(--brufin-muted-on-dark)]';
const panel = 'space-y-3 rounded-2xl border border-[var(--brufin-line)] bg-[var(--brufin-surface)] p-4';
const dateLabel = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function SaveButton({ backups }: { backups: Backups }) {
  return <button type="button" disabled={backups.busy} onClick={backups.save}
    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--brufin-accent-bg)] px-3 text-xs font-bold text-white hover:bg-[var(--brufin-accent-bg-hover)] disabled:opacity-60">
    <Download size={15} aria-hidden />{backups.busy ? 'Preparing…' : 'Save backup'}
  </button>;
}

function SaveStatus({ backups }: { backups: Backups }) {
  if (backups.pending) return (
    <div className="flex flex-wrap items-center gap-2">
      <p role="status" className={note}>Check that the JSON file is in Files or Downloads before confirming.</p>
      <button type="button" className={secondary} onClick={backups.confirm}>I saved a copy</button>
    </div>
  );
  return <p role="status" className={note}>{backups.message || backups.warning}</p>;
}

export function BackupReminder({ backups }: { backups: Backups }) {
  if (!backups.due) return null;
  return (
    <aside aria-label="Backup reminder" className="flex flex-wrap items-center gap-2 border-b border-[var(--brufin-line)] bg-[var(--brufin-surface)] px-4 py-3 sm:px-6">
      <ShieldCheck size={18} aria-hidden className="text-[var(--brufin-accent-ink)]" />
      <div className="min-w-40 flex-1">
        <p className="text-sm font-bold">Time for a backup</p>
        <p className={note}>Keep a private copy outside BruFin.{isIOSDevice() && ' Choose Save to Files.'}</p>
        <SaveStatus backups={backups} />
      </div>
      <div className="flex w-full justify-end gap-2 sm:w-auto">
        <button type="button" className={secondary} onClick={backups.snooze}>Tomorrow</button>
        <SaveButton backups={backups} />
      </div>
    </aside>
  );
}

export function BackupPanel({ backups, onRestore }: { backups: Backups; onRestore?: (file: File) => void }) {
  const { schedule, history } = backups;
  const [loading, setLoading] = useState(false);
  async function restore(day: string) {
    setLoading(true);
    try {
      const point = await readRecoveryPoint(day);
      await onRestore?.(backupFile(point.data, point.created));
    } catch { alert('This recovery copy could not be verified. Your current records are unchanged.'); }
    finally { setLoading(false); }
  }

  return (
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-32 flex-1">
          <h3 className="text-sm font-bold flex items-center gap-2"><ShieldCheck size={16}/> Backup health</h3>
          <p className={note}>{history ? history.enabled ? (history.days.length + Number(history.beforeDelete) + Number(history.beforeImport) + Number(history.beforeUpdate)) + ' local recovery copies' : 'Local recovery off' : 'Checking recovery history…'}</p>
          {schedule.changed > schedule.confirmed && <p className={note}>Changes since last file backup</p>}
          <p className={note}>{schedule.confirmed ? 'Last confirmed ' + dateLabel(schedule.confirmed) : 'No file confirmed yet'}</p>
        </div>
        <SaveButton backups={backups} />
      </div>
      <p className={note}>{isIOSDevice() && 'Choose Save to Files or check Downloads. '}The JSON file contains your financial records in plain text. Keep it private.</p>
      <SaveStatus backups={backups} />
      <fieldset>
        <legend className="mb-1.5 text-xs font-semibold">Remind me to save changes</legend>
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--brufin-surface-alt)] p-1">
          {([['Daily', 1], ['Weekly', 7], ['30 days', 30], ['Off', 0]] as const).map(([label, days]) =>
            <button type="button" key={days} aria-pressed={schedule.days === days} onClick={() => backups.setDays(days)}
              className={`min-h-11 rounded-lg border text-xs font-semibold ${schedule.days === days ? 'brufin-selected' : 'border-transparent'}`}>{label}</button>)}
        </div>
      </fieldset>
      {onRestore && history && (
        <div className="space-y-2 border-t border-[var(--brufin-line)] pt-2">
          <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-bold">
            Automatic local copies
            <input type="checkbox" className="size-5 accent-[var(--brufin-accent-bg)]" checked={history.enabled} onChange={backups.toggle} />
          </label>
          <p className={note}>When enabled, BruFin keeps the first snapshot from each of the last seven days of use and separate copies from before your latest transaction deletion, import and update. Clearing app storage removes these copies.</p>
          {history.enabled && <details>
            <summary className="cursor-pointer py-2 text-xs font-semibold text-[var(--brufin-accent-ink)]">Recovery history ({history.days.length + Number(history.beforeDelete) + Number(history.beforeImport) + Number(history.beforeUpdate)})</summary>
            {!history.beforeDelete && !history.beforeUpdate && !history.beforeImport && !history.days.length && <p className={note}>Your first copy will appear after you save a record.</p>}
            {[...(history.beforeDelete ? ['before-delete'] : []), ...(history.beforeUpdate ? ['before-update'] : []), ...(history.beforeImport ? ['before-import'] : []), ...history.days].map(day =>
              <button type="button" className="flex min-h-11 w-full items-center gap-2 text-xs" key={day} disabled={loading} onClick={() => restore(day)}>
                <History aria-hidden size={14} />{day === 'before-delete' ? 'Before last transaction deletion' : day === 'before-update' ? 'Before last update' : day === 'before-import' ? 'Before last import' : day}
                <span className="ml-auto font-semibold">Restore…</span>
              </button>)}
          </details>}
        </div>
      )}
    </section>
  );
}
