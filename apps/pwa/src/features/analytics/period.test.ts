import { describe, expect, it } from 'vitest';

import { analyticsPeriodBounds } from './period';

describe('analyticsPeriodBounds', () => {
  it('returns exclusive end after inclusive start', () => {
    const { periodStart, periodEnd } = analyticsPeriodBounds('7d');
    expect(new Date(periodEnd).getTime()).toBeGreaterThan(new Date(periodStart).getTime());
  });
});