'use client';

import { RequestPostMediaSection } from '@/components/request-flow/RequestPostMediaSection';
import { RequestMetaRow } from '@/components/request-flow/RequestMetaRow';
import { RequestOfferWhenCard } from '@/components/request-flow/RequestOfferWhenCard';
import { RequestPersonCard } from '@/components/request-flow/RequestPersonCard';
import { RequestTagsLine } from '@/components/request-flow/RequestTagsLine';
import { RequestTitleSection } from '@/components/request-flow/RequestTitleSection';
import { MilestonePlanCard } from '@/components/request-flow/MilestonePlanCard';
import type { MilestoneProposalItem, PaymentStructure } from '@/features/requests/milestones';
import type { RespondableRequest } from '@/features/requests/responses-api';
import { nearbyRequestBadge } from '@/features/requests/status';
import {
  formatAgo,
  formatMoney,
  formatRequestOfferLocationLabel,
  formatDetailDeadlineRelative,
} from '@/lib/format';

type Props = {
  request: RespondableRequest;
  existingResponse?: boolean;
  onRequesterPress?: () => void;
  onRequesterDiscussPress?: () => void;
  requesterDiscussLoading?: boolean;
  paymentStructure?: PaymentStructure;
  milestoneItems?: MilestoneProposalItem[];
  milestoneHeading?: string;
  milestoneVariant?: 'default' | 'proposed';
  milestoneTotalMajor?: number;
};

/** Respond / pending-response detail — matches mobile request mocks. */
export function RequestHelpSummary({
  request,
  existingResponse,
  onRequesterPress,
  onRequesterDiscussPress,
  requesterDiscussLoading,
  paymentStructure = 'single',
  milestoneItems = [],
  milestoneHeading = 'Milestone payment plan',
  milestoneVariant = 'default',
  milestoneTotalMajor,
}: Props) {
  const amount =
    request.offered_amount !== null ? formatMoney(request.offered_amount, request.currency) : null;

  const badge = nearbyRequestBadge(Boolean(existingResponse));

  return (
    <div className="flex flex-col gap-5">
      <RequestMetaRow
        badgeLabel={badge.label}
        badgeTone={badge.tone}
        trailing={formatAgo(request.posted_at)}
      />

      <RequestTitleSection title={request.title} description={request.description} />

      <RequestPostMediaSection
        attachmentPath={request.attachment_path}
        videoPath={request.video_path}
        videoPosterPath={request.video_poster_path}
      />

      {amount ? (
        <RequestOfferWhenCard
          amount={amount}
          whenLabel={formatDetailDeadlineRelative(request.scheduled_for)}
          whenDetail={formatDetailDeadlineRelative(request.scheduled_for)}
          locationLabel={formatRequestOfferLocationLabel(request.location_label, request.distance_m)}
        />
      ) : null}

      {paymentStructure === 'milestone' &&
      request.offered_amount != null &&
      !existingResponse &&
      milestoneItems.length >= 2 ? (
        <MilestonePlanCard
          paymentStructure="milestone"
          totalMajor={milestoneTotalMajor ?? request.offered_amount}
          milestones={milestoneItems}
          currency={request.currency}
          heading={milestoneHeading}
          variant={milestoneVariant}
        />
      ) : null}

      <RequestTagsLine slugs={request.tag_slugs} />

      {request.requester_display_name ? (
        <RequestPersonCard
          avatarSize="sm"
          avatarPath={request.requester_avatar_path}
          name={request.requester_display_name}
          ratingAverage={request.requester_rating_average}
          ratingCount={request.requester_rating_count}
          completionPercent={request.requester_completion_percent}
          onPress={onRequesterPress}
          onDiscussPress={onRequesterDiscussPress}
          discussLoading={requesterDiscussLoading}
        />
      ) : null}
    </div>
  );
}
