import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { MilestonePlanCard } from '@/components/request-flow/MilestonePlanCard';
import { Badge } from '@/components/ui/Badge';
import { PreHandshakeDiscussButton } from '@/components/PreHandshakeDiscussButton';
import { Button } from '@/components/ui/Button';
import type { MilestoneProposalItem } from '@/features/requests/milestones';
import {
  type DeliveryDurationUnit,
  proposedDeliveryLabelFromRow,
} from '@/features/requests/delivery-duration';
import { formatDeliveryInstantLabel } from '@/features/requests/engagement-lifecycle';
import { formatAgo, formatMoney } from '@/lib/format';
import { useColors, useTheme } from '@/theme';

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
  const { shadow } = useTheme();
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
    Boolean(proposedDeliveryLabel);

  return (
    <View
      style={shadow.card}
      className="gap-4 overflow-hidden rounded-2xl border border-hairline bg-elevated p-4"
    >
      {compactPendingStatus ? (
        <Badge label={pendingStatusLabel} tone="warning" />
      ) : (
        <View className="flex-row items-start gap-3 rounded-2xl border border-hairline bg-warning-soft px-4 py-3">
          <View className="mt-0.5 h-9 w-9 items-center justify-center rounded-full bg-warning/15">
            <Ionicons name="time-outline" size={20} color={colors.warning} />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-xs font-semibold uppercase tracking-wide text-warning">
              {pendingStatusLabel}
            </Text>
            <Text className="mt-1 text-sm leading-5 text-muted">
              The requester can accept your offer or keep looking. You are not committed until they
              choose you.
            </Text>
          </View>
        </View>
      )}

      {showDetails ? (
        <View className="gap-4 rounded-2xl border border-hairline bg-surface px-4 py-4">
          {createdAt || counterLabel ? (
            <View className="flex-row items-center">
              {createdAt ? <Text className="text-sm text-muted">{formatAgo(createdAt)}</Text> : null}
              {counterLabel ? (
                <Text className="ml-auto text-lg font-semibold tabular-nums text-ink">
                  {counterLabel}
                </Text>
              ) : null}
            </View>
          ) : null}
          {trimmedMessage ? (
            <Text className="text-base leading-6 text-ink">{trimmedMessage}</Text>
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
          {proposedDeliveryLabel ? (
            <View className="gap-1 border-t border-hairline pt-4">
              <Text className="text-xs font-medium text-subtle">Delivery</Text>
              <Text className="text-sm leading-6 text-ink">{proposedDeliveryLabel}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {onDiscussPress ? (
        <View className="flex-row justify-end">
          <PreHandshakeDiscussButton
            compact
            onPress={onDiscussPress}
            loading={discussLoading}
            unreadCount={discussUnreadCount}
          />
        </View>
      ) : null}

      <View className="flex-row gap-3">
        <Button
          label="Cancel"
          variant="danger"
          size="lg"
          corner="2xl"
          className="min-w-0 flex-1"
          onPress={onCancel}
          loading={cancelLoading}
        />
        <Button
          label="Edit"
          variant="secondary"
          size="lg"
          corner="2xl"
          className="min-w-0 flex-1"
          onPress={onEdit}
        />
      </View>
    </View>
  );
}