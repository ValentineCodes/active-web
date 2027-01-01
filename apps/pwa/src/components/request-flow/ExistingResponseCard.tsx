'use client';

import { MilestonePlanCard } from '@/components/request-flow/MilestonePlanCard';
import { ExpandableText } from '@/components/ui/ExpandableText';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import type { MilestoneProposalItem } from '@/features/requests/milestones';
import {
  type DeliveryDurationUnit,
  proposedDeliveryLabelFromRow,
} from '@/features/requests/delivery-duration';
import { formatDeliveryInstantLabel } from '@/features/requests/engagement-lifecycle';
import { formatAgo, formatMoney } from '@/lib/format';
import { PreHandshakeDiscussButton } from '@/components/PreHandshakeDiscussButton';
import { useColors } from '@/theme/ThemeProvider';

type Props = {
  currency: string;
  quotedAmount: number | null;
  requesterOffer: number | null;
  createdAt?: string | null;
  message: string | null;
  onEdit: () => void;
  onCancel: () => void;
  cancelLoading?: boolean;
  proposedMilestones?: MilestoneProposalItem[];
  proposedMilestoneTotalMajor?: number;
  proposedDeliveryDurationValue?: number | null;
  proposedDeliveryDurationUnit?: DeliveryDurationUnit | null;
  proposedDeliveryAt?: string | null;
  proposedDeliveryTimezone?: string | null;
  compactPendingStatus?: boolean;
  pendingStatusLabel?: string;
  onDiscussPress?: () => void;
  discussLoading?: boolean;
  discussUnreadCount?: number;
};

function isCounterOffer(
  quotedAmount: number | null,
  requesterOffer: number | null,
): boolean {
  if (quotedAmount == null || requesterOffer == null) return false;
  return quotedAmount !== requesterOffer;
}

/** Pending response the helper already sent — preview and edit / withdraw actions. */
export function ExistingResponseCard({
  currency,
  quotedAmount,
  requesterOffer,
  createdAt,
  message,
  onEdit,
  onCancel,
  cancelLoading,
  proposedMilestones,
  proposedMilestoneTotalMajor,
  proposedDeliveryDurationValue,
  proposedDeliveryDurationUnit,
  proposedDeliveryAt,
  proposedDeliveryTimezone,
  compactPendingStatus = false,
  pendingStatusLabel = 'Awaiting acceptance',
  onDiscussPress,
  discussLoading,
  discussUnreadCount,
}: Props) {
  const colors = useColors();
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
    proposedMilestones != null && proposedMilestones.length >= 2;
  const showDetails =
    Boolean(createdAt) ||
    Boolean(trimmedMessage) ||
    counterOffer ||
    showMilestones ||
    Boolean(proposedDeliveryLabel) ||
    Boolean(onDiscussPress);

  return (
    <section className="shadow-card flex flex-col gap-4 overflow-hidden rounded-2xl border border-hairline bg-elevated p-4">
      {compactPendingStatus ? (
        <Badge label={pendingStatusLabel} tone="warning" />
      ) : (
        <header className="flex flex-row items-start gap-3 rounded-2xl border border-hairline bg-warning-soft px-4 py-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-warning/15">
            <IonIcon icon={ionIcons['time-outline']} size={20} color={colors.warning} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-warning">
              {pendingStatusLabel}
            </p>
            <p className="mt-1 text-sm leading-5 text-muted">
              The requester can accept your offer or keep looking. You are not committed until they
              choose you.
            </p>
          </div>
        </header>
      )}

      {showDetails ? (
        <section className="flex flex-col gap-4 rounded-2xl border border-hairline bg-surface px-4 py-4">
          {createdAt || counterLabel ? (
            <div className="flex flex-row items-center">
              {createdAt ? <p className="text-sm text-muted">{formatAgo(createdAt)}</p> : null}
              {counterLabel ? (
                <p className="ml-auto text-lg font-semibold tabular-nums text-ink">{counterLabel}</p>
              ) : null}
            </div>
          ) : null}
          {trimmedMessage ? (
            <ExpandableText
              text={trimmedMessage}
              modalTitle="Your response"
              className="whitespace-pre-wrap text-base leading-6 text-ink"
            />
          ) : null}
          {showMilestones ? (
            <MilestonePlanCard
              paymentStructure="milestone"
              totalMajor={proposedMilestoneTotalMajor ?? requesterOffer ?? 0}
              milestones={proposedMilestones}
              currency={currency}
              heading="Your proposed milestones"
              variant="proposed"
            />
          ) : null}
          {proposedDeliveryLabel || onDiscussPress ? (
            <div className="flex flex-row items-center justify-between gap-3 border-t border-hairline pt-4">
              {proposedDeliveryLabel ? (
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-xs font-medium text-subtle">Delivery</p>
                  <p className="text-sm leading-6 text-ink">{proposedDeliveryLabel}</p>
                </div>
              ) : null}
              {onDiscussPress ? (
                <div className="ml-auto shrink-0">
                  <PreHandshakeDiscussButton
                    compact
                    onPress={onDiscussPress}
                    loading={discussLoading}
                    unreadCount={discussUnreadCount}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="flex flex-row gap-3">
        <Button
          label="Cancel"
          variant="danger"
          size="lg"
          corner="2xl"
          className="min-w-0 flex-1"
          onClick={onCancel}
          loading={cancelLoading}
        />
        <Button
          label="Edit"
          variant="secondary"
          size="lg"
          corner="2xl"
          className="min-w-0 flex-1"
          onClick={onEdit}
        />
      </div>
    </section>
  );
}