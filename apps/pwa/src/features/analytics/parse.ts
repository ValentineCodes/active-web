import { parseKobo } from '@/features/wallet/kobo';

import type {
  PersonalAnalyticsFinancial,
  PersonalAnalyticsMarketplace,
  PersonalAnalyticsSeriesPoint,
  PersonalAnalyticsSnapshot,
} from './types';

function parseKoboField(value: unknown, label: string): number {
  try {
    return parseKobo(value);
  } catch {
    throw new Error(`invalid ${label} in analytics response`);
  }
}

function parseFinancial(value: unknown): PersonalAnalyticsFinancial {
  if (!value || typeof value !== 'object') throw new Error('invalid financial in analytics response');
  const row = value as Record<string, unknown>;
  return {
    earnedKobo: parseKoboField(row.earned_kobo, 'earned_kobo'),
    spentKobo: parseKoboField(row.spent_kobo, 'spent_kobo'),
    refundKobo: parseKoboField(row.refund_kobo, 'refund_kobo'),
    withdrawnKobo: parseKoboField(row.withdrawn_kobo, 'withdrawn_kobo'),
    pendingWithdrawalKobo: parseKoboField(row.pending_withdrawal_kobo, 'pending_withdrawal_kobo'),
  };
}

function parseSeries(value: unknown): PersonalAnalyticsSeriesPoint[] {
  if (!Array.isArray(value)) throw new Error('invalid financial_series in analytics response');
  return value.map((item, index) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`invalid financial_series[${index}]`);
    }
    const row = item as Record<string, unknown>;
    if (typeof row.bucket_date !== 'string') {
      throw new Error(`invalid bucket_date at financial_series[${index}]`);
    }
    return {
      bucketDate: row.bucket_date,
      earnedKobo: parseKoboField(row.earned_kobo, `financial_series[${index}].earned_kobo`),
      spentKobo: parseKoboField(row.spent_kobo, `financial_series[${index}].spent_kobo`),
    };
  });
}

function parseCount(value: unknown, label: string): number {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isInteger(parsed)) return parsed;
  }
  throw new Error(`invalid ${label} in analytics response`);
}

function parseCompletionRate(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  throw new Error('invalid completion_rate_percent in analytics response');
}

function parseMarketplace(value: unknown): PersonalAnalyticsMarketplace {
  if (!value || typeof value !== 'object') throw new Error('invalid marketplace in analytics response');
  const row = value as Record<string, unknown>;
  return {
    requestsCreated: parseCount(row.requests_created, 'requests_created'),
    requestsFulfilled: parseCount(row.requests_fulfilled, 'requests_fulfilled'),
    responsesSubmitted: parseCount(row.responses_submitted, 'responses_submitted'),
    responsesAccepted: parseCount(row.responses_accepted, 'responses_accepted'),
    projectsJoined: parseCount(row.projects_joined, 'projects_joined'),
    projectsCompleted: parseCount(row.projects_completed, 'projects_completed'),
    engagementsCompleted: parseCount(row.engagements_completed, 'engagements_completed'),
    engagementsUnsuccessful: parseCount(row.engagements_unsuccessful, 'engagements_unsuccessful'),
    completionRatePercent: parseCompletionRate(row.completion_rate_percent),
  };
}

export function parsePersonalAnalyticsSnapshot(value: unknown): PersonalAnalyticsSnapshot {
  if (!value || typeof value !== 'object') throw new Error('invalid analytics response');
  const row = value as Record<string, unknown>;
  const bucketUnit = row.bucket_unit;
  if (bucketUnit !== 'day' && bucketUnit !== 'week') {
    throw new Error('invalid bucket_unit in analytics response');
  }
  return {
    financial: parseFinancial(row.financial),
    financialSeries: parseSeries(row.financial_series),
    marketplace: parseMarketplace(row.marketplace),
    bucketUnit,
  };
}