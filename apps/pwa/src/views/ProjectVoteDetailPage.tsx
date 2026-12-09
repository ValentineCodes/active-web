'use client';

import { differenceInSeconds } from 'date-fns';

import { RequestFlowHeader } from '@/components/request-flow/RequestFlowHeader';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { EmptyState, InlineError, LoadingState } from '@/components/ui/StateView';
import {
  useCastProjectVoteBallot,
  useProjectVoteProposal,
} from '@/features/projects/project-vote-api';
import { formatWhenHome } from '@/lib/format';
import { useRouter } from '@/lib/navigation';
import { useRouteParam } from '@/lib/route-param';
import { toUserMessage } from '@/lib/supabase/errors';
import { showAppToast } from '@/lib/toast';

function voteKindLabel(kind: string) {
  if (kind === 'accept_worker_response') return 'Accept worker response';
  if (kind === 'release_payment') return 'Release payment';
  return 'Project decision';
}

export function ProjectVoteDetailPage() {
  const router = useRouter();
  const projectId = useRouteParam('id');
  const proposalId = useRouteParam('proposalId');
  const proposal = useProjectVoteProposal(proposalId);
  const cast = useCastProjectVoteBallot(projectId, proposalId);

  const row = proposal.data;
  const backTo = `/project/${projectId}`;

  const secondsLeft =
    row?.closes_at && row.status === 'open'
      ? Math.max(0, differenceInSeconds(new Date(row.closes_at), new Date()))
      : 0;

  const total = row?.total_weight_kobo ?? 0;
  const yesWeight = row?.yes_weight_kobo ?? 0;
  const noWeight = row?.no_weight_kobo ?? 0;
  const yesPct = total > 0 ? Math.round((yesWeight / total) * 100) : 0;
  const noPct = total > 0 ? Math.round((noWeight / total) * 100) : 0;

  const voteOpen = row?.status === 'open' && secondsLeft > 0;
  const viewerMayVote = Boolean(row?.viewer_may_vote);

  const submitVote = (vote: boolean) => {
    cast.mutate(vote, {
      onSuccess: () => showAppToast(vote ? 'Vote recorded: yes' : 'Vote recorded: no', 'success'),
      onError: (error) => showAppToast(toUserMessage(error), 'danger'),
    });
  };

  if (proposal.isPending) {
    return (
      <Screen>
        <RequestFlowHeader title="Contributor vote" onBack={() => router.push(backTo)} />
        <LoadingState label="Loading vote…" />
      </Screen>
    );
  }

  if (proposal.isError || !row) {
    return (
      <Screen>
        <RequestFlowHeader title="Contributor vote" onBack={() => router.push(backTo)} />
        <InlineError error={proposal.error ?? new Error('Vote not found')} onRetry={() => void proposal.refetch()} />
      </Screen>
    );
  }

  if (row.project_id !== projectId) {
    return (
      <Screen>
        <RequestFlowHeader title="Contributor vote" onBack={() => router.push(backTo)} />
        <EmptyState title="Vote not found" message="This vote does not belong to this project." />
      </Screen>
    );
  }

  return (
    <Screen className="flex min-h-0 flex-1 flex-col">
      <RequestFlowHeader title="Contributor vote" onBack={() => router.push(backTo)} />
      <div className="flex flex-1 flex-col gap-4 px-5 pb-8 pt-4">
        <h1 className="text-lg font-semibold text-ink">{voteKindLabel(row.kind)}</h1>
        <p className="text-sm text-muted">
          {row.assignment_title
            ? `${row.assignment_title}${row.worker_display_name ? ` · ${row.worker_display_name}` : ''}`
            : 'Project assignment'}
        </p>
        {row.submission_note ? (
          <p className="rounded-2xl bg-surface-muted px-4 py-3 text-sm text-ink">{row.submission_note}</p>
        ) : null}

        <div className="rounded-2xl border border-border bg-surface px-4 py-3 text-sm text-muted">
          <p>Weighted yes: {yesPct}% · Weighted no: {noPct}%</p>
          <p className="mt-1">
            {voteOpen
              ? `Closes ${formatWhenHome(row.closes_at)} (${Math.ceil(secondsLeft / 3600)}h remaining). No vote counts as yes.`
              : row.status === 'open'
                ? `Closed ${formatWhenHome(row.closes_at)}`
                : `Outcome: ${row.status.replaceAll('_', ' ')}`}
          </p>
          {row.viewer_weight_kobo != null && row.viewer_weight_kobo > 0 ? (
            <p className="mt-1">
              Your voting weight:{' '}
              {total > 0 ? Math.round((row.viewer_weight_kobo / total) * 100) : 0}% of pool
            </p>
          ) : null}
        </div>

        {viewerMayVote ? (
          <div className="flex flex-col gap-2">
            <Button
              label={cast.isPending ? 'Saving…' : row.viewer_ballot === true ? 'Voted yes' : 'Vote yes'}
              size="lg"
              corner="2xl"
              disabled={cast.isPending || row.viewer_ballot === true}
              onClick={() => submitVote(true)}
            />
            <Button
              label={cast.isPending ? 'Saving…' : row.viewer_ballot === false ? 'Voted no' : 'Vote no'}
              variant="secondary"
              size="lg"
              corner="2xl"
              disabled={cast.isPending || row.viewer_ballot === false}
              onClick={() => submitVote(false)}
            />
          </div>
        ) : null}

        {!viewerMayVote && voteOpen ? (
          <p className="text-sm text-muted">You can view this vote but are not eligible to cast a ballot.</p>
        ) : null}
      </div>
    </Screen>
  );
}