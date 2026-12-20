import type { Database } from '@/lib/supabase/database.types';
import type { RpcRow } from '@/lib/supabase/types';

import {
  projectViewerMayViewAssignments,
  type ProjectAssignmentsVisibility,
} from '@/features/projects/project-assignments-visibility';

type Functions = Database['public']['Functions'];
export type ProjectVoteDecisionRow = RpcRow<Functions['list_open_project_vote_proposals']['Returns']>;

function voteKobo(value: unknown): number {
  if (value == null) return 0;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function projectVoteDecisionKindLabel(kind: ProjectVoteDecisionRow['kind']) {
  if (kind === 'accept_worker_response') return 'Approve worker';
  if (kind === 'release_payment') return 'Approve payment';
  return 'Project decision';
}

export function projectVoteDecisionKindBadgeTone(
  kind: ProjectVoteDecisionRow['kind'],
): 'neutral' | 'active' | 'warning' {
  if (kind === 'release_payment') return 'warning';
  if (kind === 'accept_worker_response') return 'active';
  return 'neutral';
}

export function projectVoteDecisionAmountMajor(compensationTotalKobo: unknown) {
  return voteKobo(compensationTotalKobo) / 100;
}

/** Percent of cast ballot weight only (open votes must not use effective tally / pool total). */
export function projectVoteWeightPercents(yesKobo: unknown, noKobo: unknown) {
  const yes = voteKobo(yesKobo);
  const no = voteKobo(noKobo);
  const cast = yes + no;
  if (cast <= 0) {
    return { yesPct: 0, noPct: 0, hasCastVotes: false as const, yesKobo: yes, noKobo: no };
  }
  const yesPct = Math.round((yes / cast) * 100);
  const noPct = Math.round((no / cast) * 100);
  return { yesPct, noPct, hasCastVotes: true as const, yesKobo: yes, noKobo: no };
}

export function projectVoteCastStatusLine(ballot: boolean | null | undefined) {
  if (ballot === true) return 'You voted yes.';
  if (ballot === false) return 'You voted no.';
  return null;
}

export function projectVoteBallotLabel(vote: boolean) {
  return vote ? 'Yes' : 'No';
}

export function projectVoteConfirmTitle() {
  return 'Confirm your vote';
}

/** Creator or pool contributor (same gate as responses list); server filters funded weight for voting. */
export function projectViewerMaySeeDecisionsTab(detail: ProjectAssignmentsVisibility) {
  return projectViewerMayViewAssignments(detail);
}

export function projectVoteIsReleasePaymentKind(
  kind: string | null | undefined,
): kind is 'release_payment' {
  return kind === 'release_payment';
}

function proposalIdsEqual(a: string | null | undefined, b: string | null | undefined) {
  if (!a || !b) return false;
  return a.trim() === b.trim();
}

/** Open release-payment row from Decisions list API (same source as Assign worker). */
export function findOpenReleasePaymentVoteInList(
  votes: ProjectVoteDecisionRow[] | null | undefined,
  proposalId: string | null | undefined,
): ProjectVoteDecisionRow | null {
  if (!proposalId || !votes?.length) return null;
  return (
    votes.find(
      (vote) =>
        projectVoteIsReleasePaymentKind(vote.kind) &&
        proposalIdsEqual(vote.proposal_id, proposalId),
    ) ?? null
  );
}

/** Cast-ballot pass preview (abstentions do not count as yes). */
export function projectVoteEffectiveTallyPassesThreshold(input: {
  is_passing_threshold?: boolean | null;
  yes_weight_kobo?: unknown;
  no_weight_kobo?: unknown;
}): boolean {
  if (input.is_passing_threshold != null) return Boolean(input.is_passing_threshold);
  return voteKobo(input.yes_weight_kobo) >= voteKobo(input.no_weight_kobo);
}

/** Project owner actions on open release-payment votes (same gates as Assign worker on Decisions). */
export function projectReleasePaymentOwnerActions(
  vote:
    | Pick<
        ProjectVoteDecisionRow,
        | 'kind'
        | 'proposal_status'
        | 'awaiting_creator_execution'
        | 'is_passing_threshold'
        | 'yes_weight_kobo'
        | 'no_weight_kobo'
        | 'viewer_is_creator'
      >
    | null
    | undefined,
): {
  showReleasePayment: boolean;
  showDeclinePayment: boolean;
  passesThreshold: boolean;
} {
  const ownerVote =
    vote && projectVoteIsReleasePaymentKind(vote.kind) && vote.viewer_is_creator === true;
  if (!ownerVote) {
    return { showReleasePayment: false, showDeclinePayment: false, passesThreshold: false };
  }
  const passesThreshold =
    vote.is_passing_threshold != null
      ? Boolean(vote.is_passing_threshold)
      : projectVoteEffectiveTallyPassesThreshold(vote);
  const voteOpen = vote.proposal_status === 'open';
  const voteFailed = vote.proposal_status === 'failed';
  return {
    passesThreshold,
    showReleasePayment: Boolean(vote.awaiting_creator_execution),
    showDeclinePayment: voteFailed || (voteOpen && !passesThreshold),
  };
}