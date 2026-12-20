'use client';

import { ResponderScheduleAvailability } from '@/components/ResponderScheduleAvailability';
import { MilestonePlanCard } from '@/components/request-flow/MilestonePlanCard';
import { RequestPersonCard } from '@/components/request-flow/RequestPersonCard';
import { Badge } from '@/components/ui/Badge';
import { ExpandableText } from '@/components/ui/ExpandableText';
import type { MilestoneProposalItem } from '@/features/requests/milestones';
import {
  type DeliveryDurationUnit,
  proposedDeliveryLabelFromRow,
} from '@/features/requests/delivery-duration';
import { formatDeliveryInstantLabel } from '@/features/requests/engagement-lifecycle';
import { formatAgo, formatMoney } from '@/lib/format';

type BadgeTone = 'neutral' | 'brand' | 'active' | 'danger' | 'warning' | 'info';

function isCounterOffer(
  quotedAmount: number | null,
  requesterOffer: number | null | undefined,
): boolean {
  if (quotedAmount == null || requesterOffer == null) return false;
  return quotedAmount !== requesterOffer;
}

export function ResponseCard({
  displayName,
  avatarPath,
  ratingAverage,
  ratingCount,
  completionPercent,
  onViewProfile,
  message,
  quotedAmount,
  requesterOffer,
  currency,
  createdAt,
  responderAvailable,
  onDiscussPress,
  discussLoading,
  discussUnreadCount,
  onOpenDetail,
  statusLabel,
  statusTone,
  proposedMilestones,
  proposedMilestoneTotalMajor,
  proposedDeliveryDurationValue,
  proposedDeliveryDurationUnit,
  proposedDeliveryAt,
  proposedDeliveryTimezone,
}: {
  displayName: string | null;
  avatarPath: string | null;
  ratingAverage: number | null;
  ratingCount: number | null;
  completionPercent: number | null;
  onViewProfile: () => void;
  message: string | null;
  quotedAmount: number | null;
  /** Request budget or posted offer — used to show counter-offer only when quoted differs. */
  requesterOffer?: number | null;
  currency: string;
  createdAt: string;
  responderAvailable: boolean;
  onDiscussPress?: () => void;
  discussLoading?: boolean;
  discussUnreadCount?: number;
  onOpenDetail?: () => void;
  statusLabel?: string;
  statusTone?: BadgeTone;
  proposedMilestones?: MilestoneProposalItem[];
  proposedMilestoneTotalMajor?: number;
  proposedDeliveryDurationValue?: number | null;
  proposedDeliveryDurationUnit?: DeliveryDurationUnit | null;
  proposedDeliveryAt?: string | null;
  proposedDeliveryTimezone?: string | null;
}) {
  const trimmedMessage = message?.trim() ?? '';
  const counterOffer = isCounterOffer(quotedAmount, requesterOffer);
  const counterLabel =
    counterOffer && quotedAmount != null ? formatMoney(quotedAmount, currency) : null;
  const proposedDeliveryLabel = proposedDeliveryLabelFromRow({
    proposed_delivery_duration_value: proposedDeliveryDurationValue ?? null,
    proposed_delivery_duration_unit: proposedDeliveryDurationUnit ?? null,
    proposed_delivery_at: proposedDeliveryAt ?? null,
    proposed_delivery_timezone: proposedDeliveryTimezone ?? null,
    formatCalendar: formatDeliveryInstantLabel,
  });
  const showMilestones =
    proposedMilestones != null &&
    proposedMilestones.length >= 2 &&
    proposedMilestoneTotalMajor != null;
  const showDetails =
    Boolean(trimmedMessage) || counterOffer || showMilestones || Boolean(proposedDeliveryLabel);

  return (
    <article className="shadow-card flex flex-col gap-4 rounded-2xl border border-hairline bg-elevated p-4">
      <div className="flex flex-col gap-2">
        {statusLabel ? <Badge label={statusLabel} tone={statusTone ?? 'neutral'} /> : null}
        <RequestPersonCard
          avatarSize="sm"
          avatarPath={avatarPath}
          name={displayName}
          ratingAverage={ratingAverage}
          ratingCount={ratingCount}
          completionPercent={completionPercent}
          onPress={onViewProfile}
          onDiscussPress={onDiscussPress}
          discussLoading={discussLoading}
          discussUnreadCount={discussUnreadCount}
        />
      </div>

      {showDetails ? (
        <section className="flex flex-col gap-4 rounded-2xl border border-hairline bg-surface px-4 py-4">
          <div className="flex flex-row items-center">
            <p className="text-sm text-muted">{formatAgo(createdAt)}</p>
            {counterLabel ? (
              <p className="ml-auto text-lg font-semibold tabular-nums text-ink">{counterLabel}</p>
            ) : null}
          </div>
          {trimmedMessage ? (
            <ExpandableText
              text={trimmedMessage}
              modalTitle="Response"
              className="whitespace-pre-wrap text-base leading-6 text-ink"
            />
          ) : null}
          {showMilestones ? (
            <MilestonePlanCard
              paymentStructure="milestone"
              totalMajor={proposedMilestoneTotalMajor}
              milestones={proposedMilestones}
              currency={currency}
              heading="Their proposed plan"
              variant="proposed"
            />
          ) : null}
          {proposedDeliveryLabel ? (
            <div className="flex flex-col gap-1 border-t border-hairline pt-4">
              <p className="text-xs font-medium text-subtle">Delivery</p>
              <p className="text-sm leading-6 text-ink">{proposedDeliveryLabel}</p>
            </div>
          ) : null}
        </section>
      ) : (
        <p className="text-sm text-muted">{formatAgo(createdAt)}</p>
      )}

      <ResponderScheduleAvailability available={responderAvailable} />

      {onOpenDetail ? (
        <button
          type="button"
          className="w-full rounded-xl border border-hairline bg-surface px-4 py-3 text-left text-sm font-semibold text-ink active:opacity-90"
          onClick={onOpenDetail}
        >
          View assignment
        </button>
      ) : null}
    </article>
  );
}