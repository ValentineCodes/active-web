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

export function projectVoteChangeMindConfirmMessage(currentVote: boolean) {
  return currentVote ? 'Do you want to vote no?' : 'Do you want to vote yes?';
}

/** Creator or pool contributor (same gate as responses list); server filters funded weight for voting. */
export function projectViewerMaySeeDecisionsTab(detail: ProjectAssignmentsVisibility) {
  return projectViewerMayViewAssignments(detail);
}