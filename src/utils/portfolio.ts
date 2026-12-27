import type { InvestmentItem } from '../types';

export function holdingValue(item: InvestmentItem) {
  return Number.isFinite(item.currentValue) ? item.currentValue : item.investedAmount;
}

export function portfolioTotals(items: InvestmentItem[]) {
  const invested = items.reduce((sum, item) => sum + Math.round(item.investedAmount * 100), 0);
  const current = items.reduce((sum, item) => sum + Math.round(holdingValue(item) * 100), 0);
  return {
    invested: invested / 100,
    current: current / 100,
    change: (current - invested) / 100,
    percent: invested > 0 ? 100 * (current - invested) / invested : null,
  };
}

// Use one effective annual return for both the initial amount and month-start deposits.
export function projectGrowth(start: number, monthly: number, annualRate: number, years: number) {
  const factor = Math.pow(1 + annualRate / 100, 1 / 12);
  let value = start;
  const points = [{ value: start, principal: start }];
  for (let year = 1; year <= years; year++) {
    for (let month = 0; month < 12; month++) value = (value + monthly) * factor;
    points.push({ value, principal: start + monthly * year * 12 });
  }
  const future = Math.round(value);
  const principal = Math.round(start + monthly * years * 12);
  return { points, future, principal, growth: future - principal };
}
