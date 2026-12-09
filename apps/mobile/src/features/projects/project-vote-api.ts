import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { createIdempotencyKey } from '@/lib/idempotency-key';
import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/database.types';
import type { RpcRow } from '@/lib/supabase/types';

type Functions = Database['public']['Functions'];
export type ProjectVoteProposalRow = RpcRow<Functions['get_project_vote_proposal']['Returns']>;

function invalidateVoteQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  projectId: string,
  assignmentId?: string,
) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.projectOpenVotes(projectId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.projectResponses(projectId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
  void queryClient.invalidateQueries({ queryKey: queryKeys.projectAssignments(projectId) });
  if (assignmentId) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.projectAssignment(assignmentId) });
  }
  void queryClient.invalidateQueries({ queryKey: queryKeys.notificationInbox });
}

export function useProjectVoteProposal(proposalId: string | undefined) {
  const id = proposalId?.trim() ?? '';
  return useQuery({
    queryKey: queryKeys.projectVoteProposal(id),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_project_vote_proposal', {
        p_proposal_id: id,
      });
      if (error) throw error;
      const row = data?.[0];
      if (!row) throw new Error('Vote not found');
      return row as ProjectVoteProposalRow;
    },
    enabled: id.length > 0,
  });
}

export function useCastProjectVoteBallot(projectId: string, proposalId: string) {
  const queryClient = useQueryClient();
  const pid = projectId.trim();
  const vid = proposalId.trim();
  return useMutation({
    mutationFn: async (vote: boolean) => {
      const { error } = await supabase.rpc('cast_project_vote_ballot', {
        p_proposal_id: vid,
        p_vote: vote,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.projectVoteProposal(vid) });
      invalidateVoteQueries(queryClient, pid);
    },
  });
}

export function useProposeProjectVoteReleasePayment(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { assignmentId: string; milestoneId?: string | null }) => {
      const { data, error } = await supabase.rpc('propose_project_vote_release_payment', {
        p_assignment_id: input.assignmentId,
        p_milestone_id: input.milestoneId ?? undefined,
        p_idempotency_key: createIdempotencyKey('project-vote-release'),
      });
      if (error) throw error;
      return data as string | null;
    },
    onSuccess: (_proposalId, input) => {
      invalidateVoteQueries(queryClient, projectId, input.assignmentId);
    },
  });
}