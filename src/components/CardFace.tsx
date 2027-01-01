import type { CreditCard } from '../types';
import { Edit2, Trash2 } from 'lucide-react';
import { formatDateLabel, formatINR } from '../utils/dateUtils';

export const cardTones = [
  { id: 'theme', label: 'App theme', style: 'text-[var(--brufin-accent-ink)]' },
  { id: 'clay', label: 'Clay', style: 'text-[#bd5c38] dark:text-[#fea681]' },
  { id: 'coffee', label: 'Espresso', style: 'text-[#634638] dark:text-[#dabba3]' },
  { id: 'pine', label: 'Pine', style: 'text-[#277060] dark:text-[#83cbb5]' },
  { id: 'ocean', label: 'Ocean', style: 'text-[#346290] dark:text-[#91c0f1]' },
  { id: 'plum', label: 'Plum', style: 'text-[#88436e] dark:text-[#e5a2ce]' },
] as const;

interface Props {
  card: CreditCard & {
    cycleStart: string;
    cycleEnd: string;
    spent: number;
    outstanding: number;
    remaining: number;
    utilization: number;
    expenses: unknown[];
  };
  onEdit: () => void;
  onDelete: () => void;
}

export function CardFace({ card, onEdit, onDelete }: Props) {
  const tone = cardTones.find(t => t.id === card.cardTone) ?? cardTones[0];
  return (
    <div aria-live="polite" className="relative isolate space-y-3 overflow-hidden rounded-3xl bg-[var(--brufin-surface)] p-5 text-xs text-slate-600 shadow-sm dark:text-[var(--brufin-muted-on-dark)] sm:p-4">
      <div aria-hidden="true" className={`pointer-events-none absolute inset-0 -z-10 m-0 rounded-[inherit] ${tone.style}`}>
        <div className="absolute inset-0 rounded-[inherit] border border-current opacity-60" />
        <svg viewBox="0 0 300 170" className="absolute right-0 top-12 w-[35%] max-w-[16rem] opacity-40 sm:top-9" fill="none" stroke="currentColor">
          {Array.from({ length: 13 }, (_, i) =>
            <path key={i} strokeWidth=".85" d={`M${8 + i * 12} 166 C${95 + i * 7} ${85 + i * 5}, ${209 + i * 2} ${222 - i * 14}, 320 ${i * 6 - 20}`} />
          )}
          <g transform="translate(217 61) rotate(32)" strokeWidth="2">
            <ellipse rx="20" ry="28" />
            <path d="M0 -28 C-16 -8 16 8 0 28 M4 -27 C-10 -9 21 7 4 27" />
          </g>
        </svg>
      </div>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 break-words">
          <p className="font-semibold uppercase tracking-widest">{card.bank}</p>
          <h3 className="mt-0.5 text-base font-extrabold text-slate-900 dark:text-[var(--brufin-on-dark)]">{card.shortName}</h3>
          <span className="sm:hidden">Statement day {card.statementDay}</span>
        </div>
        <div className="flex shrink-0 items-center">
          <span className="mr-2 hidden font-semibold sm:inline">Statement day {card.statementDay}</span>
          <button title="Edit card" onClick={onEdit} className="grid h-11 w-11 place-items-center rounded-xl hover:bg-[var(--brufin-surface-alt)]"><Edit2 size={16} /></button>
          <button title="Remove card" onClick={onDelete} className="grid h-11 w-11 place-items-center rounded-xl hover:bg-[var(--brufin-surface-alt)]"><Trash2 size={16} /></button>
        </div>
      </div>
      <div className="space-y-1">
        <p className="font-bold uppercase tracking-wider">Unpaid this cycle</p>
        <p>{formatDateLabel(card.cycleStart)} – {formatDateLabel(card.cycleEnd)}</p>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <strong className="break-words text-3xl font-black tracking-tight text-slate-900 dark:text-[var(--brufin-on-dark)]">{formatINR(card.outstanding)}</strong>
          <span> / {formatINR(card.limit)} limit</span>
        </div>
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap justify-between gap-1 font-semibold">
          <span>{card.outstanding > card.limit ? `${formatINR(card.outstanding - card.limit)} over limit` : `${formatINR(card.remaining)} available this cycle`}</span>
          <span>{card.utilization.toFixed(1)}% used</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--brufin-line)]">
          <div className="h-full rounded-full bg-[var(--brufin-accent-bg)] transition-[width]" style={{ width: `${Math.min(card.utilization, 100)}%` }} />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1 border-t border-[var(--brufin-line)] pt-3">
        <span className="font-mono tracking-wide">•••• •••• •••• {card.last4}</span>
        <span>{card.expenses.length} {card.expenses.length === 1 ? 'transaction' : 'transactions'}</span>
      </div>
    </div>
  );
}
