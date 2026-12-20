import type { PersonProfilePreview } from '@/components/profile/PersonProfileSheet';
import type {
  ProjectAssignmentDetail,
  ProjectAssignmentMilestoneRow,
} from '@/features/projects/project-api';
import {
  findOpenReleasePaymentVoteInList,
  projectReleasePaymentOwnerActions,
  projectVoteEffectiveTallyPassesThreshold,
  projectVoteIsReleasePaymentKind,
  type ProjectVoteDecisionRow,
} from '@/features/projects/project-vote-presentation';
import type { ProjectVoteProposalRow } from '@/features/projects/project-vote-api';

type AssignmentStatus = ProjectAssignmentDetail['status'];

export const PROJECT_RESPONSE_PLACEHOLDER_TITLE = 'Your project response';

export function projectAssignmentDisplayTitle(
  termsTitle: string | null | undefined,
  projectTitle?: string | null,
): string {
  const trimmed = termsTitle?.trim() ?? '';
  if (!trimmed || trimmed === PROJECT_RESPONSE_PLACEHOLDER_TITLE) {
    return projectTitle?.trim() ?? '';
  }
  return trimmed;
}

/** Heading when assignment scope title differs from the project listing title. */
export function projectAssignmentSectionHeading(
  termsTitle: string | null | undefined,
  projectTitle?: string | null,
): string {
  const resolved = projectAssignmentDisplayTitle(termsTitle, projectTitle);
  const project = projectTitle?.trim() ?? '';
  if (!resolved || (project && resolved === project)) return '';
  return resolved;
}

const STATUS_LABELS: Record<AssignmentStatus, string> = {
  offered: 'Offered',
  terms_negotiation: 'Negotiating terms',
  accepted: 'Assigned',
  commenced: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

type BadgeTone = 'neutral' | 'brand' | 'active' | 'danger' | 'warning' | 'info';

export function projectAssignmentStatusBadge(status: AssignmentStatus): {
  label: string;
  tone: BadgeTone;
} {
  const label = STATUS_LABELS[status] ?? status.replaceAll('_', ' ');
  if (status === 'completed') return { label, tone: 'active' };
  if (status === 'commenced') return { label, tone: 'brand' };
  if (status === 'cancelled') return { label, tone: 'danger' };
  if (status === 'accepted') return { label, tone: 'info' };
  return { label, tone: 'neutral' };
}

export function resolveWorkerMaySubmit(
  row: ProjectAssignmentDetail,
  milestones?: ProjectAssignmentMilestoneRow[],
): boolean {
  if (typeof row.worker_may_submit === 'boolean') {
    return row.worker_may_submit;
  }
  if (row.payment_structure === 'milestone' && milestones?.length) {
    return milestones.some(
      (m) => m.status === 'in_progress' || m.status === 'revision_requested',
    );
  }
  return true;
}

export function workerAssignmentAwaitingSubmissionReview(
  row: ProjectAssignmentDetail,
  milestones?: ProjectAssignmentMilestoneRow[],
): boolean {
  if (!row.viewer_is_worker || row.status !== 'commenced' || row.has_open_dispute) {
    return false;
  }
  return !resolveWorkerMaySubmit(row, milestones);
}

/** Project owner (not pool contributors). */
export function viewerIsProjectOwner(input: {
  projectViewerIsCreator?: boolean | null;
  assignmentViewerIsCreator?: boolean | null;
}): boolean {
  return Boolean(input.projectViewerIsCreator ?? input.assignmentViewerIsCreator);
}

/**
 * Resolve the open release-payment vote for this assignment from the Decisions list API
 * (same data path as Assign worker). Falls back to proposal id on the assignment row.
 */
export function resolveAssignmentOpenReleasePaymentVote(
  assignment: Pick<ProjectAssignmentDetail, 'assignment_id' | 'open_release_vote_proposal_id'>,
  openVotes: ProjectVoteDecisionRow[] | null | undefined,
): ProjectVoteDecisionRow | null {
  const byProposalId = findOpenReleasePaymentVoteInList(
    openVotes,
    assignment.open_release_vote_proposal_id,
  );
  if (byProposalId) return byProposalId;

  if (!openVotes?.length) return null;

  const assignmentId = assignment.assignment_id.trim();
  return (
    openVotes.find(
      (vote) =>
        projectVoteIsReleasePaymentKind(vote.kind) &&
        String(vote.assignment_id).trim() === assignmentId,
    ) ?? null
  );
}

export function releasePaymentVoteFromProposalDetail(
  proposal: ProjectVoteProposalRow,
  assignmentId: string,
): ProjectVoteDecisionRow | null {
  if (!projectVoteIsReleasePaymentKind(proposal.kind)) return null;
  if (
    proposal.status !== 'open'
    && proposal.status !== 'passed'
  ) {
    return null;
  }
  if (!proposal.viewer_is_creator) return null;
  if (String(proposal.assignment_id).trim() !== assignmentId.trim()) return null;

  const passesThreshold = projectVoteEffectiveTallyPassesThreshold({
    yes_weight_kobo: proposal.yes_weight_kobo,
    no_weight_kobo: proposal.no_weight_kobo,
  });

  return {
    proposal_id: proposal.proposal_id,
    kind: 'release_payment',
    assignment_id: proposal.assignment_id,
    milestone_id: proposal.milestone_id,
    closes_at: proposal.closes_at,
    worker_display_name: proposal.worker_display_name ?? '',
    compensation_total_kobo: 0,
    message: proposal.submission_note ?? '',
    proposed_delivery_at: '',
    total_weight_kobo: proposal.total_weight_kobo,
    yes_weight_kobo: proposal.yes_weight_kobo,
    no_weight_kobo: proposal.no_weight_kobo,
    viewer_weight_kobo: proposal.viewer_weight_kobo,
    viewer_ballot: proposal.viewer_ballot,
    viewer_may_vote: proposal.viewer_may_vote,
    viewer_is_creator: proposal.viewer_is_creator,
    viewer_is_funded_contributor: proposal.viewer_weight_kobo != null,
    is_passing_threshold: passesThreshold,
    proposal_status: proposal.status === 'passed' ? 'passed' : 'open',
    awaiting_creator_execution:
      proposal.status === 'passed',
  };
}

export function assignmentReleasePaymentOwnerButtons(
  assignment: Pick<ProjectAssignmentDetail, 'assignment_id' | 'open_release_vote_proposal_id'>,
  openVotes: ProjectVoteDecisionRow[] | null | undefined,
  proposalDetail: ProjectVoteProposalRow | null | undefined,
) {
  const fromList = resolveAssignmentOpenReleasePaymentVote(assignment, openVotes);
  const vote =
    fromList ??
    (proposalDetail
      ? releasePaymentVoteFromProposalDetail(proposalDetail, assignment.assignment_id)
      : null);

  return {
    vote,
    actions: projectReleasePaymentOwnerActions(vote),
  };
}

export function personProfileFromProjectAssignment(
  row: Pick<
    ProjectAssignmentDetail,
    | 'worker_id'
    | 'worker_display_name'
    | 'worker_avatar_path'
    | 'worker_rating_average'
    | 'worker_rating_count'
  >,
): PersonProfilePreview {
  return {
    userId: row.worker_id,
    displayName: row.worker_display_name,
    avatarPath: row.worker_avatar_path,
    bio: null,
    ratingAverage: row.worker_rating_average,
    ratingCount: row.worker_rating_count,
    completionPercent: null,
    identityVerified: false,
  };
}