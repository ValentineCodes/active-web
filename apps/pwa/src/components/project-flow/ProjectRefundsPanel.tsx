'use client';

import type { UseQueryResult } from '@tanstack/react-query';

import { Button } from '@/components/ui/Button';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { MARKET } from '@/config';
import {
  useClaimProjectContributionRefund,
  type ProjectRefundContributionRow,
} from '@/features/projects/project-refunds-api';
import { formatMoney } from '@/lib/format';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';

function RefundRow({
  projectId,
  row,
  onClaimed,
}: {
  projectId: string;
  row: ProjectRefundContributionRow;
  onClaimed: () => void;
}) {
  const claim = useClaimProjectContributionRefund(projectId);
  const eligibleMajor = row.eligible_refund_kobo / 100;
  const refundedMajor = row.refunded_kobo / 100;
  const canClaim = row.eligible_refund_kobo > 0;

  const onClaim = () => {
    claim.mutate(row.contribution_id, {
      onSuccess: () => {
        toast.success('Refund sent to your wallet');
        onClaimed();
      },
      onError: (error) => toast.error(toUserMessage(error)),
    });
  };

  return (
    <article className="shadow-card flex flex-col gap-3 rounded-2xl border border-hairline bg-elevated p-4">
      <div className="flex flex-col gap-1">
        <p className="text-base font-semibold text-ink">
          {formatMoney(eligibleMajor + refundedMajor, MARKET.currency)} contributed
        </p>
        {refundedMajor > 0 ? (
          <p className="text-sm text-muted">
            {formatMoney(refundedMajor, MARKET.currency)} already refunded
          </p>
        ) : null}
      </div>
      {canClaim ? (
        <Button
          label={claim.isPending ? 'Claiming…' : `Claim ${formatMoney(eligibleMajor, MARKET.currency)}`}
          size="md"
          corner="2xl"
          loading={claim.isPending}
          onClick={onClaim}
        />
      ) : (
        <p className="text-sm text-muted">Nothing left to claim on this contribution.</p>
      )}
    </article>
  );
}

export function ProjectRefundsPanel({
  projectId,
  refunds,
}: {
  projectId: string;
  refunds: UseQueryResult<ProjectRefundContributionRow[]>;
}) {
  if (refunds.isPending) {
    return (
      <div className="flex flex-col gap-3">
        <SkeletonBlock className="h-28 w-full rounded-2xl" />
      </div>
    );
  }

  if (refunds.error) {
    return (
      <InlineError
        message={toUserMessage(refunds.error)}
        onRetry={() => void refunds.refetch()}
      />
    );
  }

  const rows = refunds.data ?? [];
  if (rows.length === 0) {
    return (
      <EmptyState
        icon="wallet-outline"
        title="No refunds"
        message="You do not have refundable contributions on this project."
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm leading-relaxed text-muted">
        This project did not reach its budget by the deadline. Claim your share back to your wallet.
      </p>
      {rows.map((row) => (
        <RefundRow
          key={row.contribution_id}
          projectId={projectId}
          row={row}
          onClaimed={() => void refunds.refetch()}
        />
      ))}
    </div>
  );
}