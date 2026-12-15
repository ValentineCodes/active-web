import { addDays, startOfDay, subDays } from 'date-fns';

export const ANALYTICS_PERIODS = [
  { key: '7d' as const, label: '7 days' },
  { key: '30d' as const, label: '30 days' },
  { key: '90d' as const, label: '90 days' },
  { key: '1y' as const, label: '1 year' },
];

export type AnalyticsPeriodKey = (typeof ANALYTICS_PERIODS)[number]['key'];

const PERIOD_DAY_LENGTH: Record<AnalyticsPeriodKey, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  '1y': 365,
};

/** Inclusive start, exclusive end (local calendar days, ISO strings for PostgREST). */
export function analyticsPeriodBounds(key: AnalyticsPeriodKey): {
  periodStart: string;
  periodEnd: string;
} {
  const periodEnd = startOfDay(addDays(new Date(), 1));
  const periodStart = startOfDay(subDays(periodEnd, PERIOD_DAY_LENGTH[key]));
  return { periodStart: periodStart.toISOString(), periodEnd: periodEnd.toISOString() };
}