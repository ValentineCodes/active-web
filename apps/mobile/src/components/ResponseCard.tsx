import { Text, View } from 'react-native';

import { ResponderScheduleAvailability } from '@/components/ResponderScheduleAvailability';
import { MilestonePlanCard } from '@/components/request-flow/MilestonePlanCard';
import { RequestPersonCard } from '@/components/request-flow/RequestPersonCard';
import { Badge } from '@/components/ui/Badge';
import type { MilestoneProposalItem } from '@/features/requests/milestones';
import {
  type DeliveryDurationUnit,
  proposedDeliveryLabelFromRow,
} from '@/features/requests/delivery-duration';
import { formatDeliveryInstantLabel } from '@/features/requests/engagement-lifecycle';
import { formatAgo, formatMoney } from '@/lib/format';
import { useTheme } from '@/theme';

type BadgeTone = 'neutral' | 'brand' | 'active' | 'danger' | 'warning' | 'info';

function isCounterOffer(
  quotedAmount: number | null,
  requesterOffer: number | null | undefined,
): boolean {
  if (quotedAmount == null || requesterOffer == null) return false;
  return quotedAmount !== requesterOffer;
}

/**
 * Someone's response to a request, as the requester sees it before they choose.
 */
export function ResponseCard({
  displayName,
  avatarPath,
  ratingAverage,
  ratingCount,
  completionPercent,
  identityVerified = false,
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
  identityVerified?: boolean;
  onViewProfile: () => void;
  message: string | null;
  quotedAmount: number | null;
  requesterOffer?: number | null;
  currency: string;
  createdAt: string;
  responderAvailable: boolean;
  onDiscussPress?: () => void;
  discussLoading?: boolean;
  discussUnreadCount?: number;
  statusLabel?: string;
  statusTone?: BadgeTone;
  proposedMilestones?: MilestoneProposalItem[];
  proposedMilestoneTotalMajor?: number;
  proposedDeliveryDurationValue?: number | null;
  proposedDeliveryDurationUnit?: DeliveryDurationUnit | null;
  proposedDeliveryAt?: string | null;
  proposedDeliveryTimezone?: string | null;
}) {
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
    proposedMilestones != null &&
    proposedMilestones.length >= 2 &&
    proposedMilestoneTotalMajor != null;
  const showDetails =
    Boolean(trimmedMessage) || counterOffer || showMilestones || Boolean(proposedDeliveryLabel);

  return (
    <View style={shadow.card} className="gap-4 rounded-2xl border border-hairline bg-elevated p-4">
      <View className="gap-2">
        {statusLabel ? <Badge label={statusLabel} tone={statusTone ?? 'neutral'} /> : null}
        <RequestPersonCard
          avatarSize="sm"
          avatarPath={avatarPath}
          name={displayName}
          ratingAverage={ratingAverage}
          ratingCount={ratingCount}
          completionPercent={completionPercent}
          identityVerified={identityVerified}
          onPress={onViewProfile}
          onDiscussPress={onDiscussPress}
          discussLoading={discussLoading}
          discussUnreadCount={discussUnreadCount}
        />
      </View>

      {showDetails ? (
        <View className="gap-4 rounded-2xl border border-hairline bg-surface px-4 py-4">
          <View className="flex-row items-center">
            <Text className="text-sm text-muted">{formatAgo(createdAt)}</Text>
            {counterLabel ? (
              <Text className="ml-auto text-lg font-semibold tabular-nums text-ink">
                {counterLabel}
              </Text>
            ) : null}
          </View>
          {trimmedMessage ? (
            <Text className="text-base leading-6 text-ink">{trimmedMessage}</Text>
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
            <View className="gap-1 border-t border-hairline pt-4">
              <Text className="text-xs font-medium text-subtle">Delivery</Text>
              <Text className="text-sm leading-6 text-ink">{proposedDeliveryLabel}</Text>
            </View>
          ) : null}
        </View>
      ) : (
        <Text className="text-sm text-muted">{formatAgo(createdAt)}</Text>
      )}

      <ResponderScheduleAvailability available={responderAvailable} />
    </View>
  );
}