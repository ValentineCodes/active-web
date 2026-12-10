import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  MarketplaceContentReportReason,
  MarketplaceContentSubjectType,
} from '@/features/social/map-marketplace-report-reason';
import { supabase } from '@/lib/supabase/client';
import { queryKeys } from '@/lib/query/keys';

export type BlockedUserRow = {
  user_id: string;
  display_name: string | null;
  avatar_path: string | null;
  blocked_at: string;
};

function invalidateBrowseQueries(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenAll });
  void queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenProjectsAll });
  void queryClient.invalidateQueries({ queryKey: queryKeys.browseNearbyAll });
  void queryClient.invalidateQueries({ queryKey: queryKeys.requestSearchAll });
  void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'search-discover' });
}

export function useReportMarketplaceContent() {
  return useMutation({
    mutationFn: async (input: {
      subjectType: MarketplaceContentSubjectType;
      subjectId: string;
      reason: MarketplaceContentReportReason;
      description?: string;
    }) => {
      const { data, error } = await supabase.rpc('report_marketplace_content', {
        p_subject_type: input.subjectType,
        p_subject_id: input.subjectId,
        p_reason: input.reason,
        p_description: input.description ?? '',
      });
      if (error) throw error;
      return data as string;
    },
  });
}

export function useBlockUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (blockedId: string) => {
      const { error } = await supabase.rpc('block_user', { p_blocked_id: blockedId });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidateBrowseQueries(queryClient);
      void queryClient.invalidateQueries({ queryKey: queryKeys.blockedUsers });
    },
  });
}

export function useUnblockUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (blockedId: string) => {
      const { error } = await supabase.rpc('unblock_user', { p_blocked_id: blockedId });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.blockedUsers });
    },
  });
}

export function useBlockedUsers() {
  return useQuery({
    queryKey: queryKeys.blockedUsers,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_my_blocked_users');
      if (error) throw error;
      return (data ?? []) as BlockedUserRow[];
    },
  });
}