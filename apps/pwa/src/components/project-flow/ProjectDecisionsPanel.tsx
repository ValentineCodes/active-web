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
  useExecuteProjectVoteProposal,
  useRejectSubmissionForFailingOpenReleaseVote,
  useRejectWorkerForFailingOpenVote,
} from '@/features/projects/project-vote-api';
import { ProjectVoteConfirmSheet } from '@/components/project-flow/ProjectVoteConfirmSheet';
import { ProjectVoteRejectWorkerSheet } from '@/components/project-flow/ProjectVoteRejectWorkerSheet';
import { RequestCallout } from '@/components/request-flow/RequestCallout';
import {
  projectVoteCastStatusLine,
  projectVoteDecisionAmountMajor,
  projectVoteDecisionKindLabel,
  projectVoteWeightPercents,
  type ProjectVoteDecisionRow,
} from '@/features/projects/project-vote-presentation';
import { formatDeadlineRelativePlain, formatMoney } from '@/lib/format';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';

function projectDecisionsPanelCallouts(
  rows: ProjectVoteDecisionRow[],
  fundingFullyFunded: boolean,
): { voteClosesAt: string | null; showAssignFundingNotice: boolean } {
  let voteClosesAt: string | null = null;
  let showAssignFundingNotice = false;

  for (const row of rows) {
    const voteOpen = row.proposal_status === 'open';
    if (voteOpen && row.closes_at) {
      if (voteClosesAt == null || row.closes_at < voteClosesAt) {
        voteClosesAt = row.closes_at;
      }
    }

    if (fundingFullyFunded || !row.viewer_is_creator || row.kind !== 'accept_worker_response') {
      continue;
    }

    const passingNow = row.is_passing_threshold;
    const creatorMayExecute = row.awaiting_creator_execution;
    if (creatorMayExecute || (voteOpen && passingNow)) {
      showAssignFundingNotice = true;
    }
  }

  return { voteClosesAt, showAssignFundingNotice };
}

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
  fundingFullyFunded,
  onVoted,
}: {
  row: ProjectVoteDecisionRow;
  projectId: string;
  fundingFullyFunded: boolean;
  onVoted: () => void;
}) {
  const cast = useCastProjectVoteBallot(projectId, row.proposal_id);
  const executeVote = useExecuteProjectVoteProposal(projectId);
  const rejectWorker = useRejectWorkerForFailingOpenVote(projectId);
  const rejectReleasePayment = useRejectSubmissionForFailingOpenReleaseVote(projectId);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingVote, setPendingVote] = useState<boolean | null>(null);
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false);
  const [declinePaymentConfirmOpen, setDeclinePaymentConfirmOpen] = useState(false);
  const weights = projectVoteWeightPercents(row.yes_weight_kobo, row.no_weight_kobo);
  const castLine = projectVoteCastStatusLine(row.viewer_ballot);
  const amountMajor = projectVoteDecisionAmountMajor(row.compensation_total_kobo);
  const kindLabel = projectVoteDecisionKindLabel(row.kind);
  const voteOpen = row.proposal_status === 'open';
  const creatorMayExecute = row.awaiting_creator_execution;
  const passingNow = row.is_passing_threshold;
  const showCreatorAcceptActions =
    row.viewer_is_creator && row.kind === 'accept_worker_response';
  const showAssignWorker =
    showCreatorAcceptActions && (creatorMayExecute || (voteOpen && passingNow));
  const showRejectWorker =
    showCreatorAcceptActions &&
    (row.proposal_status === 'failed' || (voteOpen && !passingNow));
  const showCreatorReleaseActions = row.viewer_is_creator && row.kind === 'release_payment';
  const showReleasePayment =
    showCreatorReleaseActions && (creatorMayExecute || (voteOpen && passingNow));
  const showDeclinePayment =
    showCreatorReleaseActions &&
    (row.proposal_status === 'failed' || (voteOpen && !passingNow));
  const assignBlockedByFunding =
    showAssignWorker && row.kind === 'accept_worker_response' && !fundingFullyFunded;

  const submit = (vote: boolean) => {
    cast.mutate(vote, {
      onSuccess: () => {
        toast.success(vote ? 'Vote recorded: yes' : 'Vote recorded: no');
        setConfirmOpen(false);
        setPendingVote(null);
        onVoted();
      },
      onError: (error) => toast.error(toUserMessage(error)),
    });
  };

  const openConfirm = (vote: boolean) => {
    setPendingVote(vote);
    setConfirmOpen(true);
  };

  const assignWorker = () => {
    executeVote.mutate(
      { proposalId: row.proposal_id, assignmentId: row.assignment_id },
      {
        onSuccess: () => {
          toast.success('Worker assigned');
          onVoted();
        },
        onError: (error) => toast.error(toUserMessage(error)),
      },
    );
  };

  const releasePayment = () => {
    executeVote.mutate(
      { proposalId: row.proposal_id, assignmentId: row.assignment_id },
      {
        onSuccess: () => {
          toast.success('Payment released');
          onVoted();
        },
        onError: (error) => toast.error(toUserMessage(error)),
      },
    );
  };

  const confirmDeclinePayment = () => {
    rejectReleasePayment.mutate(
      { proposalId: row.proposal_id, assignmentId: row.assignment_id, note: null },
      {
        onSuccess: () => {
          setDeclinePaymentConfirmOpen(false);
          toast.success('Payment release declined');
          onVoted();
        },
        onError: (error) => toast.error(toUserMessage(error)),
      },
    );
  };

  const confirmRejectWorker = () => {
    rejectWorker.mutate(
      { proposalId: row.proposal_id, assignmentId: row.assignment_id, reason: null },
      {
        onSuccess: () => {
          setRejectConfirmOpen(false);
          toast.success('Worker declined');
          onVoted();
        },
        onError: (error) => toast.error(toUserMessage(error)),
      },
    );
  };

  const deliveryLabel = row.proposed_delivery_at
    ? formatDeadlineRelativePlain(row.proposed_delivery_at)
    : null;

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
        <Badge label={voteOpen ? 'Vote' : 'Vote closed'} tone="warning" />
        <VoteWeightBar yesPct={weights.yesPct} noPct={weights.noPct} />
        {!voteOpen ? (
          <p className="text-xs leading-relaxed text-muted">
            {creatorMayExecute
              ? 'Vote passed. Complete this action when you are ready.'
              : 'This vote is closed.'}
          </p>
        ) : null}
      </div>

      {showAssignWorker ? (
        <>
          <Button
            label={executeVote.isPending ? 'Assigning…' : 'Assign worker'}
            size="md"
            corner="2xl"
            loading={executeVote.isPending}
            disabled={assignBlockedByFunding}
            onClick={() => assignWorker()}
          />
        </>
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
          label={executeVote.isPending ? 'Releasing…' : 'Release payment'}
          size="md"
          corner="2xl"
          loading={executeVote.isPending}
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
        <p className="rounded-xl bg-surface-muted px-3 py-2.5 text-sm font-medium text-ink">{castLine}</p>
      ) : voteOpen && row.viewer_may_vote ? (
        <div className="flex gap-2 pt-1">
          <Button
            label="Yes"
            size="md"
            corner="2xl"
            className="flex-1"
            disabled={cast.isPending}
            onClick={() => openConfirm(true)}
          />
          <Button
            label="No"
            variant="secondary"
            size="md"
            corner="2xl"
            className="flex-1"
            disabled={cast.isPending}
            onClick={() => openConfirm(false)}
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

      <ProjectVoteRejectWorkerSheet
        open={rejectConfirmOpen}
        onClose={() => setRejectConfirmOpen(false)}
        workerDisplayName={row.worker_display_name?.trim() || 'Worker'}
        pending={rejectWorker.isPending}
        onConfirm={() => confirmRejectWorker()}
      />

      {pendingVote !== null ? (
        <ProjectVoteConfirmSheet
          open={confirmOpen}
          onClose={() => {
            setConfirmOpen(false);
            setPendingVote(null);
          }}
          pendingVote={pendingVote}
          row={row}
          pending={cast.isPending}
          onConfirm={() => submit(pendingVote)}
        />
      ) : null}
    </article>
  );
}

export function ProjectDecisionsPanel({
  projectId,
  decisions,
  fundingFullyFunded,
}: {
  projectId: string;
  decisions: UseQueryResult<ProjectVoteDecisionRow[]>;
  fundingFullyFunded: boolean;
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

  const { voteClosesAt, showAssignFundingNotice } = projectDecisionsPanelCallouts(
    decisions.data,
    fundingFullyFunded,
  );
  const showDecisionsInfo = voteClosesAt != null || showAssignFundingNotice;

  return (
    <div className="flex flex-col gap-4">
      {showDecisionsInfo ? (
        <RequestCallout tone="info" title="Note">
          <div className="flex flex-col gap-2">
            {voteClosesAt ? (
              <p className="text-sm leading-relaxed text-ink">
                Vote by {formatDeadlineRelativePlain(voteClosesAt)}. Contributors who do not vote
                count as yes.
              </p>
            ) : null}
            {showAssignFundingNotice ? (
              <p className="text-sm leading-relaxed text-ink">
                Fully fund the project budget before you can assign a worker.
              </p>
            ) : null}
          </div>
        </RequestCallout>
      ) : null}
      <ul className="flex flex-col gap-4">
      {decisions.data.map((row) => (
        <li key={row.proposal_id}>
          <DecisionCard
            row={row}
            projectId={projectId}
            fundingFullyFunded={fundingFullyFunded}
            onVoted={() => void decisions.refetch()}
          />
        </li>
      ))}
      </ul>
    </div>
  );
}