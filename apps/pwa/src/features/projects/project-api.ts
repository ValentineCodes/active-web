import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useHasSession } from '@/features/auth/use-user-id';
import { useSession } from '@/features/auth/use-session';

import { DESCRIPTION_LIMITS, TITLE_LIMITS } from '@/config';
import {
  localDateIso,
  localTimeIso,
  REQUEST_EXPIRY_TIMEZONE,
} from '@/features/requests/request-expiry-core';
import { resolveRequestTagIdsForRpc, type RequestTag } from '@/features/requests/tags';
import { createIdempotencyKey } from '@/lib/idempotency-key';
import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/database.types';

const PROJECT_FUNDING_VISIBILITY_PUBLIC: Database['public']['Enums']['project_funding_visibility'] =
  'public';

export type MyProjectAssignmentRow =
  Database['public']['Functions']['list_my_project_assignments']['Returns'][number];

export type ProjectAssignmentDetail =
  Database['public']['Functions']['get_project_assignment']['Returns'][number];

export type ProjectAssignmentMilestoneRow =
  Database['public']['Functions']['list_project_assignment_milestones']['Returns'][number];

export function useMyEntitlements() {
  return useQuery({
    queryKey: queryKeys.myEntitlements,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_my_entitlements');
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      title: string;
      description: string;
      budgetTotalMajor: number;
      minFundingTargetMajor: number;
      minContributionMajor: number;
      fundingDeadlineDate: Date;
      fundingDeadlineTime?: Date | null;
      tags: RequestTag[];
      attachmentPath?: string | null;
      videoPath?: string | null;
      videoPosterPath?: string | null;
      videoDurationMs?: number | null;
      latitude: number;
      longitude: number;
      locationLabel: string;
      sourceProjectId?: string;
    }) => {
      const trimmedDescription = input.description.trim();
      if (trimmedDescription.length > DESCRIPTION_LIMITS.max) {
        throw new Error('Description is too long.');
      }
      if (
        input.title.trim().length < TITLE_LIMITS.min ||
        input.title.trim().length > TITLE_LIMITS.max
      ) {
        throw new Error('Enter a valid project title.');
      }

      const tagIds = await resolveRequestTagIdsForRpc(
        input.tags.map((tag) => ({ slug: tag.slug })),
      );

      const { data, error } = await supabase.rpc('create_project', {
        p_title: input.title.trim(),
        p_description: trimmedDescription,
        p_budget_total_major: input.budgetTotalMajor,
        p_min_funding_target_major: input.minFundingTargetMajor,
        p_min_contribution_major: input.minContributionMajor,
        p_funding_deadline_local_date: localDateIso(input.fundingDeadlineDate),
        p_funding_timezone: REQUEST_EXPIRY_TIMEZONE,
        p_funding_deadline_local_time: input.fundingDeadlineTime
          ? localTimeIso(input.fundingDeadlineTime)
          : undefined,
        p_funding_visibility: PROJECT_FUNDING_VISIBILITY_PUBLIC,
        p_tag_ids: tagIds,
        p_attachment_path: input.attachmentPath || undefined,
        p_video_path: input.videoPath || undefined,
        p_video_poster_path: input.videoPosterPath || undefined,
        p_video_duration_ms: input.videoDurationMs ?? undefined,
        p_latitude: input.latitude,
        p_longitude: input.longitude,
        p_location_label: input.locationLabel.trim(),
        p_source_project_id: input.sourceProjectId,
      });

      if (error) throw error;
      const projectId = data as string;
      try {
        const detail = await fetchProject(projectId);
        if (detail) {
          queryClient.setQueryData(queryKeys.project(projectId), detail);
        }
      } catch {
        // Detail screen will refetch if prefetch fails.
      }
      return projectId;
    },
    onSuccess: (projectId) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myCreatedProjects });
      void queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenProjectsAll });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myEntitlements });
    },
  });
}

export function useUpdateProject(projectId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: {
      title: string;
      description: string;
      budgetTotalMajor: number;
      minFundingTargetMajor: number;
      minContributionMajor: number;
      fundingDeadlineDate: Date;
      fundingDeadlineTime?: Date | null;
      tags: RequestTag[];
      attachmentPath?: string | null;
      videoPath?: string | null;
      videoPosterPath?: string | null;
      videoDurationMs?: number | null;
      latitude: number;
      longitude: number;
      locationLabel: string;
    }) => {
      const trimmedDescription = input.description.trim();
      if (trimmedDescription.length > DESCRIPTION_LIMITS.max) {
        throw new Error('Description is too long.');
      }
      if (
        input.title.trim().length < TITLE_LIMITS.min ||
        input.title.trim().length > TITLE_LIMITS.max
      ) {
        throw new Error('Enter a valid project title.');
      }

      const tagIds = await resolveRequestTagIdsForRpc(
        input.tags.map((tag) => ({ slug: tag.slug })),
      );

      const { error } = await supabase.rpc('update_project', {
        p_project_id: projectId,
        p_title: input.title.trim(),
        p_description: trimmedDescription,
        p_budget_total_major: input.budgetTotalMajor,
        p_min_funding_target_major: input.minFundingTargetMajor,
        p_min_contribution_major: input.minContributionMajor,
        p_funding_deadline_local_date: localDateIso(input.fundingDeadlineDate),
        p_funding_timezone: REQUEST_EXPIRY_TIMEZONE,
        p_funding_deadline_local_time: input.fundingDeadlineTime
          ? localTimeIso(input.fundingDeadlineTime)
          : undefined,
        p_funding_visibility: PROJECT_FUNDING_VISIBILITY_PUBLIC,
        p_tag_ids: tagIds,
        ...(input.attachmentPath !== undefined
          ? { p_attachment_path: input.attachmentPath ?? '' }
          : {}),
        ...(input.videoPath !== undefined ? { p_video_path: input.videoPath ?? '' } : {}),
        ...(input.videoPosterPath !== undefined
          ? { p_video_poster_path: input.videoPosterPath ?? undefined }
          : {}),
        ...(input.videoDurationMs !== undefined
          ? { p_video_duration_ms: input.videoDurationMs ?? undefined }
          : {}),
        p_latitude: input.latitude,
        p_longitude: input.longitude,
        p_location_label: input.locationLabel.trim(),
      });

      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myCreatedProjects });
      void queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenProjectsAll });
    },
  });
}

export function useCancelProject() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (projectId: string) => {
      const { error } = await supabase.rpc('cancel_project', { p_project_id: projectId });
      if (error) throw error;
    },
    onSuccess: (_void, projectId) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myCreatedProjects });
      void queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenProjectsAll });
      void queryClient.invalidateQueries({ queryKey: queryKeys.browseHomeFeed });
      void queryClient.invalidateQueries({ queryKey: queryKeys.projectResponses(projectId) });
      queryClient.removeQueries({ queryKey: queryKeys.project(projectId) });
    },
  });
}

export function useContributeToProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { projectId: string; amountMajor: number }) => {
      const { data, error } = await supabase.rpc('contribute_to_project', {
        p_project_id: input.projectId,
        p_amount_major: input.amountMajor,
        p_idempotency_key: createIdempotencyKey('project-contrib'),
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (_id, input) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(input.projectId) });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.projectContributions(input.projectId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.projectActivity(input.projectId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenProjectsAll });
    },
  });
}

export function useMyProjectAssignments(options?: { enabled?: boolean }) {
  const hasSession = useHasSession();
  const enabled = hasSession && options?.enabled !== false;
  return useQuery({
    queryKey: queryKeys.myProjectAssignments,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_my_project_assignments', {
        p_limit: 50,
        p_offset: 0,
      });
      if (error) throw error;
      return (data ?? []) as MyProjectAssignmentRow[];
    },
    enabled,
  });
}

export function useProjectAssignments(
  projectId: string | undefined,
  options?: { enabled?: boolean },
) {
  const id = projectId?.trim() ?? '';
  const mayFetch = options?.enabled !== false;
  return useQuery({
    queryKey: queryKeys.projectAssignments(id),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_project_assignments', {
        p_project_id: id,
        p_limit: 50,
        p_offset: 0,
      });
      if (error) throw error;
      return data ?? [];
    },
    enabled: id.length > 0 && mayFetch,
  });
}

export function useProjectResponses(
  projectId: string | undefined,
  options?: { enabled?: boolean },
) {
  const id = projectId?.trim() ?? '';
  const mayFetch = options?.enabled !== false;
  return useQuery({
    queryKey: queryKeys.projectResponses(id),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_project_responses', {
        p_project_id: id,
        p_limit: 50,
        p_offset: 0,
      });
      if (error) throw error;
      return data ?? [];
    },
    enabled: id.length > 0 && mayFetch,
  });
}

export function useProjectContributions(projectId: string | undefined) {
  const id = projectId?.trim() ?? '';
  return useQuery({
    queryKey: queryKeys.projectContributions(id),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_project_contributions', {
        p_project_id: id,
        p_limit: 50,
        p_offset: 0,
      });
      if (error) throw error;
      return data ?? [];
    },
    enabled: id.length > 0,
  });
}

export function useProjectActivity(projectId: string | undefined) {
  const hasSession = useHasSession();
  const id = projectId?.trim() ?? '';
  return useQuery({
    queryKey: queryKeys.projectActivity(id),
    enabled: hasSession && id.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_project_activity', {
        p_project_id: id,
        p_limit: 50,
        p_offset: 0,
      });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useOpenProjectFunding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (projectId: string) => {
      const { error } = await supabase.rpc('open_project_funding', { p_project_id: projectId });
      if (error) throw error;
    },
    onSuccess: (_void, projectId) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myCreatedProjects });
    },
  });
}

export function useStartPremiumTrial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('start_premium_trial');
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.myEntitlements });
    },
  });
}

async function fetchProject(projectId: string) {
  const { data, error } = await supabase.rpc('get_project', { p_project_id: projectId });
  if (error) throw error;
  return data?.[0] ?? null;
}

async function fetchGuestProject(projectId: string) {
  const { data, error } = await supabase.rpc('browse_project', {
    p_project_id: projectId,
  });
  if (error) throw error;
  return data?.[0] ?? null;
}

export function useProject(projectId: string | undefined) {
  const { session, isAuthHydrated } = useSession();
  const id = projectId?.trim() ?? '';
  const guest = isAuthHydrated && !session;
  return useQuery({
    queryKey: guest ? queryKeys.guestProject(id) : queryKeys.project(id),
    queryFn: () => (guest ? fetchGuestProject(id) : fetchProject(id)),
    enabled: id.length > 0 && isAuthHydrated,
  });
}

type MyCreatedProjectRow = {
  project_id: string;
  title: string;
  status: string;
  funding_status: string;
  budget_total_kobo: number;
  contributed_total_kobo: number;
  contributor_count: number;
};

export function useProjectAssignment(assignmentId: string | undefined) {
  const id = assignmentId?.trim() ?? '';
  return useQuery({
    queryKey: queryKeys.projectAssignment(id),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_project_assignment', {
        p_assignment_id: id,
      });
      if (error) throw error;
      return (data?.[0] ?? null) as ProjectAssignmentDetail | null;
    },
    enabled: id.length > 0,
  });
}

export function useProjectAssignmentMilestones(assignmentId: string | undefined) {
  const id = assignmentId?.trim() ?? '';
  return useQuery({
    queryKey: queryKeys.projectAssignmentMilestones(id),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_project_assignment_milestones', {
        p_assignment_id: id,
      });
      if (error) throw error;
      return (data ?? []) as ProjectAssignmentMilestoneRow[];
    },
    enabled: id.length > 0,
  });
}

export function useRateProjectAssignment(
  projectId: string | undefined,
  assignmentId: string | undefined,
) {
  const queryClient = useQueryClient();
  const pid = projectId?.trim() ?? '';
  const aid = assignmentId?.trim() ?? '';

  return useMutation({
    mutationFn: async (input: { stars: number; comment: string | null }) => {
      const { error } = await supabase.rpc('rate_project_assignment', {
        p_assignment_id: aid,
        p_stars: input.stars,
        p_comment: input.comment ?? undefined,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.projectAssignment(aid) });
      if (pid) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.project(pid) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.projectResponses(pid) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.projectAssignments(pid) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.myProjectAssignments });
      }
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      void queryClient.invalidateQueries({ queryKey: ['my-received-ratings'] });
    },
  });
}

export function useApproveProjectAssignmentPayout(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      assignmentId: string;
      milestoneId?: string | null;
      requiresContributorGovernance: boolean;
    }) => {
      if (input.requiresContributorGovernance) {
        const { data, error } = await supabase.rpc('propose_project_vote_release_payment', {
          p_assignment_id: input.assignmentId,
          p_milestone_id: input.milestoneId ?? undefined,
          p_idempotency_key: createIdempotencyKey('project-vote-release'),
        });
        if (error) throw error;
        return { kind: 'vote' as const, proposalId: data };
      }
      const { data, error } = await supabase.rpc('approve_and_payout_project_assignment', {
        p_assignment_id: input.assignmentId,
        p_milestone_id: input.milestoneId ?? undefined,
        p_idempotency_key: createIdempotencyKey('project-assignment-payout'),
      });
      if (error) throw error;
      return { kind: 'direct' as const, proposalId: null, paymentId: data };
    },
    onSuccess: (_paymentId, input) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.projectAssignment(input.assignmentId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.projectAssignmentMilestones(input.assignmentId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.projectAssignments(projectId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.projectResponses(projectId) });
    },
  });
}

export function useStartProjectAssignment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (assignmentId: string) => {
      const { error } = await supabase.rpc('start_project_assignment', {
        p_assignment_id: assignmentId,
      });
      if (error) throw error;
    },
    onSuccess: (_void, assignmentId) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.projectAssignment(assignmentId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myProjectAssignments });
    },
  });
}

export function useSubmitProjectAssignmentWork() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { assignmentId: string; milestoneId?: string; note?: string }) => {
      const { data, error } = await supabase.rpc('submit_project_assignment_work', {
        p_assignment_id: input.assignmentId,
        p_milestone_id: input.milestoneId,
        p_note: input.note,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (_void, input) => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.projectAssignment(input.assignmentId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.projectAssignmentMilestones(input.assignmentId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myProjectAssignments });
    },
  });
}

export function useReportProjectAssignmentProblem(assignmentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { description: string }) => {
      const { data, error } = await supabase.rpc('report_project_assignment_problem', {
        p_assignment_id: assignmentId,
        p_kind: 'completion_issue',
        p_description: input.description,
        p_evidence_paths: [],
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.projectAssignment(assignmentId) });
    },
  });
}

export function useMyCreatedProjects() {
  return useQuery({
    queryKey: queryKeys.myCreatedProjects,
    queryFn: async (): Promise<MyCreatedProjectRow[]> => {
      const { data, error } = await supabase.rpc('list_my_created_projects', {
        p_limit: 50,
        p_offset: 0,
      });
      if (error) throw error;
      return (data ?? []) as MyCreatedProjectRow[];
    },
  });
}
