'use client';

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { useHasSession } from '@/features/auth/use-user-id';
import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/database.types';

type Enums = Database['public']['Enums'];

export type ProjectPerson = {
  user_id: string;
  name: string;
  avatar_path: string | null;
  bio?: string | null;
  rating_average?: number | null;
  rating_count?: number | null;
};

export type FundingDecision = {
  id: string;
  kind: Enums['project_obligation_kind'];
  status: Enums['project_obligation_status'];
  assignment_id: string | null;
  worker: ProjectPerson | null;
  target: ProjectPerson | null;
  reason: string | null;
  amount_kobo: number;
  committed_kobo: number;
  deadline_at: string | null;
  accept_by_at: string | null;
  created_at: string;
  participants: (ProjectPerson & {
    amount_kobo: number;
    status: Enums['project_commitment_status'];
    at: string;
  })[];
  my_commitment_kobo: number;
  may_commit: boolean;
  may_accept: boolean;
  may_cancel: boolean;
};

export type PaymentDecision = {
  id: string;
  status: Enums['project_payment_decision_status'];
  assignment_id: string;
  worker: ProjectPerson | null;
  submission: {
    note: string | null;
    submitted_at: string;
    /** Where the full submission sits in the team chat. */
    message_id: string | null;
    conversation_id: string | null;
  } | null;
  total_kobo: number;
  closes_at: string;
  resolved_at: string | null;
  votes: (ProjectPerson & { vote: boolean | null })[];
  may_vote: boolean;
  my_vote: boolean | null;
  /** Set once approved; the payment then waits for someone to release it. */
  ready_at: string | null;
  contributors_may_release_at: string | null;
  may_release: boolean;
};

export type ProjectDecisions = {
  viewer_id: string;
  viewer_is_creator: boolean;
  project_status: Enums['project_status'];
  min_contribution_kobo: number;
  funding: FundingDecision[];
  payments: PaymentDecision[];
};

export type ProjectFinances = {
  budget_kobo: number;
  contributed_kobo: number;
  reserved_kobo: number;
  secured_kobo: number;
  paid_out_kobo: number;
  fees_kobo: number;
  refunded_kobo: number;
  obligations: {
    id: string;
    kind: Enums['project_obligation_kind'];
    status: Enums['project_obligation_status'];
    amount_kobo: number;
    committed_kobo: number;
    assignment_status: Enums['project_assignment_status'] | null;
    subject: ProjectPerson | null;
    created_at: string;
    contributions: (ProjectPerson & {
      id: string;
      amount_kobo: number;
      status: Enums['project_commitment_status'];
      at: string;
    })[];
  }[];
  transactions: {
    id: string;
    type: Enums['wallet_transaction_type'];
    description: string | null;
    created_at: string;
    name: string | null;
    amount_kobo: number;
  }[];
};

export type ProjectContributor = ProjectPerson & {
  is_creator: boolean;
  status: Enums['project_contributor_status'] | 'invited' | 'pending';
  joined_at: string | null;
  removed_at: string | null;
  total_kobo: number;
  secured_kobo: number;
  reserved_kobo: number;
  paid_kobo: number;
  refunded_kobo: number;
  obligations: {
    obligation_id: string;
    kind: Enums['project_obligation_kind'];
    label: string | null;
    amount_kobo: number;
    status: Enums['project_commitment_status'];
    at: string;
  }[];
  votes: {
    worker: string | null;
    vote: boolean | null;
    status: Enums['project_payment_decision_status'];
    at: string;
  }[];
  history: { summary: string; type: string; at: string }[];
  transactions: {
    id: string;
    type: Enums['wallet_transaction_type'];
    description: string | null;
    at: string;
    amount_kobo: number;
  }[];
};

export type RemovalPreview = {
  required_kobo: number;
  paid_kobo: number;
  reserved_kobo: number;
  lines: { assignment_id: string; worker_name: string; amount_kobo: number }[];
  blockers: string[];
};

export type FundingWindowHours = 48 | 72 | 168;

export const FUNDING_WINDOW_OPTIONS: { value: FundingWindowHours; label: string }[] = [
  { value: 48, label: '48 hours' },
  { value: 72, label: '3 days' },
  { value: 168, label: '7 days' },
];

/** Money and governance changes touch most project views, so refresh them together. */
export function invalidateProject(queryClient: QueryClient, projectId: string) {
  for (const queryKey of [
    queryKeys.project(projectId),
    queryKeys.projectDecisions(projectId),
    queryKeys.projectFinances(projectId),
    queryKeys.projectContributors(projectId),
    queryKeys.projectResponses(projectId),
    queryKeys.projectAssignments(projectId),
    queryKeys.projectActivity(projectId),
    queryKeys.myProjectCommitments,
    queryKeys.myProjectAssignments,
    queryKeys.myCreatedProjects,
    queryKeys.wallet,
    queryKeys.walletActivity,
    queryKeys.browseOpenProjectsAll,
    ['project-assignment'] as const,
  ]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

function useProjectJson<T>(
  queryKey: readonly unknown[],
  projectId: string,
  fn: 'get_project_decisions' | 'get_project_finances' | 'get_project_contributors',
  enabled: boolean,
) {
  const hasSession = useHasSession();
  return useQuery({
    queryKey,
    enabled: hasSession && enabled && projectId.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc(fn, { p_project_id: projectId });
      if (error) throw error;
      return data as unknown as T;
    },
  });
}

export function useProjectDecisions(projectId: string, enabled = true) {
  return useProjectJson<ProjectDecisions>(
    queryKeys.projectDecisions(projectId),
    projectId,
    'get_project_decisions',
    enabled,
  );
}

export function useProjectFinances(projectId: string, enabled = true) {
  return useProjectJson<ProjectFinances>(
    queryKeys.projectFinances(projectId),
    projectId,
    'get_project_finances',
    enabled,
  );
}

export function useProjectContributors(projectId: string, enabled = true) {
  return useProjectJson<ProjectContributor[]>(
    queryKeys.projectContributors(projectId),
    projectId,
    'get_project_contributors',
    enabled,
  );
}

export function useMyProjectCommitments(enabled = true) {
  const hasSession = useHasSession();
  return useQuery({
    queryKey: queryKeys.myProjectCommitments,
    enabled: hasSession && enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_my_project_commitments');
      if (error) throw error;
      return (data ?? []) as Database['public']['Functions']['list_my_project_commitments']['Returns'];
    },
  });
}

function useProjectAction<TInput>(
  projectId: string,
  run: (input: TInput) => PromiseLike<{ error: Error | null; data?: unknown }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: TInput) => {
      const { data, error } = await run(input);
      if (error) throw error;
      return data;
    },
    // Refresh on failure too: the usual cause is that someone else changed the state.
    onSettled: () => invalidateProject(queryClient, projectId),
  });
}

export function useSetProjectCommitment(projectId: string) {
  return useProjectAction(projectId, (input: { obligationId: string; amountMajor: number }) =>
    supabase.rpc('set_project_commitment', {
      p_obligation_id: input.obligationId,
      p_amount_major: input.amountMajor,
    }),
  );
}

export function useCancelFundingDecision(projectId: string) {
  return useProjectAction(projectId, (obligationId: string) =>
    supabase.rpc('cancel_project_funding_decision', { p_obligation_id: obligationId }),
  );
}

export function useOpenWorkerFunding(projectId: string) {
  return useProjectAction(
    projectId,
    (input: { assignmentId: string; windowHours: FundingWindowHours }) =>
      supabase.rpc('open_project_worker_funding', {
        p_assignment_id: input.assignmentId,
        p_window_hours: input.windowHours,
      }),
  );
}

export function useFundAndAcceptWorker(projectId: string) {
  return useProjectAction(projectId, (assignmentId: string) =>
    supabase.rpc('fund_and_accept_project_worker', { p_assignment_id: assignmentId }),
  );
}

export function useAcceptFundedWorker(projectId: string) {
  return useProjectAction(projectId, (assignmentId: string) =>
    supabase.rpc('accept_project_worker_response', { p_assignment_id: assignmentId }),
  );
}

export function useOpenPaymentVote(projectId: string) {
  return useProjectAction(projectId, (submissionId: string) =>
    supabase.rpc('open_project_payment_vote', { p_submission_id: submissionId }),
  );
}

export function useCastPaymentVote(projectId: string) {
  return useProjectAction(projectId, (input: { decisionId: string; vote: boolean }) =>
    supabase.rpc('cast_project_payment_vote', {
      p_decision_id: input.decisionId,
      p_vote: input.vote,
    }),
  );
}

export function useReleasePayment(projectId: string) {
  return useProjectAction(projectId, (decisionId: string) =>
    supabase.rpc('release_project_payment_decision', { p_decision_id: decisionId }),
  );
}

export function useRequestProjectChanges(projectId: string) {
  return useProjectAction(projectId, (input: { submissionId: string; note: string }) =>
    supabase.rpc('request_project_assignment_revision', {
      p_submission_id: input.submissionId,
      p_note: input.note,
    }),
  );
}

export function usePreviewContributorRemoval(projectId: string, userId: string | null) {
  return useQuery({
    queryKey: ['project-removal-preview', projectId, userId],
    enabled: Boolean(userId),
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('preview_project_contributor_removal', {
        p_project_id: projectId,
        p_user_id: userId!,
      });
      if (error) throw error;
      return data as unknown as RemovalPreview;
    },
  });
}

export function useStartContributorRemoval(projectId: string) {
  return useProjectAction(
    projectId,
    (input: {
      userId: string;
      reason: string;
      mode: 'creator' | 'funding';
      expectedKobo: number;
      windowHours: FundingWindowHours;
    }) =>
      supabase.rpc('start_project_contributor_removal', {
        p_project_id: projectId,
        p_user_id: input.userId,
        p_reason: input.reason,
        p_mode: input.mode,
        p_expected_kobo: input.expectedKobo,
        p_window_hours: input.windowHours,
      }),
  );
}

export function useUnblockContributor(projectId: string) {
  return useProjectAction(projectId, (userId: string) =>
    supabase.rpc('unblock_project_contributor', { p_project_id: projectId, p_user_id: userId }),
  );
}

export function useProjectClosureBlockers(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['project-closure-blockers', projectId],
    enabled,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_project_closure_blockers', {
        p_project_id: projectId,
      });
      if (error) throw error;
      return (data ?? []) as string[];
    },
  });
}

export function useCloseProject(projectId: string) {
  return useProjectAction(projectId, () =>
    supabase.rpc('close_project', { p_project_id: projectId }),
  );
}
