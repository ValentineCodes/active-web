'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/database.types';
import type { RpcRow } from '@/lib/supabase/types';

type Functions = Database['public']['Functions'];
export type ProjectRefundContributionRow = RpcRow<
  Functions['list_project_refund_contributions']['Returns']
>;

export function useProjectRefundContributions(projectId: string | undefined) {
  const id = projectId?.trim() ?? '';
  return useQuery({
    queryKey: queryKeys.projectRefunds(id),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_project_refund_contributions', {
        p_project_id: id,
      });
      if (error) throw error;
      return (data ?? []) as ProjectRefundContributionRow[];
    },
    enabled: id.length > 0,
  });
}

export function useClaimProjectContributionRefund(projectId: string) {
  const queryClient = useQueryClient();
  const pid = projectId.trim();
  return useMutation({
    mutationFn: async (contributionId: string) => {
      const { error } = await supabase.rpc('claim_project_contribution_refund', {
        p_contribution_id: contributionId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.projectRefunds(pid) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(pid) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallet });
    },
  });
}