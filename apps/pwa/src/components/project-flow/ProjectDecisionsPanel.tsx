'use client';

import { useState } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { MARKET } from '@/config';
import {
  useCastProjectVoteBallot,
  useFinalizePassingProjectVoteProposal,
  useRejectSubmissionForFailingOpenReleaseVote,
  useRejectWorkerForFailingOpenVote,
} from '@/features/projects/project-vote-api';
import {
  projectVoteCastStatusLine,
  projectVoteChangeMindConfirmMessage,
  projectVoteDecisionAmountMajor,
  projectVoteDecisionKindLabel,
  projectVoteWeightPercents,
  type ProjectVoteDecisionRow,
} from '@/features/projects/project-vote-presentation';
import { formatMoney, formatWhenHome } from '@/lib/format';
import { toUserMessage } from '@/lib/supabase/errors';
import { showAppToast } from '@/lib/toast';

function VoteWeightBar({ yesPct, noPct }: { yesPct: number; noPct: number }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3 text-xs font-medium">
        <span className="inline-flex items-center gap-1.5 text-ink">
          <span className="size-2 rounded-full bg-active" aria-hidden />
          Yes · {yesPct}%
        </span>
        <span className="inline-flex items-center gap-1.5 text-muted">
          <span className="size-2 rounded-full bg-destructive" aria-hidden />
          No · {noPct}%
        </span>
      </div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-surface-muted ring-1 ring-inset ring-hairline">
        {yesPct > 0 ? (
          <div className="h-full bg-active transition-[width] duration-300" style={{ width: `${yesPct}%` }} />
        ) : null}
        {noPct > 0 ? (
          <div
            className="h-full bg-destructive transition-[width] duration-300"
            style={{ width: `${noPct}%` }}
          />
        ) : null}
      </div>
    </div>
  );
}

function DecisionCard({
  row,
  projectId,
  onVoted,
}: {
  row: ProjectVoteDecisionRow;
  projectId: string;
  onVoted: () => void;
}) {
  const cast = useCastProjectVoteBallot(projectId, row.proposal_id);
  const finalizePassing = useFinalizePassingProjectVoteProposal(projectId);
  const rejectWorker = useRejectWorkerForFailingOpenVote(projectId);
  const rejectReleasePayment = useRejectSubmissionForFailingOpenReleaseVote(projectId);
  const [changeMindOpen, setChangeMindOpen] = useState(false);
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false);
  const [declinePaymentConfirmOpen, setDeclinePaymentConfirmOpen] = useState(false);
  const weights = projectVoteWeightPercents(row.yes_weight_kobo, row.no_weight_kobo);
  const castLine = projectVoteCastStatusLine(row.viewer_ballot);
  const hasCastBallot = row.viewer_ballot === true || row.viewer_ballot === false;
  const amountMajor = projectVoteDecisionAmountMajor(row.compensation_total_kobo);
  const kindLabel = projectVoteDecisionKindLabel(row.kind);
  const showCreatorAcceptActions =
    row.viewer_is_creator && row.kind === 'accept_worker_response';
  const showAssignWorker = showCreatorAcceptActions && row.is_passing_threshold;
  const showRejectWorker = showCreatorAcceptActions && !row.is_passing_threshold;
  const showCreatorReleaseActions = row.viewer_is_creator && row.kind === 'release_payment';
  const showReleasePayment = showCreatorReleaseActions && row.is_passing_threshold;
  const showDeclinePayment = showCreatorReleaseActions && !row.is_passing_threshold;

  const submit = (vote: boolean) => {
    cast.mutate(vote, {
      onSuccess: () => {
        showAppToast(vote ? 'Vote recorded: yes' : 'Vote recorded: no', 'success');
        setChangeMindOpen(false);
        onVoted();
      },
      onError: (error) => showAppToast(toUserMessage(error), 'danger'),
    });
  };

  const assignWorker = () => {
    finalizePassing.mutate(
      { proposalId: row.proposal_id, assignmentId: row.assignment_id },
      {
        onSuccess: () => {
          showAppToast('Worker assigned', 'success');
          onVoted();
        },
        onError: (error) => showAppToast(toUserMessage(error), 'danger'),
      },
    );
  };

  const releasePayment = () => {
    finalizePassing.mutate(
      { proposalId: row.proposal_id, assignmentId: row.assignment_id },
      {
        onSuccess: () => {
          showAppToast('Payment released', 'success');
          onVoted();
        },
        onError: (error) => showAppToast(toUserMessage(error), 'danger'),
      },
    );
  };

  const confirmDeclinePayment = () => {
    rejectReleasePayment.mutate(
      { proposalId: row.proposal_id, assignmentId: row.assignment_id, note: null },
      {
        onSuccess: () => {
          setDeclinePaymentConfirmOpen(false);
          showAppToast('Payment release declined', 'success');
          onVoted();
        },
        onError: (error) => showAppToast(toUserMessage(error), 'danger'),
      },
    );
  };

  const confirmRejectWorker = () => {
    rejectWorker.mutate(
      { proposalId: row.proposal_id, assignmentId: row.assignment_id, reason: null },
      {
        onSuccess: () => {
          setRejectConfirmOpen(false);
          showAppToast('Worker declined', 'success');
          onVoted();
        },
        onError: (error) => showAppToast(toUserMessage(error), 'danger'),
      },
    );
  };

  const deliveryLabel = row.proposed_delivery_at
    ? formatWhenHome(row.proposed_delivery_at)
    : null;

  const oppositeVote = row.viewer_ballot === true ? false : true;

  return (
    <article className="shadow-card flex flex-col gap-4 rounded-2xl border border-hairline bg-elevated p-4">
      <div className="flex flex-col gap-3">
        <Badge label={kindLabel} tone="warning" />
        <div className="flex flex-col gap-1">
          <p className="text-lg font-bold leading-snug text-ink">
            {row.worker_display_name?.trim() || 'Worker'}
          </p>
          <p className="text-base font-semibold text-active">
            {formatMoney(amountMajor, MARKET.currency)}
          </p>
          {deliveryLabel ? (
            <p className="text-sm text-muted">Proposed delivery · {deliveryLabel}</p>
          ) : null}
        </div>
      </div>

      {row.message?.trim() ? (
        <div className="rounded-xl border border-hairline bg-surface px-3 py-2.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Note</p>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink">{row.message.trim()}</p>
        </div>
      ) : null}

      <div className="flex flex-col gap-2 border-t border-hairline pt-4">
        <Badge label="Vote" tone="warning" />
        <VoteWeightBar yesPct={weights.yesPct} noPct={weights.noPct} />
        <p className="text-xs leading-relaxed text-muted">
          Closes {formatWhenHome(row.closes_at)}. Contributors who do not vote count as yes.
        </p>
      </div>

      {showAssignWorker ? (
        <Button
          label={finalizePassing.isPending ? 'Assigning…' : 'Assign worker'}
          size="md"
          corner="2xl"
          loading={finalizePassing.isPending}
          onClick={() => assignWorker()}
        />
      ) : null}

      {showRejectWorker ? (
        <Button
          label="Reject worker"
          variant="secondary"
          size="md"
          corner="2xl"
          onClick={() => setRejectConfirmOpen(true)}
        />
      ) : null}

      {showReleasePayment ? (
        <Button
          label={finalizePassing.isPending ? 'Releasing…' : 'Release payment'}
          size="md"
          corner="2xl"
          loading={finalizePassing.isPending}
          onClick={() => releasePayment()}
        />
      ) : null}

      {showDeclinePayment ? (
        <Button
          label="Decline payment"
          variant="secondary"
          size="md"
          corner="2xl"
          onClick={() => setDeclinePaymentConfirmOpen(true)}
        />
      ) : null}

      {castLine ? (
        <div className="flex flex-col gap-2">
          <p className="rounded-xl bg-surface-muted px-3 py-2.5 text-sm font-medium text-ink">{castLine}</p>
          {hasCastBallot ? (
            <Button
              label="I change my mind"
              variant="secondary"
              size="md"
              corner="2xl"
              onClick={() => setChangeMindOpen(true)}
            />
          ) : null}
        </div>
      ) : row.viewer_may_vote ? (
        <div className="flex gap-2 pt-1">
          <Button
            label={cast.isPending ? 'Saving…' : 'Yes'}
            size="md"
            corner="2xl"
            className="flex-1"
            loading={cast.isPending}
            onClick={() => submit(true)}
          />
          <Button
            label="No"
            variant="secondary"
            size="md"
            corner="2xl"
            className="flex-1"
            loading={cast.isPending}
            onClick={() => submit(false)}
          />
        </div>
      ) : null}

      <BottomSheet
        open={declinePaymentConfirmOpen}
        title="Decline payment"
        onClose={() => setDeclinePaymentConfirmOpen(false)}
        dismissible={!rejectReleasePayment.isPending}
        footer={
          <div className="flex flex-col gap-2">
            <Button
              label={rejectReleasePayment.isPending ? 'Declining…' : 'Decline payment'}
              variant="danger"
              size="lg"
              corner="2xl"
              loading={rejectReleasePayment.isPending}
              onClick={() => confirmDeclinePayment()}
            />
            <Button
              label="Cancel"
              variant="secondary"
              size="lg"
              corner="2xl"
              disabled={rejectReleasePayment.isPending}
              onClick={() => setDeclinePaymentConfirmOpen(false)}
            />
          </div>
        }
      >
        <p className="text-base leading-relaxed text-ink">
          Contributor votes are against releasing payment for this submission. Send it back so the
          worker can update their work and submit again?
        </p>
      </BottomSheet>

      <BottomSheet
        open={rejectConfirmOpen}
        title="Reject worker"
        onClose={() => setRejectConfirmOpen(false)}
        dismissible={!rejectWorker.isPending}
        footer={
          <div className="flex flex-col gap-2">
            <Button
              label={rejectWorker.isPending ? 'Rejecting…' : 'Reject worker'}
              variant="danger"
              size="lg"
              corner="2xl"
              loading={rejectWorker.isPending}
              onClick={() => confirmRejectWorker()}
            />
            <Button
              label="Cancel"
              variant="secondary"
              size="lg"
              corner="2xl"
              disabled={rejectWorker.isPending}
              onClick={() => setRejectConfirmOpen(false)}
            />
          </div>
        }
      >
        <p className="text-base leading-relaxed text-ink">
          Contributor votes are against approving this worker. Reject them and close this vote?
        </p>
      </BottomSheet>

      <BottomSheet
        open={changeMindOpen}
        title="Change your vote"
        onClose={() => setChangeMindOpen(false)}
        dismissible={!cast.isPending}
        footer={
          <div className="flex flex-col gap-2">
            <Button
              label={cast.isPending ? 'Saving…' : 'Confirm'}
              size="lg"
              corner="2xl"
              loading={cast.isPending}
              onClick={() => submit(oppositeVote)}
            />
            <Button
              label="Cancel"
              variant="secondary"
              size="lg"
              corner="2xl"
              disabled={cast.isPending}
              onClick={() => setChangeMindOpen(false)}
            />
          </div>
        }
      >
        <p className="text-base leading-relaxed text-ink">
          {hasCastBallot
            ? projectVoteChangeMindConfirmMessage(row.viewer_ballot === true)
            : null}
        </p>
      </BottomSheet>
    </article>
  );
}

export function ProjectDecisionsPanel({
  projectId,
  decisions,
}: {
  projectId: string;
  decisions: UseQueryResult<ProjectVoteDecisionRow[]>;
}) {
  if (decisions.isPending) {
    return <SkeletonBlock className="h-40 w-full rounded-2xl" />;
  }
  if (decisions.isError) {
    return <InlineError error={decisions.error} onRetry={() => void decisions.refetch()} />;
  }
  if (!decisions.data?.length) {
    return (
      <EmptyState
        icon="checkmark-circle-outline"
        title="No pending decisions"
        message="When contributor votes are needed, they will appear here."
      />
    );
  }

  return (
    <ul className="flex flex-col gap-4">
      {decisions.data.map((row) => (
        <li key={row.proposal_id}>
          <DecisionCard
            row={row}
            projectId={projectId}
            onVoted={() => void decisions.refetch()}
          />
        </li>
      ))}
    </ul>
  );
}