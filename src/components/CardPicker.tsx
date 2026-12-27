import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import type { CreditCard } from '../types';

interface Props {
  cards: CreditCard[];
  selected: number;
  onSelect: (index: number) => void;
}

export function CardPicker({ cards, selected, onSelect }: Props) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef({ text: '', time: 0 });
  const [cursor, setCursor] = useState<number | null>(null);
  const open = cursor !== null;
  const current = cards[selected];

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setCursor(null);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  useEffect(() => {
    if (cursor !== null) document.getElementById(`${id}-${cursor}`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor, id]);

  const choose = (index: number) => {
    onSelect(index);
    setCursor(null);
    trigger.current?.focus({ preventScroll: true });
  };

  return (
    <div ref={root} className="relative min-w-0 flex-1">
      <button
        ref={trigger}
        type="button"
        role="combobox"
        aria-label={`Choose a credit card, ${current.shortName} ending in ${current.last4}`}
        aria-expanded={open}
        aria-controls={id}
        aria-activedescendant={open ? `${id}-${cursor}` : undefined}
        onClick={event => {
          event.currentTarget.focus({ preventScroll: true });
          setCursor(open ? null : selected);
        }}
        onBlur={() => setCursor(null)}
        onKeyDown={event => {
          const index = cursor ?? selected;
          switch (event.key) {
            case 'ArrowDown': setCursor(open ? (index + 1) % cards.length : selected); break;
            case 'ArrowUp': setCursor(open ? (index + cards.length - 1) % cards.length : selected); break;
            case 'Home': setCursor(0); break;
            case 'End': setCursor(cards.length - 1); break;
            case 'Enter':
            case ' ': if (open) choose(index); else setCursor(selected); break;
            case 'Escape': setCursor(null); break;
            default: {
              if (event.key.length !== 1 || event.altKey || event.ctrlKey || event.metaKey) return;
              const now = Date.now();
              const text = (now - search.current.time < 600 ? search.current.text : '') + event.key.toLowerCase();
              search.current = { text, time: now };
              const match = cards.findIndex(card => card.shortName.toLowerCase().startsWith(text) || card.last4.startsWith(text));
              if (match >= 0) setCursor(match);
            }
          }
          event.preventDefault();
        }}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-[var(--brufin-line)] bg-[var(--brufin-surface)] px-3 py-2 text-left text-xs min-[400px]:text-sm font-semibold transition-colors hover:border-[var(--brufin-accent-border)] aria-expanded:border-[var(--brufin-accent-border)] aria-expanded:focus-visible:outline-none sm:px-4"
      >
        <span className="min-w-0 break-words leading-tight">{current.shortName}</span>
        <span className="shrink-0 text-xs tabular-nums text-slate-600 dark:text-[var(--brufin-muted-on-dark)]">· {current.last4}</span>
        <ChevronDown aria-hidden="true" size={17} className={`ml-auto shrink-0 text-[var(--brufin-accent-ink)] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <div id={id} role="listbox" aria-label="Credit cards" hidden={!open}
        className="absolute -inset-x-[3.25rem] sm:inset-x-0 top-full z-20 mt-2 max-h-[min(40vh,18rem)] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--brufin-line)] bg-[var(--brufin-surface)] p-1.5 shadow-xl dark:shadow-black/40">
        {open && cards.map((card, index) => (
          <div key={card.id} id={`${id}-${index}`} role="option" aria-selected={selected === index}
            onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}
            className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-sm font-semibold sm:px-3 ${
              selected === index ? 'brufin-selected' : 'hover:bg-[var(--brufin-surface-alt)]'
            } ${cursor === index && cursor !== selected ? 'bg-[var(--brufin-surface-alt)] ring-1 ring-inset ring-[var(--brufin-accent-ink)]' : ''}`}>
            <span className="min-w-0 break-words">{card.shortName}</span>
            <span className="shrink-0 text-xs tabular-nums">· {card.last4}</span>
            {selected === index && <Check aria-hidden="true" size={16} className="ml-auto shrink-0" />}
          </div>
        ))}
      </div>
    </div>
  );
}
