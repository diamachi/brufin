/**
 * Start with demo data or an empty local ledger.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, CreditCard, Database, HardDrive, ShieldCheck } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';

interface Props {
  isOpen: boolean;
  onSelectDemo: () => void;
  onSelectFresh: () => void;
}

export const OnboardingModal: React.FC<Props> = ({
  isOpen,
  onSelectDemo,
  onSelectFresh,
}) => {
  const [busy, wait] = React.useState(false);
  const dialogRef = useModalDialog<HTMLDivElement>(isOpen, () => {}, { closeOnEscape: false });
  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 animate-fadeIn">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        tabIndex={-1}
        className="max-h-[92vh] w-full max-w-md space-y-5 overflow-y-auto rounded-3xl border border-[var(--brufin-line)] bg-white p-5 shadow-2xl dark:border-[var(--brufin-line)] dark:bg-[var(--brufin-surface)] sm:p-6 outline-none"
      >
        <div className="text-center">
          <h2 id="onboarding-title" className="text-2xl font-black tracking-tight text-slate-900 dark:text-[var(--brufin-on-dark)]">
              Welcome to BruFin
          </h2>
          <p className="mt-1 text-xs font-medium text-[var(--brufin-accent-ink)]">Brewing Calm Finances · Private by design</p>
          <p className="mx-auto mt-2 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Explore sample records or start your own ledger on this device.
          </p>
        </div>

          <div className="divide-y divide-[var(--brufin-line)] dark:divide-[var(--brufin-line)]">
            <button type="button" disabled={busy} onClick={async () => { wait(true); try { await onSelectDemo(); } finally { wait(false); } }} className="group flex min-h-11 w-full items-start justify-between gap-3 py-4 text-left transition-colors">
              <div className="space-y-1">
                <span className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-[var(--brufin-accent-ink)]">
                  <Database className="h-4 w-4 shrink-0" />Explore demo
                  <span className="rounded-full bg-[var(--brufin-accent-bg)] px-2 py-0.5 text-xs uppercase text-white">Demo</span>
                </span>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">Explore sample records stored on this device until you clear the demo.</p>
              </div>
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[var(--brufin-accent-ink)] transition-transform group-hover:translate-x-0.5" />
            </button>

            <button type="button" disabled={busy} onClick={async () => { wait(true); try { await onSelectFresh(); } finally { wait(false); } }} className="group flex min-h-11 w-full items-start justify-between gap-3 py-4 text-left transition-colors">
              <div className="space-y-1">
                <span className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-[var(--brufin-on-dark)]"><HardDrive className="h-4 w-4 shrink-0 text-slate-500" />Start fresh</span>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">Start with an empty database stored only on this phone or browser.</p>
              </div>
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>

        <aside className="flex items-start gap-3 rounded-2xl bg-[var(--brufin-surface-alt)] p-3 text-sm leading-relaxed">
          <CreditCard aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-[var(--brufin-accent-ink)]" />
          <div>
            <h3 className="font-bold">Track credit card spending?</h3>
            <p className="mt-1 text-slate-600 dark:text-slate-300">
              Add a card once during setup or in Settings → Credit cards. Choose it under Payment &amp; cards when you log an expense.
            </p>
          </div>
        </aside>
        <p className="text-center text-xs text-slate-500 dark:text-slate-400">
          Budget, cards and the tour are optional.
        </p>

        <div className="flex items-center justify-center gap-2 border-t border-[var(--brufin-line)]/70 pt-3 text-xs text-slate-400 dark:border-[var(--brufin-line)] dark:text-slate-500">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>Offline-first · No cloud account required</span>
        </div>
      </div>
    </div>,
    document.body,
  );
};
