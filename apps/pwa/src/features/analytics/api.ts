'use client';

import { useQuery } from '@tanstack/react-query';

import { useSession } from '@/features/auth/use-session';
import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';

import { analyticsPeriodBounds, type AnalyticsPeriodKey } from './period';
import { parsePersonalAnalyticsSnapshot } from './parse';
import type { PersonalAnalyticsSnapshot } from './types';

export async function fetchMyPersonalAnalytics(
  periodKey: AnalyticsPeriodKey,
): Promise<PersonalAnalyticsSnapshot> {
  const { periodStart, periodEnd } = analyticsPeriodBounds(periodKey);
  const { data, error } = await supabase.rpc('get_my_personal_analytics', {
    p_period_start: periodStart,
    p_period_end: periodEnd,
  });
  if (error) throw error;
  return parsePersonalAnalyticsSnapshot(data);
}

export function useMyAnalytics(periodKey: AnalyticsPeriodKey) {
  const { session } = useSession();
  return useQuery({
    queryKey: queryKeys.myAnalytics(periodKey),
    enabled: Boolean(session),
    queryFn: () => fetchMyPersonalAnalytics(periodKey),
  });
}