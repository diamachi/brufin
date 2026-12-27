import { useRef, useState } from 'react';
import { ChevronDown, RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { InvestmentItem } from '../types';
import { formatINR } from '../utils/dateUtils';
import { portfolioTotals, projectGrowth } from '../utils/portfolio';

export function Change({ amount, percent }: { amount: number; percent?: number | null }) {
  return (
    <span className={amount < 0 ? 'text-rose-700 dark:text-rose-300' : amount > 0 ? 'text-[var(--brufin-positive-ink)]' : ''}>
      {amount > 0 ? '+' : ''}{formatINR(amount)}
      {percent != null && ` (${percent.toFixed(1)}%)`}
    </span>
  );
}

function GrowthChart({ points }: { points: ReturnType<typeof projectGrowth>['points'] }) {
  const amounts = points.flatMap(p => [p.value, p.principal]);
  const low = Math.min(...amounts);
  const range = Math.max(...amounts) - low;
  const line = (key: 'value' | 'principal') => points.map((p, i) =>
    `${4 + i * 292 / (points.length - 1)},${range ? 73 - 65 * (p[key] - low) / range : 40}`
  ).join(' ');
  return (
    <svg aria-hidden="true" className="mt-2 h-20 w-full" viewBox="0 0 300 80" preserveAspectRatio="none" fill="none">
      {[8, 40, 73].map(y => <path key={y} d={`M4 ${y}H296`} stroke="var(--brufin-line)" />)}
      <polyline points={line('principal')} stroke="currentColor" strokeDasharray="5 5" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      <polyline points={line('value')} stroke="var(--brufin-accent-ink)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function PortfolioOverview({ investments }: { investments: InvestmentItem[] }) {
  const totals = portfolioTotals(investments);
  const projection = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(investments.length === 0);
  const [custom, setCustom] = useState<string | null>(null);
  const [monthly, setMonthly] = useState('0');
  const [rate, setRate] = useState('8');
  const [years, setYears] = useState(10);
  const start = custom ?? String(totals.current);
  const valid = start !== '' && +start >= 0 && +start <= 1e14 && monthly !== '' && +monthly >= 0 &&
    +monthly <= 1e10 && rate !== '' && +rate >= -100 && +rate <= 100;
  const result = valid ? projectGrowth(+start, +monthly, +rate, years) : null;
  const inputStyle = 'mt-1 block w-full min-w-0 rounded-xl border border-[var(--brufin-line)] bg-[var(--brufin-surface)] px-3 py-2 text-base font-bold text-slate-900 dark:text-[var(--brufin-on-dark)]';
  return (
    <section aria-label="Portfolio overview" className="overflow-hidden rounded-3xl border border-[var(--brufin-line)] bg-[var(--brufin-surface)] text-[0.8125rem] text-slate-600 dark:text-[var(--brufin-muted-on-dark)] shadow-sm">
      <div className="grid md:grid-cols-2">
        <div className="flex min-w-0 flex-col justify-center gap-4 p-5 sm:p-6">
          <div>
            <h2 className="font-semibold uppercase tracking-wider">Current portfolio value</h2>
            <p className="mt-1 break-words text-3xl font-black tracking-tight text-slate-900 dark:text-[var(--brufin-on-dark)] sm:text-4xl">{formatINR(totals.current)}</p>
          </div>
          <dl className="flex flex-wrap gap-x-8 gap-y-2 border-t border-[var(--brufin-line)] pt-3">
            <div><dt>Invested</dt><dd className="mt-1 text-sm font-bold">{formatINR(totals.invested)}</dd></div>
            <div><dt>Gain / loss</dt><dd className="mt-1 text-sm font-bold"><Change amount={totals.change} percent={totals.percent} /></dd></div>
          </dl>
          <p>{investments.length ? 'Values are updated manually.' : 'Add a holding below or try a custom estimate.'}</p>
        </div>
        <div ref={projection} className="min-w-0 scroll-mt-20 bg-[var(--brufin-surface-alt)] px-5 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs">
            <h3 className="font-semibold">{custom !== null ? 'Custom estimate' : 'Estimate'} in {years} {years === 1 ? 'year' : 'years'}</h3>
            <button type="button" aria-expanded={expanded} aria-controls="growth-settings" onClick={() => {
                setExpanded(!expanded);
                if (!expanded && window.matchMedia('(max-width: 767px)').matches) {
                  requestAnimationFrame(() => projection.current?.scrollIntoView({ block: 'start' }));
                }
              }}
              className="flex min-h-10 items-center gap-1.5 font-bold text-[var(--brufin-accent-ink)]">
              <SlidersHorizontal size={15} />{expanded ? 'Hide inputs' : 'Estimate returns'}<ChevronDown size={14} className={expanded ? 'rotate-180' : ''} />
            </button>
          </div>
          {result ? <>
            <p className="break-words text-2xl font-black text-[var(--brufin-accent-ink)]">{formatINR(result.future)}</p>
            <p className="mt-1">Assuming {+rate}% a year · {formatINR(+monthly)} per month</p>
            <GrowthChart points={result.points} />
            <div className="flex flex-wrap justify-between gap-2">
              <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed" />Start + deposits</span>
              <span className="flex items-center gap-1.5 text-[var(--brufin-accent-ink)]"><span className="w-4 border-t-2" />Projected value</span>
            </div>
          </> : <p role="alert">Enter non-negative amounts and an annual return between −100% and 100%.</p>}
        </div>
      </div>
      <div id="growth-settings" hidden={!expanded} className="space-y-4 border-t border-[var(--brufin-line)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold">{custom === null ? 'Starting from your current portfolio' : 'Using a custom starting amount'}</h3>
          <button type="button" className="flex min-h-9 items-center gap-1.5 font-bold text-[var(--brufin-accent-ink)]"
            onClick={() => { setCustom(null); setRate('8'); setMonthly('0'); setYears(10); }}>
            <RotateCcw size={14} />Reset to portfolio
          </button>
        </div>
        <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-4">
          <label>Starting value (₹)<input className={inputStyle} type="number" min="0" max="100000000000000" step="0.01" value={start} onChange={e => setCustom(e.target.value)} /></label>
          <label>Monthly SIP (₹)<input className={inputStyle} type="number" min="0" max="10000000000" step="0.01" value={monthly} onChange={e => setMonthly(e.target.value)} /></label>
          <label>Annual return (%)<input className={inputStyle} type="number" min="-100" max="100" step="0.1" value={rate} onChange={e => setRate(e.target.value)} /></label>
          <label>Term · {years} {years === 1 ? 'year' : 'years'}<input type="range" min="1" max="40" value={years} className="block h-11 w-full" onChange={e => setYears(+e.target.value)} /></label>
        </div>
        {result && <p aria-live="polite" className="text-sm">Starting value and deposits <strong>{formatINR(result.principal)}</strong> · Estimated growth <strong><Change amount={result.growth} /></strong></p>}
        <p className="leading-relaxed">For SIP only, start at ₹0. Assumes a constant effective annual return with deposits at the start of each month, before fees and taxes. Your holdings stay unchanged.</p>
      </div>
    </section>
  );
}
