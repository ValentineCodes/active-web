import { describe, expect, it } from 'vitest';

import { parsePersonalAnalyticsSnapshot } from './parse';

describe('parsePersonalAnalyticsSnapshot', () => {
  it('maps RPC json into typed snapshot', () => {
    const snapshot = parsePersonalAnalyticsSnapshot({
      financial: {
        earned_kobo: 450000,
        spent_kobo: 500000,
        refund_kobo: 0,
        withdrawn_kobo: 0,
        pending_withdrawal_kobo: 10000,
      },
      financial_series: [{ bucket_date: '2026-12-01', earned_kobo: 450000, spent_kobo: 0 }],
      marketplace: {
        requests_created: 1,
        requests_fulfilled: 1,
        responses_submitted: 2,
        responses_accepted: 1,
        projects_joined: 0,
        projects_completed: 0,
        engagements_completed: 1,
        engagements_unsuccessful: 0,
        completion_rate_percent: null,
      },
      bucket_unit: 'day',
    });

    expect(snapshot.financial.earnedKobo).toBe(450000);
    expect(snapshot.financialSeries).toHaveLength(1);
    expect(snapshot.marketplace.requestsCreated).toBe(1);
    expect(snapshot.bucketUnit).toBe('day');
  });
});