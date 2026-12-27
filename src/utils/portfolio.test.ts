import { describe, expect, it } from 'vitest';
import { portfolioTotals, projectGrowth } from './portfolio';

const holding = { id: 'fund', type: 'mutual_fund', name: 'Test', investedAmount: 100, currentValue: 125, lastUpdated: '2026-12-01' } as const;

describe('portfolio values', () => {
  it('counts a complete loss and calculates the total change from cost', () => {
    expect(portfolioTotals([holding, { ...holding, id: 'b', currentValue: 0 }]))
      .toEqual({ invested: 200, current: 125, change: -75, percent: -37.5 });
  });

  it('handles missing legacy valuations and avoids a percentage without a cost basis', () => {
    expect(portfolioTotals([{ ...holding, currentValue: undefined }]).current).toBe(100);
    expect(portfolioTotals([]).percent).toBeNull();
  });
});

describe('growth estimates', () => {
  it('compounds the starting value at the effective annual rate', () => {
    expect(projectGrowth(10000, 0, 10, 2)).toMatchObject({ future: 12100, growth: 2100 });
    expect(projectGrowth(10000, 0, -10, 2)).toMatchObject({ future: 8100, growth: -1900 });
  });

  it('keeps deposits separate at zero return', () => {
    expect(projectGrowth(500, 1000, 0, 3)).toMatchObject({ future: 36500, principal: 36500, growth: 0 });
  });

  it('compounds each month-start deposit including the last one', () => {
    const rate = (1.01 ** 12 - 1) * 100;
    const sip = projectGrowth(0, 1000, rate, 1);
    expect(sip.future).toBe(12809);
    expect(projectGrowth(10000, 1000, rate, 1).points[1].value).toBeCloseTo(10000 * 1.01 ** 12 + sip.points[1].value);
  });
});
