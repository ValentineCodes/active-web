'use client';

import { useState } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';

import { ProjectCommitSheet } from '@/components/project-flow/ProjectCommitSheet';
import { ProjectConfirmSheet } from '@/components/project-flow/ProjectConfirmSheet';
import { ProjectPersonProfileSheet } from '@/components/project-flow/ProjectPersonProfileSheet';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { MARKET } from '@/config';
import {
  commitmentStatusLabel,
  fundingDecisionBadge,
  koboToMajor,
  paymentDecisionBadge,
  projectFundingProgressPct,
} from '@/features/projects/project-funding';
import {
  useAcceptFundedWorker,
  useCancelFundingDecision,
  useCastPaymentVote,
  useReleasePayment,
  type FundingDecision,
  type PaymentDecision,
  type ProjectDecisions,
  type ProjectPerson,
} from '@/features/projects/project-funding-api';
import { useUserId } from '@/features/auth/use-user-id';
import { conversationHref } from '@/lib/conversation-navigation';
import { useRouter } from '@/lib/navigation';
import { formatDeadlineRelativePlain, formatMoney, formatWhenHome } from '@/lib/format';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';

function money(kobo: number) {
  return formatMoney(koboToMajor(kobo), MARKET.currency);
}

/** A person's name that opens their profile sheet. */
function PersonName({ person, fallback }: { person: ProjectPerson | null; fallback: string }) {
  const [open, setOpen] = useState(false);
  const viewerId = useUserId();
  const className = 'text-lg font-bold leading-snug text-ink';
  if (!person) return <p className={className}>{fallback}</p>;
  return (
    <>
      <button
        type="button"
        aria-label={`View ${person.name}'s profile`}
        className={`${className} block max-w-full text-left active:opacity-80`}
        onClick={() => setOpen(true)}
      >
        {person.user_id === viewerId ? 'You' : person.name}
      </button>
      <ProjectPersonProfileSheet person={open ? person : null} onClose={() => setOpen(false)} />
    </>
  );
}

const PARTICIPANT_PREVIEW = 3;

function ParticipantRows({
  participants,
  viewerId,
  onSelect,
}: {
  participants: FundingDecision['participants'];
  viewerId: string | null | undefined;
  onSelect: (person: ProjectPerson) => void;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {participants.map((participant, index) => (
        <li key={`${participant.user_id}-${index}`} className="flex items-center gap-2">
          <button
            type="button"
            aria-label={`View ${participant.name}'s profile`}
            className="flex min-w-0 flex-1 items-center gap-2 text-left active:opacity-80"
            onClick={() => onSelect(participant)}
          >
            <Avatar path={participant.avatar_path} name={participant.name} size="xxs" />
            <span className="min-w-0 truncate text-sm text-ink">
              {participant.user_id === viewerId ? 'You' : participant.name}
            </span>
          </button>
          <span className="text-right text-sm">
            <span className="font-semibold text-ink">{money(participant.amount_kobo)}</span>
            {/* Reserved and secured go unlabelled; anything else means the money is not in play. */}
            {participant.status === 'reserved' || participant.status === 'secured' ? null : (
              <span className="block text-xs text-muted">
                {commitmentStatusLabel(participant.status)}
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The first few contributors, the viewer's own first; the rest open in a sheet. */
function ParticipantList({ participants }: { participants: FundingDecision['participants'] }) {
  const viewerId = useUserId();
  const [listOpen, setListOpen] = useState(false);
  const [person, setPerson] = useState<ProjectPerson | null>(null);
  // Two sheets are never stacked: the list steps aside for a profile, then comes back.
  const [returnToList, setReturnToList] = useState(false);
  if (participants.length === 0) return null;
  const ordered = [...participants].sort(
    (a, b) => Number(b.user_id === viewerId) - Number(a.user_id === viewerId),
  );

  return (
    <div className="flex flex-col gap-2 border-t border-hairline pt-3">
      <ParticipantRows
        participants={ordered.slice(0, PARTICIPANT_PREVIEW)}
        viewerId={viewerId}
        onSelect={setPerson}
      />
      {ordered.length > PARTICIPANT_PREVIEW ? (
        <button
          type="button"
          className="self-start text-sm font-semibold text-active active:opacity-90"
          onClick={() => setListOpen(true)}
        >
          See all ({ordered.length})
        </button>
      ) : null}
      <VaulSheet open={listOpen} onClose={() => setListOpen(false)} className="max-h-[75dvh]">
        <div className="flex flex-col gap-4">
          <h2 className="text-2xl font-bold text-ink">Contributors</h2>
          <ParticipantRows
            participants={ordered}
            viewerId={viewerId}
            onSelect={(next) => {
              setListOpen(false);
              setReturnToList(true);
              setPerson(next);
            }}
          />
        </div>
      </VaulSheet>
      <ProjectPersonProfileSheet
        person={person}
        onClose={() => {
          setPerson(null);
          if (returnToList) {
            setReturnToList(false);
            setListOpen(true);
          }
        }}
      />
    </div>
  );
}

function FundingCard({
  row,
  projectId,
  minContributionKobo,
  initialAmountMajor,
  onCommitted,
}: {
  row: FundingDecision;
  projectId: string;
  minContributionKobo: number;
  initialAmountMajor: number | null;
  onCommitted: (amountMajor: number) => void;
}) {
  const [commitOpen, setCommitOpen] = useState(initialAmountMajor != null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const accept = useAcceptFundedWorker(projectId);
  const cancel = useCancelFundingDecision(projectId);
  const badge = fundingDecisionBadge(row.status);
  const isRemoval = row.kind === 'removal';
  const person = isRemoval ? row.target : row.worker;
  const live = row.status === 'open' || row.status === 'funded';

  return (
    <article className="shadow-card flex flex-col gap-4 rounded-2xl border border-hairline bg-elevated p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-subtle">
            {isRemoval ? 'Contributor removal' : 'Worker funding'}
          </p>
          <PersonName person={person} fallback="Someone" />
          <p className="text-base font-semibold text-active">{money(row.amount_kobo)}</p>
        </div>
        <Badge label={badge.label} tone={badge.tone} />
      </div>

      {isRemoval && row.reason ? <p className="text-sm text-muted">Reason: {row.reason}</p> : null}

      {row.status === 'open' || row.status === 'funded' ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-ink">{money(row.committed_kobo)}</p>
          <div className="h-2 overflow-hidden rounded-full bg-hairline">
            <div
              className="h-full bg-active"
              style={{ width: `${projectFundingProgressPct(row.committed_kobo, row.amount_kobo)}%` }}
            />
          </div>
          {row.status === 'open' && row.deadline_at ? (
            <p className="text-sm text-muted">
              Closes {formatDeadlineRelativePlain(row.deadline_at)}
            </p>
          ) : null}
          {row.status === 'funded' && row.accept_by_at ? (
            <p className="text-sm text-muted">
              The creator must accept {formatDeadlineRelativePlain(row.accept_by_at)}, or the money
              is returned.
            </p>
          ) : null}
        </div>
      ) : row.status === 'executed' && isRemoval ? (
        <p className="text-sm text-muted">Contributor removed and their unpaid money returned.</p>
      ) : null}

      <ParticipantList participants={row.participants} />

      {row.may_commit ? (
        <Button
          label={row.my_commitment_kobo > 0 ? 'Change my commitment' : 'Contribute'}
          variant="active"
          size="md"
          corner="2xl"
          onClick={() => setCommitOpen(true)}
        />
      ) : null}
      {row.may_accept ? (
        <Button
          label={accept.isPending ? 'Accepting…' : 'Accept worker'}
          size="md"
          corner="2xl"
          loading={accept.isPending}
          onClick={() =>
            accept.mutate(row.assignment_id!, {
              onSuccess: () => toast.success('Worker accepted'),
              onError: (error) => toast.error(toUserMessage(error)),
            })
          }
        />
      ) : null}
      {row.may_cancel && live ? (
        <Button
          label="Cancel funding"
          variant="secondary"
          size="md"
          className="!w-auto self-center border border-hairline px-8"
          onClick={() => setCancelOpen(true)}
        />
      ) : null}

      <ProjectCommitSheet
        open={commitOpen && row.may_commit}
        projectId={projectId}
        decision={row}
        minContributionKobo={minContributionKobo}
        initialAmountMajor={initialAmountMajor}
        onClose={() => setCommitOpen(false)}
        onCommitted={onCommitted}
      />
      <ProjectConfirmSheet
        open={cancelOpen}
        title="Cancel funding"
        confirmLabel="Cancel funding"
        danger
        buttonRow
        pending={cancel.isPending}
        onClose={() => setCancelOpen(false)}
        onConfirm={() =>
          cancel.mutate(row.id, {
            onSuccess: () => {
              setCancelOpen(false);
              toast.success('Funding cancelled');
            },
            onError: (error) => toast.error(toUserMessage(error)),
          })
        }
      >
        <p className="text-muted">
          Everything reserved for this <strong className="font-bold text-ink">goes back to the people who committed it</strong>.
        </p>
      </ProjectConfirmSheet>
    </article>
  );
}

/** The relative time, worded to sit inside a sentence. */
function inSentence(iso: string) {
  return formatDeadlineRelativePlain(iso).replace(/^(In|Today|Tomorrow)\b/, (word) =>
    word.toLowerCase(),
  );
}

function voteLabel(vote: boolean | null, open: boolean) {
  if (vote === true) return 'Yes';
  if (vote === false) return 'No';
  return open ? 'Waiting' : 'Counted as yes';
}

/** One line of what was submitted; tapping it opens the full submission in the team chat. */
function SubmissionPreview({
  submission,
  returnTo,
}: {
  submission: NonNullable<PaymentDecision['submission']>;
  returnTo: string;
}) {
  const router = useRouter();
  const { conversation_id: conversationId, message_id: messageId } = submission;
  const box =
    'flex w-full items-center gap-3 rounded-xl border border-hairline bg-surface px-3 py-2.5 text-left';
  const text = (
    <span className="block min-w-0 flex-1">
      <span className="block text-xs font-semibold uppercase tracking-wide text-muted">
        Submitted {formatWhenHome(submission.submitted_at)}
      </span>
      {submission.note ? (
        <span className="mt-1 block truncate text-sm leading-relaxed text-ink">
          {submission.note}
        </span>
      ) : null}
    </span>
  );
  if (!conversationId || !messageId) return <div className={box}>{text}</div>;
  return (
    <button
      type="button"
      aria-label="See the full submission in chat"
      className={`${box} active:opacity-80`}
      onClick={() => router.push(conversationHref(conversationId, returnTo, messageId))}
    >
      {text}
      <span className="flex shrink-0 text-active">
        <IonIcon icon={ionIcons['eye-outline']} size={22} />
      </span>
    </button>
  );
}

function PaymentCard({
  row,
  projectId,
  viewerIsCreator,
}: {
  row: PaymentDecision;
  projectId: string;
  viewerIsCreator: boolean;
}) {
  const cast = useCastPaymentVote(projectId);
  const release = useReleasePayment(projectId);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const viewerId = useUserId();
  const [person, setPerson] = useState<ProjectPerson | null>(null);
  const [pendingVote, setPendingVote] = useState<boolean | null>(null);
  const open = row.status === 'open';
  const ready = open && row.ready_at !== null;
  const votingOpen = open && new Date(row.closes_at).getTime() > Date.now();
  const badge = ready
    ? { label: 'Ready to release', tone: 'active' as const }
    : paymentDecisionBadge(row.status);
  const contributorsCanRelease =
    row.contributors_may_release_at !== null &&
    new Date(row.contributors_may_release_at).getTime() <= Date.now();

  return (
    <article className="shadow-card flex flex-col gap-4 rounded-2xl border border-hairline bg-elevated p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-subtle">
            Payment release
          </p>
          <PersonName person={row.worker} fallback="Worker" />
          <p className="text-base font-semibold text-active">{money(row.total_kobo)}</p>
        </div>
        <Badge label={badge.label} tone={badge.tone} />
      </div>

      {row.submission ? (
        <SubmissionPreview
          submission={row.submission}
          returnTo={`/project/${projectId}?tab=decisions`}
        />
      ) : null}

      {ready ? (
        <p className="text-sm text-muted">
          Approved.{' '}
          {viewerIsCreator
            ? contributorsCanRelease
              ? 'Release it to pay the worker. Contributors can release it too.'
              : `Release it to pay the worker. Contributors can release it ${inSentence(row.contributors_may_release_at!)}.`
            : row.may_release
              ? 'The creator has not released it, so you can.'
              : contributorsCanRelease
                ? 'Waiting for it to be released.'
                : `Waiting for the creator to release it. Contributors can ${inSentence(row.contributors_may_release_at!)}.`}
          {votingOpen
            ? ` Votes can change until the vote closes ${inSentence(row.closes_at)}.`
            : ''}
        </p>
      ) : votingOpen ? (
        <p className="text-sm text-muted">
          Vote closes {inSentence(row.closes_at)}. Everyone who funded this worker
          must agree. No response counts as Yes, and votes can change until then.
        </p>
      ) : open ? (
        <p className="text-sm text-muted">Voting has closed. Updating the result.</p>
      ) : row.status === 'failed' ? (
        <p className="text-sm text-muted">
          The money stays secured. The worker was asked to submit again.
        </p>
      ) : null}

      <ul className="flex flex-col gap-2 border-t border-hairline pt-3">
        {row.votes.map((voter) => (
          <li key={voter.user_id} className="flex items-center gap-2">
            <button
              type="button"
              aria-label={`View ${voter.name}'s profile`}
              className="flex min-w-0 flex-1 items-center gap-2 text-left active:opacity-80"
              onClick={() => setPerson(voter)}
            >
              <Avatar path={voter.avatar_path} name={voter.name} size="xxs" />
              <span className="min-w-0 truncate text-sm text-ink">
                {voter.user_id === viewerId ? 'You' : voter.name}
              </span>
            </button>
            <span
              className={`text-sm font-semibold ${voter.vote === false ? 'text-danger' : 'text-ink'}`}
            >
              {row.status === 'cancelled' && voter.vote === null
                ? '—'
                : voteLabel(voter.vote, votingOpen)}
            </span>
          </li>
        ))}
      </ul>

      {row.may_release ? (
        <Button
          label="Release payment"
          variant="active"
          size="md"
          corner="2xl"
          onClick={() => setReleaseOpen(true)}
        />
      ) : null}
      {!row.may_vote ? null : row.my_vote === null ? (
        <div className="flex gap-2">
          <Button
            label="Yes"
            size="md"
            corner="2xl"
            className="flex-1"
            onClick={() => setPendingVote(true)}
          />
          <Button
            label="No"
            variant="secondary"
            size="md"
            corner="2xl"
            className="flex-1"
            onClick={() => setPendingVote(false)}
          />
        </div>
      ) : (
        <Button
          label={row.my_vote ? 'Change my vote to No' : 'Change my vote to Yes'}
          variant="secondary"
          size="md"
          corner="2xl"
          onClick={() => setPendingVote(!row.my_vote)}
        />
      )}

      <ProjectPersonProfileSheet person={person} onClose={() => setPerson(null)} />
      <ProjectConfirmSheet
        open={pendingVote !== null}
        title="Confirm your vote"
        confirmLabel={pendingVote ? 'Vote yes' : 'Vote no'}
        danger={pendingVote === false}
        buttonRow
        pending={cast.isPending}
        onClose={() => setPendingVote(null)}
        onConfirm={() =>
          cast.mutate(
            { decisionId: row.id, vote: pendingVote! },
            {
              onSuccess: () => {
                setPendingVote(null);
                toast.success('Vote recorded');
              },
              onError: (error) => {
                setPendingVote(null);
                toast.error(toUserMessage(error));
              },
            },
          )
        }
      >
        <p className="text-muted">
          {pendingVote ? (
            <>
              Approve releasing{' '}
              <strong className="font-bold text-ink">{money(row.total_kobo)}</strong> for{' '}
              {row.worker?.name ?? 'this worker'}.
            </>
          ) : (
            <>
              A single No <strong className="font-bold text-ink">holds this payment</strong>. If it
              is still No when the vote closes, the worker will need to submit again.
            </>
          )}
        </p>
        <p className="text-muted">You can change your vote until the vote closes.</p>
      </ProjectConfirmSheet>
      <ProjectConfirmSheet
        open={releaseOpen}
        title="Release payment"
        confirmLabel="Release payment"
        buttonRow
        pending={release.isPending}
        onClose={() => setReleaseOpen(false)}
        onConfirm={() =>
          release.mutate(row.id, {
            onSuccess: () => {
              setReleaseOpen(false);
              toast.success('Payment released');
            },
            onError: (error) => {
              setReleaseOpen(false);
              toast.error(toUserMessage(error));
            },
          })
        }
      >
        <p className="text-muted">
          Pay <strong className="font-bold text-ink">{money(row.total_kobo)}</strong> for{' '}
          {row.worker?.name ?? 'this worker'}.{' '}
          <strong className="font-bold text-ink">This cannot be undone.</strong>
        </p>
      </ProjectConfirmSheet>
    </article>
  );
}

export function ProjectDecisionsPanel({
  projectId,
  decisions,
  resume,
  onResumeHandled,
  onCommitted,
}: {
  projectId: string;
  decisions: UseQueryResult<ProjectDecisions>;
  /** Reopen a commitment after a wallet top-up. */
  resume: { obligationId: string; amountMajor: number } | null;
  onResumeHandled: () => void;
  onCommitted: (amountMajor: number) => void;
}) {
  if (decisions.isPending) {
    return <SkeletonBlock className="h-40 w-full rounded-2xl" />;
  }
  if (decisions.isError) {
    return <InlineError error={decisions.error} onRetry={() => void decisions.refetch()} />;
  }
  const { funding, payments, min_contribution_kobo: minKobo } = decisions.data;
  if (funding.length === 0 && payments.length === 0) {
    return (
      <EmptyState
        icon="checkmark-circle-outline"
        title="No decisions yet"
        message="Worker funding, payment votes and contributor removals appear here."
      />
    );
  }

  // Open items first, newest first within each group.
  const items = [
    ...payments.map((row) => ({ live: row.status === 'open', payment: row, funding: null })),
    ...funding.map((row) => ({
      live: row.status === 'open' || row.status === 'funded',
      payment: null,
      funding: row,
    })),
  ].sort((a, b) => Number(b.live) - Number(a.live));

  return (
    <ul className="flex flex-col gap-4">
      {items.map((item) =>
        item.payment ? (
          <li key={item.payment.id}>
            <PaymentCard
              row={item.payment}
              projectId={projectId}
              viewerIsCreator={decisions.data.viewer_is_creator}
            />
          </li>
        ) : (
          <li key={item.funding!.id}>
            <FundingCard
              row={item.funding!}
              projectId={projectId}
              minContributionKobo={minKobo}
              initialAmountMajor={
                resume?.obligationId === item.funding!.id ? resume.amountMajor : null
              }
              onCommitted={(amount) => {
                onResumeHandled();
                onCommitted(amount);
              }}
            />
          </li>
        ),
      )}
    </ul>
  );
}
