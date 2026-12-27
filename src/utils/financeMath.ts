import type { CreditCard } from '../types';

// Spread any remainder over the first instalments so a schedule totals exactly to the paise.
export function instalment(total: number, months: number, index: number): number {
  const paise = Math.round(total * 100);
  return (Math.floor(paise / months) + (index < paise % months ? 1 : 0)) / 100;
}

// Monthly interest accrues before each payment. Only the outstanding balance is paid at maturity.
export function loanPayoff(principal: number, monthlyRate: number, payment: number) {
  if (monthlyRate < 0 || principal <= 0 || payment <= principal * monthlyRate) return null;
  if (monthlyRate === 0) return { months: Math.ceil(principal / payment), interest: 0 };
  const periods = -Math.log1p(-principal * monthlyRate / payment) / Math.log1p(monthlyRate);
  if (!Number.isFinite(periods)) return null;
  const months = Math.max(1, Math.ceil(periods - 1e-9));
  const lastPayment = payment * -Math.expm1((months - 1 - periods) * Math.log1p(monthlyRate))
    * (1 + monthlyRate) / monthlyRate;
  return { months, interest: Math.max(0, (months - 1) * payment + lastPayment - principal) };
}

export function cardForPayment(cards: CreditCard[], paymentMode: string) {
  const mode = paymentMode.trim().toLowerCase().replace(/^(credit card\s*-|cc:)\s*/, '');
  return cards.find(card => card.shortName.trim().toLowerCase() === mode)
    ?? cards.find(card => card.name.toLowerCase() === paymentMode.trim().toLowerCase() ||
      card.previousNames?.some(name => name.toLowerCase() === mode) ||
      (card.shortName === 'Federal Scapia' && mode === 'scapia'));
}
