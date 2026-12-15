import { describe, expect, it } from 'vitest';

import { chartAxisMax, chartYTickValues } from './EarningsSpendingChart';

describe('EarningsSpendingChart axis', () => {
  it('rounds data max up to a readable scale', () => {
    expect(chartAxisMax(15_000)).toBe(20_000);
    expect(chartAxisMax(450)).toBe(500);
  });

  it('returns ticks from max down to zero', () => {
    expect(chartYTickValues(20_000)).toEqual([20_000, 15_000, 10_000, 5000, 0]);
  });
});