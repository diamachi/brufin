import { exportDatabaseJSON } from '../utils/backups';
import { browserDemoOnly } from '../utils/installMode';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpCircle, RefreshCw, Sparkles, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';
import { webApp, webVersion, type WebUpdate } from '../hooks/useWebUpdate';

const action = 'min-h-11 rounded-xl px-3 text-xs font-bold bg-[var(--brufin-accent-bg)] text-white hover:bg-[var(--brufin-accent-bg-hover)]';
const muted = 'text-xs leading-relaxed text-slate-600 dark:text-[var(--brufin-muted-on-dark)]';

function notice(version: string) {
  return version === webVersion ? 'A new BruFin build is available.' : `BruFin v${version} is available.`;
}

export function UpdateBanner({ update }: { update: WebUpdate }) {
  if (!update.available || update.dismissed) return null;
  return (
    <aside className="flex flex-wrap items-center gap-2 border-b border-[var(--brufin-line)] bg-[var(--brufin-surface)] px-4 py-2 sm:px-6">
      <ArrowUpCircle aria-hidden size={18} className="text-[var(--brufin-accent-ink)]" />
      <span role="status" className="min-w-32 flex-1 text-xs font-semibold">{notice(update.available)}</span>
      <button className={action} disabled={update.checking} onClick={update.apply}>Update now</button>
      <button aria-label="Dismiss update" className="grid size-11 place-items-center rounded-xl hover:bg-[var(--brufin-surface-alt)]" onClick={update.dismiss}><X size={16} /></button>
    </aside>
  );
}

export function UpdateSettings({ update }: { update: WebUpdate }) {
  return (
    <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--brufin-line)] bg-[var(--brufin-surface)] p-4">
      <div className="min-w-36 flex-1">
        <h3 className="text-sm font-bold">BruFin v{webVersion}</h3>
        <p className={muted} role="status">{update.checking ? 'Checking for updates…' :
          update.message || (update.available ? notice(update.available) : webApp ? 'Web app' : 'Android app')}</p>
      </div>
      {update.enabled && (update.available ?
        <button type="button" className={action} disabled={update.checking} onClick={update.apply}>Update now</button> :
        <button type="button" disabled={update.checking} onClick={() => update.check()}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--brufin-line)] px-3 text-xs font-semibold hover:bg-[var(--brufin-surface-alt)]">
          <RefreshCw aria-hidden size={14} className={update.checking ? 'motion-safe:animate-spin' : ''} />
          Check for updates
        </button>)}
    </section>
  );
}

const highlights: Record<string, string[]> = {
  '0.9.8': [
    'Edit recurring bills from Expenses or Settings. In Plan, add an expense to a savings goal to update its progress.',
    'Pick a saved card or add one while logging an expense. Save several purchases in a row with Save & add another.',
    'See your daily allowance and upcoming bills. Search Settings to customize the dashboard and hide amounts.',
    'Archive old cards and review payment due dates. With recovery enabled, find a copy before your last transaction deletion in Settings → Data.',
  ],
  '0.9.7': [
    'Records now stay on this device. Use Save backup in Settings to move a copy to another phone.',
    'With local copies enabled, find your previous ledger under Settings → Data → Recovery history after an update.',
  ],
  '0.9.6': [
    'You can now see the app version in the header and settings.',
  ],
  '0.9.5': [
    'Tap a slice in the expense chart to see transactions. Scroll the top three categories to see more.',
    'Compare monthly totals in Bank & cash. Mark a card bill paid to reset its displayed balance and keep your spending history.',
    'Updated light and dark colors and simplified the transaction form.',
  ],
  '0.9.4': [
    'Open Plan in the header for savings goals and monthly net worth snapshots.',
    'Search across dates, copy entries and undo changes. Tap a spending category to see its transactions.',
    'Track card payments and simulate lump sums or extra monthly loan payments without changing your actual balance.',
  ],
  '0.9.3': [
    'Expense and income histories open in batches of 100. Search and totals still cover all matching entries.',
    'Android system backups are disabled. Use Save backup before uninstalling or switching phones.',
  ],
  '0.9.2': [
    'Use Save backup in Settings to keep a private JSON file. Weekly reminders appear when you have changes.',
    'Find automatic local copies and restore options under Settings → Data.',
  ],
  '0.9.1': [
    'BruFin now lets you know when a web update is ready. Finish your edits and choose when to reload.',
    'Before reloading, BruFin checks your saved records and the new app files. Check for updates anytime in Settings → General.',
  ],
};

export function WhatsNew({ onClose }: { onClose: () => void }) {
  const done = useRef<HTMLButtonElement>(null);
  const ref = useModalDialog<HTMLDivElement>(true, onClose, { initialFocusRef: done });
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="update-title" tabIndex={-1}
        className="max-h-[85dvh] w-full max-w-sm overflow-auto rounded-3xl border border-[var(--brufin-line)] bg-[var(--brufin-surface)] p-6 text-slate-900 shadow-xl dark:text-[var(--brufin-on-dark)]">
        <Sparkles size={22} aria-hidden className="mb-3 text-[var(--brufin-accent-ink)]" />
        <h2 id="update-title" className="text-lg font-bold">What’s new in BruFin v{webVersion}</h2>
        <div className="my-4 space-y-3 text-sm leading-relaxed">
          {(highlights[webVersion] ?? ['Your web app has been updated. See the release notes for details.']).map(text => <p key={text}>{text}</p>)}
        </div>
        <div className="flex items-center justify-between gap-2">
          <a className="py-3 text-xs font-semibold text-[var(--brufin-accent-ink)] underline" href={`https://github.com/diamachi/brufin/releases/tag/v${webVersion}`} target="_blank" rel="noreferrer">Release notes</a>
          <button ref={done} className={action} onClick={onClose}>Got it</button>
        </div>
      </div>
    </div>, document.body
  );
}

// Native modal blocks edits even when launched from the Settings portal.
export function UpdateCheck({ update }: { update: WebUpdate }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const error = update.preflight;
  return createPortal(
    <dialog ref={ref} aria-labelledby="check-title" onCancel={update.cancel}
      onKeyDown={event => event.stopPropagation()}
      className="m-auto w-[min(90vw,24rem)] rounded-3xl border border-[var(--brufin-line)] bg-[var(--brufin-surface)] p-5 text-slate-900 shadow-xl backdrop:bg-black/60 dark:text-[var(--brufin-on-dark)]">
      <h2 id="check-title" className="text-base font-bold">{error ? 'Update paused' : 'Checking before updating…'}</h2>
      <p role="status" className="my-3 text-sm leading-relaxed">{error || (browserDemoOnly ? 'Checking app files…' : 'Checking app files and verifying saved records on this device…')}</p>
      <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
        <button className="min-h-11" onClick={update.cancel}>{error ? 'Close' : 'Cancel'}</button>
        {error && !browserDemoOnly && <button className="min-h-11 underline" onClick={exportDatabaseJSON}>Export JSON backup</button>}
        {error && <button className={action} onClick={update.apply}>Retry</button>}
      </div>
    </dialog>, document.body
  );
}
