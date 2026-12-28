import { createContext } from 'react';
import { formatDateLabel } from '../utils/dateUtils';

export type Period = { from: string; to: string };
export const Range = createContext<Period | null>(null);
export function inPeriod(date: string, period: Period | null, month: string) {
  return period ? date >= period.from && date <= period.to : month === 'All' || date.startsWith(month);
}
export const periodLabel = (p: Period) => formatDateLabel(p.from) + ' – ' + formatDateLabel(p.to);
export const periodDays = (p: Period) => 1 + (Date.parse(p.to) - Date.parse(p.from)) / 86400000;
