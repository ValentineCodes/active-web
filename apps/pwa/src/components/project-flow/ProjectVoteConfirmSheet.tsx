'use client';

import { Button } from '@/components/ui/Button';
import { VaulSheet } from '@/components/ui/VaulSheet';
import {
  projectVoteBallotLabel,
  projectVoteConfirmTitle,
  projectVoteDecisionKindLabel,
  type ProjectVoteDecisionRow,
} from '@/features/projects/project-vote-presentation';
import { cn } from '@/lib/cn';

export function ProjectVoteConfirmSheet({
  open,
  onClose,
  pendingVote,
  row,
  pending,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  pendingVote: boolean;
  row: Pick<ProjectVoteDecisionRow, 'kind' | 'worker_display_name'>;
  pending: boolean;
  onConfirm: () => void;
}) {
  const voteLabel = projectVoteBallotLabel(pendingVote);
  const isYes = pendingVote;
  const workerName = row.worker_display_name?.trim() || 'this worker';
  const kindLabel = projectVoteDecisionKindLabel(row.kind).toLowerCase();

  const handleDismiss = () => {
    if (pending) return;
    onClose();
  };

  return (
    <VaulSheet
      open={open}
      onClose={handleDismiss}
      dismissible={!pending}
      contentClassName="pb-2"
      footer={
        <div className="flex flex-col gap-2">
          <Button
            label={pending ? 'Saving your vote…' : `Vote ${voteLabel.toLowerCase()}`}
            variant="active"
            size="lg"
            corner="2xl"
            loading={pending}
            disabled={pending}
            onClick={() => onConfirm()}
          />
          <Button
            label="Not now"
            variant="secondary"
            size="lg"
            corner="2xl"
            disabled={pending}
            onClick={handleDismiss}
          />
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h2 className="text-2xl font-bold tracking-tight text-ink">{projectVoteConfirmTitle()}</h2>
          <p className="text-sm leading-relaxed text-muted">
            Your ballot for{' '}
            <span className="font-medium text-ink">{kindLabel}</span>
            {row.kind === 'accept_worker_response' ? (
              <>
                {' '}
                · <span className="font-medium text-ink">{workerName}</span>
              </>
            ) : null}
            .
          </p>
        </div>

        <div className="flex justify-center">
          <span
            className={cn(
              'inline-flex min-w-[5.5rem] items-center justify-center gap-1.5 rounded-full px-5 py-2.5 text-lg font-bold',
              isYes ? 'bg-active text-on-brand' : 'bg-destructive text-on-brand',
            )}
          >
            <span className="size-2.5 rounded-full bg-on-brand" aria-hidden />
            {voteLabel}
          </span>
        </div>

        <p className="text-sm font-medium leading-relaxed text-ink">
          This vote is final. You can&apos;t change it after you confirm.
        </p>

        <p className="rounded-xl bg-surface-muted px-3 py-2.5 text-xs leading-relaxed text-muted">
          Contributors who do not vote before the deadline count as yes.
        </p>
      </div>
    </VaulSheet>
  );
}