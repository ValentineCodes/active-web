'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { conversationHref } from '@/lib/conversation-navigation';
import { useRouter } from '@/lib/navigation';
import { addHours, format } from 'date-fns';

import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { ResponseCard } from '@/components/ResponseCard';
import { ReportIssueModal } from '@/components/support/ReportIssueModal';
import { ChooseResponderSheet } from '@/components/request-flow/ChooseResponderSheet';
import { MilestonePlanCard } from '@/components/request-flow/MilestonePlanCard';
import { ExtendResponseDeadlineSheet } from '@/components/request-flow/ExtendResponseDeadlineSheet';
import { InsufficientWalletSheet } from '@/components/request-flow/InsufficientWalletSheet';
import { RequestPostMediaSection } from '@/components/request-flow/RequestPostMediaSection';
import { RequestResponseCountChip } from '@/components/activity/RequestResponseCountChip';
import { RequestCallout } from '@/components/request-flow/RequestCallout';
import { RequestCompletionCard } from '@/components/request-flow/RequestCompletionCard';
import { RequestFlowHeader } from '@/components/request-flow/RequestFlowHeader';
import { RequestMetaRow } from '@/components/request-flow/RequestMetaRow';
import { RequestOfferWhenCard } from '@/components/request-flow/RequestOfferWhenCard';
import { RequestPersonCard } from '@/components/request-flow/RequestPersonCard';
import { RequestTagsLine } from '@/components/request-flow/RequestTagsLine';
import { RequestTitleSection } from '@/components/request-flow/RequestTitleSection';
import {
  ResponderProfileSheet,
  type ResponderProfileSheetActions,
} from '@/components/request-flow/ResponderProfileSheet';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { ActivityCardListSkeleton, RequestDetailSkeleton } from '@/components/ui/content-skeletons';
import { InlineError } from '@/components/ui/StateView';
import { REQUEST_MAX_LIFETIME_HOURS } from '@/features/domain/model';
import { myRequestActivityBadge } from '@/features/requests/activity-list';
import { useOpenPreHandshakeConversation } from '@/features/requests/conversation-api';
import {
  conversationUnreadFromMap,
  useConversationUnreadByIdMap,
} from '@/features/requests/conversation-inbox-api';
import { isRequestEditable } from '@/features/requests/edit-eligibility';
import { partitionRequestResponsesForRequester } from '@/features/requests/request-response-sections';
import {
  useAcceptResponse,
  useCancelRequest,
  useDeclineResponse,
  useExtendRequest,
  useLiveRequest,
  useMyRequest,
  useOwnerExpireRequest,
  useRequestResponses,
} from '@/features/requests/requester-api';
import {
  canReuseRequest,
  isAwaitingReviewRequestView,
  isExpiredRequestView,
  reuseRequestButtonLabelForRequest,
} from '@/features/requests/reuse';
import { responseStatusBadge } from '@/features/requests/status';
import {
  MARKETPLACE_CONTENT_REPORT_ISSUES,
  REQUEST_REPORT_ISSUES,
} from '@/features/support/report-issue-options';
import { useMyWallet } from '@/features/wallet/api';
import { walletLockAmountMajor, walletTopUpPath } from '@/features/wallet/top-up';
import { isInsufficientWalletBalanceError, toUserMessage } from '@/lib/supabase/errors';
import {
  formatAgo,
  formatMoney,
  formatRequestOfferLocationLabel,
  formatDetailDeadlineRelative,
} from '@/lib/format';
import { useRememberedScroll } from '@/lib/navigation/use-remembered-scroll';
import { useRouteParam } from '@/lib/route-param';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';
import { toast } from 'sonner';
import {
  milestoneProposalItems,
  proposedMilestonesForResponseCard,
  useRequestMilestoneProposals,
  useRequestPaymentStructure,
} from '@/features/requests/milestone-api';
import { resolveAcceptMilestonePlan } from '@/features/requests/milestone-negotiation';
import { PostOverflowModals } from '@/components/social/PostOverflowModals';
import { isPostOverflowShareAction } from '@/features/social/post-overflow-constants';
import {
  overflowMenuIcons,
  type OverflowMenuAction,
} from '@/features/social/overflow-menu-actions';
import {
  consumePendingFollowUp,
  readPendingFollowUp,
  savePendingFollowUp,
} from '@/features/auth/pending-follow-up';
import { useUserId } from '@/features/auth/use-user-id';
import { usePostOverflowActions } from '@/features/social/use-post-overflow-actions';

type ResponderProfilePreview = {
  userId: string;
  displayName: string | null;
  avatarPath: string | null;
  bio: string | null;
  ratingAverage: number | null;
  ratingCount: number | null;
  completionPercent: number | null;
  identityVerified: boolean;
  pendingResponse?: {
    responseId: string;
    responderAvailable: boolean;
  };
};

type ChooseResponderPrompt = {
  displayName: string | null;
  responseId: string;
  onAccepted?: () => void;
};

type InsufficientWalletPrompt = {
  message: string;
  requiredLockMajor: number;
  responseId: string;
};

export function RequestDetailPage() {
  const router = useRouter();
  const id = useRouteParam('id');
  const scrollMemoryRef = useRememberedScroll(`screen:request:${id}`);
  const [profilePreview, setProfilePreview] = useState<ResponderProfilePreview | null>(null);
  const [reportIssueOpen, setReportIssueOpen] = useState(false);
  const [extendSheetOpen, setExtendSheetOpen] = useState(false);
  const [confirmPrompt, setConfirmPrompt] = useState<'cancel' | 'close' | null>(null);
  const [extendDeadlineAt, setExtendDeadlineAt] = useState(() => addHours(new Date(), REQUEST_MAX_LIFETIME_HOURS));
  const [chooseResponderPrompt, setChooseResponderPrompt] = useState<ChooseResponderPrompt | null>(null);
  const [insufficientWalletPrompt, setInsufficientWalletPrompt] = useState<InsufficientWalletPrompt | null>(
    null,
  );
  const walletAcceptResumeConsumed = useRef(false);

  const request = useMyRequest(id);
  const responses = useRequestResponses(id);
  const cancelRequest = useCancelRequest(id);
  const extendRequest = useExtendRequest(id);
  const ownerExpireRequest = useOwnerExpireRequest(id);
  const acceptResponse = useAcceptResponse(id);
  const declineResponse = useDeclineResponse(id);
  const openPreHandshakeChat = useOpenPreHandshakeConversation();
  const queryClient = useQueryClient();
  const unreadByConversationId = useConversationUnreadByIdMap();
  const viewerUserId = useUserId();
  const ownerOverflow = usePostOverflowActions({
    entity: 'request',
    entityId: id,
    authorUserId: viewerUserId ?? id,
    authorDisplayName: null,
    title: request.data?.title ?? 'Request',
    isOwn: true,
  });
  const wallet = useMyWallet();
  const paymentStructure = useRequestPaymentStructure(id);
  const milestoneProposals = useRequestMilestoneProposals(
    id,
    paymentStructure.data === 'milestone',
  );

  useLiveRequest(id);

  useEffect(() => {
    if (!id) return;
    void request.refetch();
    void responses.refetch();
    void wallet.refetch();
  }, [id, request.refetch, responses.refetch, wallet.refetch]);

  useEffect(() => {
    const row = request.data;
    if (!row) return;
    if (['completion_pending', 'disputed', 'no_show'].includes(row.status)) {
      router.replace(`/engagement/${id}`);
    }
  }, [id, request.data, router]);

  const dismissProfile = useCallback(() => {
    setProfilePreview(null);
  }, []);

  const discussResponse = useCallback(
    (responseId: string, conversationId: string | null) => {
      const returnTo = `/request/${id}?mine=1`;
      if (conversationId) {
        dismissProfile();
        router.push(conversationHref(conversationId, returnTo));
        return;
      }
      void openPreHandshakeChat
        .mutateAsync(responseId)
        .then((openedId) => {
          queryClient.setQueryData<NonNullable<typeof responses.data>>(
            responses.queryKey,
            (current) =>
              current?.map((row) =>
                row.response_id === responseId
                  ? { ...row, pre_handshake_conversation_id: openedId }
                  : row,
              ),
          );
          dismissProfile();
          router.push(conversationHref(openedId, returnTo));
        })
        .catch((error) => {
          toast.error(error instanceof Error ? error.message : 'Could not open chat');
        });
    },
    [dismissProfile, id, openPreHandshakeChat, queryClient, responses.queryKey, router],
  );

  const acceptResponder = useCallback(
    (responseId: string, onAccepted?: () => void) => {
      const offered = request.data?.offered_amount;
      if (offered == null) return;

      const quoted =
        responses.data?.find((row) => row.response_id === responseId)?.quoted_amount ?? null;
      const requiredLockMajor = walletLockAmountMajor({
        offeredAmount: offered,
        quotedAmount: quoted,
      });

      acceptResponse.mutate(responseId, {
        onSuccess: () => {
          setChooseResponderPrompt(null);
          onAccepted?.();
          toast.info('Helper confirmed — open the engagement for chat and details');
        },
        onError: (error) => {
          if (isInsufficientWalletBalanceError(error)) {
            dismissProfile();
            setChooseResponderPrompt(null);
            setInsufficientWalletPrompt({
              message: toUserMessage(error),
              requiredLockMajor,
              responseId,
            });
          }
        },
      });
    },
    [acceptResponse, dismissProfile, request.data?.offered_amount, responses.data],
  );

  useEffect(() => {
    if (walletAcceptResumeConsumed.current || !request.data) return;
    if (!wallet.isSuccess) return;
    const followUp = readPendingFollowUp();
    if (followUp?.kind !== 'wallet_accept_response' || followUp.requestId !== id) return;
    walletAcceptResumeConsumed.current = true;
    const { responseId } = followUp;
    consumePendingFollowUp();
    const offered = request.data.offered_amount;
    if (offered == null) return;

    const quoted =
      responses.data?.find((row) => row.response_id === responseId)?.quoted_amount ?? null;
    const requiredLockMajor = walletLockAmountMajor({
      offeredAmount: offered,
      quotedAmount: quoted,
    });

    acceptResponse.mutate(responseId, {
      onSuccess: () => {
        setChooseResponderPrompt(null);
        toast.info('Helper confirmed — open the engagement for chat and details');
      },
      onError: (error) => {
        if (isInsufficientWalletBalanceError(error)) {
          dismissProfile();
          setChooseResponderPrompt(null);
          setInsufficientWalletPrompt({
            message: toUserMessage(error),
            requiredLockMajor,
            responseId,
          });
        }
      },
    });
  }, [
    acceptResponse,
    dismissProfile,
    id,
    request.data,
    responses.data,
    wallet.isSuccess,
  ]);

  const confirmChooseResponder = useCallback(() => {
    if (!chooseResponderPrompt) return;
    const { responseId, onAccepted } = chooseResponderPrompt;

    acceptResponder(responseId, onAccepted);
  }, [
    acceptResponder,
    chooseResponderPrompt,
    milestoneProposals.data,
    paymentStructure.data,
    request.data?.offered_amount,
    responses.data,
  ]);

  const chooseResponderMilestonePreview = useMemo(() => {
    if (!chooseResponderPrompt || paymentStructure.data !== 'milestone') return null;
    if (!milestoneProposals.data || request.data?.offered_amount == null) return null;
    const quoted =
      responses.data?.find((row) => row.response_id === chooseResponderPrompt.responseId)
        ?.quoted_amount ?? null;
    const { items, totalMajor } = resolveAcceptMilestonePlan(
      milestoneProposals.data,
      chooseResponderPrompt.responseId,
      request.data.offered_amount,
      quoted,
    );
    if (items.length === 0) return null;
    return (
      <MilestonePlanCard
        paymentStructure="milestone"
        totalMajor={totalMajor}
        milestones={items}
        currency={request.data.currency}
        heading="Final milestone plan"
      />
    );
  }, [
    chooseResponderPrompt,
    milestoneProposals.data,
    paymentStructure.data,
    request.data?.currency,
    request.data?.offered_amount,
    responses.data,
  ]);

  if (showQuerySkeleton(request)) {
    return (
      <Screen className="flex min-h-0 flex-1 flex-col">
        <RequestFlowHeader title="Your request" onBack={() => router.back()} />
        <RequestDetailSkeleton />
      </Screen>
    );
  }

  const data = request.data;
  if (!data) {
    return (
      <Screen className="flex min-h-0 flex-1 flex-col">
        <RequestFlowHeader title="Your request" onBack={() => router.back()} />
        {request.isError ? (
          <div className="px-5">
            <InlineError
              message={request.error instanceof Error ? request.error.message : 'Request not found.'}
            />
          </div>
        ) : (
          <RequestDetailSkeleton />
        )}
      </Screen>
    );
  }

  if (['completion_pending', 'disputed', 'no_show'].includes(data.status)) {
    return (
      <Screen className="flex min-h-0 flex-1 flex-col">
        <RequestDetailSkeleton />
      </Screen>
    );
  }

  const badge = myRequestActivityBadge({
    status: data.status,
    expires_at: data.expires_at,
    pending_response_count: data.pending_response_count,
  });
  const isAwaitingReview = isAwaitingReviewRequestView(data.status, data.expires_at);
  const isExpiredRequest = isExpiredRequestView(data.status, data.expires_at);
  const isOpen =
    (data.status === 'posted' || data.status === 'searching') && !isAwaitingReview && !isExpiredRequest;
  const responseSections = partitionRequestResponsesForRequester(responses.data ?? [], data.status, {
    isAwaitingReview,
    isExpiredRequest,
  });
  const pending = responseSections.selectablePending;
  const acceptedProvider = responseSections.accepted;
  const amount = data.offered_amount !== null ? formatMoney(data.offered_amount, data.currency) : null;
  const metaTime = formatAgo(data.updated_at ?? data.created_at);
  const reuseLabel = canReuseRequest(data.status, data.expires_at)
    ? reuseRequestButtonLabelForRequest(data.status, data.expires_at)
    : null;

  const submitCancel = () => {
    cancelRequest.mutate(undefined, {
      onSuccess: () => {
        setConfirmPrompt(null);
        toast.success('Request cancelled');
      },
    });
  };

  const canEdit = isRequestEditable({
    status: data.status,
    expires_at: data.expires_at,
    accepted_at: data.accepted_at,
    pending_response_count: data.pending_response_count,
    is_editable: data.is_editable,
  });

  const showRequestReport =
    data.status === 'completed' || data.status === 'cancelled' || isExpiredRequest;
  const shareMenuActions = ownerOverflow.menuActions.filter(isPostOverflowShareAction);

  const appendReportIssue = (actions: OverflowMenuAction[]) => {
    if (!showRequestReport) return actions;
    return [
      ...actions,
      {
        label: 'Report',
        icon: overflowMenuIcons.reportIssue,
        onPress: () => setReportIssueOpen(true),
      },
    ];
  };

  const menuActionsFrom = (actions: OverflowMenuAction[]) =>
    actions.length > 0 ? actions : undefined;

  const menuActions = isOpen
    ? menuActionsFrom(
        appendReportIssue([
          ...shareMenuActions,
          ...(canEdit
            ? [
                {
                  label: 'Edit',
                  icon: overflowMenuIcons.edit,
                  onPress: () => router.push(`/request/new?edit=${id}`),
                },
              ]
            : []),
          {
            label: 'Cancel',
            icon: overflowMenuIcons.cancel,
            destructive: true as const,
            onPress: () => setConfirmPrompt('cancel'),
          },
        ]),
      )
    : isAwaitingReview
      ? menuActionsFrom(
          appendReportIssue([
            ...shareMenuActions,
            {
              label: 'Cancel',
              icon: overflowMenuIcons.cancel,
              destructive: true as const,
              onPress: () => setConfirmPrompt('cancel'),
            },
          ]),
        )
      : menuActionsFrom(appendReportIssue([...shareMenuActions]));

  const openExtendDeadline = () => {
    setExtendDeadlineAt(addHours(new Date(), REQUEST_MAX_LIFETIME_HOURS));
    setExtendSheetOpen(true);
  };

  const submitExtendDeadline = () => {
    if (extendDeadlineAt.getTime() <= Date.now() + 5 * 60 * 1000) {
      toast.warning('Choose a deadline at least 5 minutes from now.');
      return;
    }

    extendRequest.mutate(extendDeadlineAt, {
      onSuccess: () => {
        setExtendSheetOpen(false);
        toast.success('Request extended for new responses');
      },
    });
  };

  const submitExpireRequest = () => {
    ownerExpireRequest.mutate(undefined, {
      onSuccess: () => {
        setConfirmPrompt(null);
        toast.success('Request closed');
      },
    });
  };

  type ListedResponse = NonNullable<typeof responses.data>[number];

  const responderProfileFromResponse = (
    response: ListedResponse,
    allowSelection: boolean,
  ): ResponderProfilePreview => ({
    userId: response.responder_id,
    displayName: response.display_name,
    avatarPath: response.avatar_path,
    bio: response.bio,
    ratingAverage: response.rating_average,
    ratingCount: response.rating_count,
    completionPercent: response.completion_percent,
    identityVerified: Boolean(response.identity_verified),
    pendingResponse: allowSelection
      ? {
          responseId: response.response_id,
          responderAvailable: Boolean(response.responder_available),
        }
      : undefined,
  });

  const renderResponseCard = (
    response: ListedResponse,
    options: {
      allowSelection: boolean;
      statusLabel?: string;
      statusTone?: 'neutral' | 'brand' | 'active' | 'danger' | 'warning' | 'info';
    },
  ) => {
    const proposedMilestonePlan =
      paymentStructure.data === 'milestone' && data.offered_amount != null
        ? proposedMilestonesForResponseCard(
            milestoneProposals.data,
            response.response_id,
            data.offered_amount,
            response.quoted_amount,
          )
        : null;

    return (
      <ResponseCard
        key={response.response_id}
        displayName={response.display_name}
        avatarPath={response.avatar_path}
        ratingAverage={response.rating_average}
        ratingCount={response.rating_count}
        onViewProfile={() =>
          setProfilePreview(responderProfileFromResponse(response, options.allowSelection))
        }
        message={response.message}
        quotedAmount={response.quoted_amount}
        requesterOffer={data.offered_amount}
        currency={data.currency}
        createdAt={response.created_at}
        responderAvailable={Boolean(response.responder_available)}
        statusLabel={options.statusLabel}
        statusTone={options.statusTone}
        proposedMilestones={proposedMilestonePlan?.items}
        proposedMilestoneTotalMajor={proposedMilestonePlan?.totalMajor}
        proposedDeliveryDurationValue={response.proposed_delivery_duration_value}
        proposedDeliveryDurationUnit={response.proposed_delivery_duration_unit}
        proposedDeliveryAt={response.proposed_delivery_at}
        proposedDeliveryTimezone={response.proposed_delivery_timezone}
        onDiscussPress={
          options.allowSelection
            ? () =>
                discussResponse(response.response_id, response.pre_handshake_conversation_id)
            : undefined
        }
        discussLoading={
          options.allowSelection &&
          openPreHandshakeChat.isPending &&
          openPreHandshakeChat.variables === response.response_id
        }
        discussUnreadCount={conversationUnreadFromMap(
          unreadByConversationId,
          response.pre_handshake_conversation_id,
        )}
      />
    );
  };

  const showResponsePanels =
    isOpen ||
    isAwaitingReview ||
    responseSections.hasActiveEngagement ||
    responseSections.declined.length > 0;

  const profileSheetActions: ResponderProfileSheetActions | undefined =
    profilePreview?.pendingResponse && responseSections.canAccept
      ? {
          responderAvailable: profilePreview.pendingResponse.responderAvailable,
          acceptLoading: acceptResponse.isPending,
          declineLoading: declineResponse.isPending,
          onDecline: (reason) =>
            declineResponse.mutate(
              { responseId: profilePreview.pendingResponse!.responseId, reason },
              {
                onSuccess: () => {
                  dismissProfile();
                  toast.success('Declined');
                },
              },
            ),
          onAccept: () => {
            const responseId = profilePreview.pendingResponse!.responseId;
            setChooseResponderPrompt({
              displayName: profilePreview.displayName,
              responseId,
              onAccepted: dismissProfile,
            });
            dismissProfile();
          },
        }
      : undefined;

  return (
    <Screen className="flex min-h-0 flex-1 flex-col">
      <RequestFlowHeader
        title="Your request"
        onBack={() => router.back()}
        menuActions={menuActions}
      />

      <div ref={scrollMemoryRef} className="min-h-0 flex-1 overflow-y-auto p-5 pb-12">
        <div className="flex flex-col gap-6">
        <RequestMetaRow badgeLabel={badge.label} badgeTone={badge.tone} trailing={metaTime} />

        <RequestTitleSection title={data.title} description={data.description} />

        <RequestPostMediaSection
          attachmentPath={data.attachment_path}
          videoPath={data.video_path}
          videoPosterPath={data.video_poster_path}
        />

        {amount ? (
          <RequestOfferWhenCard
            amount={amount}
            whenLabel={formatDetailDeadlineRelative(data.scheduled_for)}
            whenDetail={formatDetailDeadlineRelative(data.scheduled_for)}
            locationLabel={formatRequestOfferLocationLabel(data.location_label, null)}
          />
        ) : null}

        {paymentStructure.data === 'milestone' && data.offered_amount != null ? (
          <MilestonePlanCard
            paymentStructure="milestone"
            totalMajor={data.offered_amount}
            milestones={milestoneProposalItems(
              milestoneProposals.data?.find(
                (row) => row.response_id === null && row.status === 'draft',
              ) ?? null,
            )}
            currency={data.currency}
            helperNote="The full offer locks from your wallet when you choose a helper. Each milestone pays out after you approve it."
          />
        ) : null}

        <RequestTagsLine slugs={data.tag_slugs} />

        {data.status === 'disputed' ? (
          <RequestCallout tone="danger" title="Issue reported">
            <p className="text-sm text-muted">Active support is reviewing the issue.</p>
          </RequestCallout>
        ) : null}

        {data.status === 'completed' && !data.is_rated ? (
          <Button label="Rate them" size="lg" onClick={() => router.push(`/rate/${id}`)} />
        ) : null}

        {data.status === 'completed' && data.is_rated && acceptedProvider ? (
          <RequestPersonCard
            avatarPath={acceptedProvider.avatar_path}
            name={acceptedProvider.display_name}
            ratingAverage={acceptedProvider.rating_average}
            ratingCount={acceptedProvider.rating_count}
            onPress={() =>
              setProfilePreview({
                userId: acceptedProvider.responder_id,
                displayName: acceptedProvider.display_name,
                avatarPath: acceptedProvider.avatar_path,
                bio: acceptedProvider.bio,
                ratingAverage: acceptedProvider.rating_average,
                ratingCount: acceptedProvider.rating_count,
                completionPercent: acceptedProvider.completion_percent,
                identityVerified: Boolean(acceptedProvider.identity_verified),
              })
            }
          />
        ) : null}

        {data.status === 'completed' ? (
          <RequestCompletionCard
            completedAtLabel={
              data.completed_at
                ? format(new Date(data.completed_at), "EEEE, d MMM 'at' h:mm a")
                : 'Completed'
            }
            ratingStars={data.my_rating_stars}
            ratingComment={data.my_rating_comment}
          />
        ) : null}

        {reuseLabel && (data.status === 'completed' || isExpiredRequest) ? (
          <Button
            label={reuseLabel}
            size="lg"
            variant={data.status === 'completed' ? 'secondary' : 'primary'}
            onClick={() => router.push(`/request/new?from=${id}`)}
          />
        ) : null}

        {isAwaitingReview ? (
          <RequestCallout tone="warning" title="Awaiting review">
            <p className="text-base text-muted">
              The response window ended. Review responses below, extend for more responses, or close
              the request.
            </p>
          </RequestCallout>
        ) : null}

        {isExpiredRequest ? (
          <RequestCallout tone="warning" title="Expired">
            <p className="text-base text-muted">
              Nobody was connected in time. Send a new one when you are ready.
            </p>
          </RequestCallout>
        ) : null}

        {isAwaitingReview ? (
          <div className="flex flex-row gap-3">
            <Button
              label="Close request"
              variant="secondary"
              className="flex-1"
              size="lg"
              onClick={() => setConfirmPrompt('close')}
              loading={ownerExpireRequest.isPending}
            />
            <Button
              label="Extend"
              className="flex-1"
              size="lg"
              onClick={openExtendDeadline}
              loading={extendRequest.isPending}
            />
          </div>
        ) : null}

        {responseSections.hasActiveEngagement && acceptedProvider ? (
          <div className="flex flex-col gap-4">
            <Button
              label="Open engagement"
              size="lg"
              corner="2xl"
              onClick={() => router.push(`/engagement/${id}`)}
            />
            {renderResponseCard(acceptedProvider, {
              allowSelection: false,
              statusLabel: 'Active helper',
              statusTone: 'active',
            })}
          </div>
        ) : null}

        {showResponsePanels ? (
          <div className="flex flex-col gap-6">
            {isOpen || isAwaitingReview ? (
              <div className="flex flex-col gap-4">
                <RequestResponseCountChip count={pending.length} size="md" />

                {responses.isPending && !responses.data ? (
                  <ActivityCardListSkeleton count={2} variant="response" />
                ) : null}

                {responses.isSuccess &&
                pending.length === 0 &&
                !responseSections.hasActiveEngagement ? (
                  <p className="text-base text-muted">
                    Your request is visible to people nearby. They see approximate distance, not your
                    exact location.
                  </p>
                ) : null}

                {acceptResponse.isError &&
                acceptResponse.error &&
                !isInsufficientWalletBalanceError(acceptResponse.error) ? (
                  <InlineError error={acceptResponse.error} />
                ) : null}

                {pending.map((response) => renderResponseCard(response, { allowSelection: true }))}

                {cancelRequest.isError ? <InlineError error={cancelRequest.error} /> : null}
                {extendRequest.isError ? <InlineError error={extendRequest.error} /> : null}
                {ownerExpireRequest.isError ? <InlineError error={ownerExpireRequest.error} /> : null}
              </div>
            ) : null}

            {responseSections.referencePending.length > 0 ? (
              <div className="flex flex-col gap-4">
                <p className="text-lg font-bold text-ink">Other offers</p>
                <p className="text-base text-muted">
                  These helpers responded earlier. You can choose one if your engagement ends.
                </p>
                {responseSections.referencePending.map((response) =>
                  renderResponseCard(response, {
                    allowSelection: false,
                    statusLabel: 'Saved offer',
                    statusTone: 'info',
                  }),
                )}
              </div>
            ) : null}

            {responseSections.declined.length > 0 ? (
              <div className="flex flex-col gap-4">
                <p className="text-lg font-bold text-ink">Declined offers</p>
                {responseSections.declined.map((response) => {
                  const statusBadge = responseStatusBadge('declined');
                  return renderResponseCard(response, {
                    allowSelection: false,
                    statusLabel: statusBadge.label,
                    statusTone: statusBadge.tone,
                  });
                })}
              </div>
            ) : null}
          </div>
        ) : null}
        </div>
      </div>

      <ExtendResponseDeadlineSheet
        open={extendSheetOpen}
        onClose={() => setExtendSheetOpen(false)}
        deadlineAt={extendDeadlineAt}
        onDeadlineAtChange={setExtendDeadlineAt}
        onExtend={submitExtendDeadline}
        extendLoading={extendRequest.isPending}
      />

      <PostOverflowModals
        reportOpen={ownerOverflow.reportOpen}
        onReportClose={() => ownerOverflow.setReportOpen(false)}
        onReportSubmit={({ issueId, comment }) => ownerOverflow.submitReport(issueId, comment)}
        reportIssues={MARKETPLACE_CONTENT_REPORT_ISSUES}
        blockOpen={ownerOverflow.blockOpen}
        onBlockClose={() => ownerOverflow.setBlockOpen(false)}
        onBlockConfirm={() => ownerOverflow.confirmBlock()}
        blockTargetLabel={ownerOverflow.blockTargetLabel}
        blockPending={ownerOverflow.blockPending}
      />

      <ReportIssueModal
        open={reportIssueOpen}
        issues={REQUEST_REPORT_ISSUES}
        onClose={() => setReportIssueOpen(false)}
        onSubmit={(_payload) => toast.success('Thanks — we received your report')}
      />

      <ResponderProfileSheet
        open={profilePreview != null}
        onClose={dismissProfile}
        userId={profilePreview?.userId}
        displayName={profilePreview?.displayName ?? null}
        avatarPath={profilePreview?.avatarPath ?? null}
        bio={profilePreview?.bio}
        ratingAverage={profilePreview?.ratingAverage ?? null}
        ratingCount={profilePreview?.ratingCount ?? null}
        completionPercent={profilePreview?.completionPercent}
        responseActions={profileSheetActions}
      />

      <ChooseResponderSheet
        open={chooseResponderPrompt !== null}
        displayName={chooseResponderPrompt?.displayName ?? null}
        confirmLoading={acceptResponse.isPending}
        milestonePayments={paymentStructure.data === 'milestone'}
        planPreview={chooseResponderMilestonePreview}
        onClose={() => {
          if (acceptResponse.isPending) return;
          setChooseResponderPrompt(null);
        }}
        onConfirm={confirmChooseResponder}
      />

      <ConfirmSheet
        open={confirmPrompt === 'cancel'}
        icon="close-circle-outline"
        title="Cancel request?"
        cancelLabel="Keep request"
        confirmLabel="Cancel request"
        loading={cancelRequest.isPending}
        errorMessage={cancelRequest.isError ? toUserMessage(cancelRequest.error) : null}
        onClose={() => setConfirmPrompt(null)}
        onConfirm={submitCancel}
      >
        <p>Anyone who responded will be told it is no longer open.</p>
      </ConfirmSheet>

      <ConfirmSheet
        open={confirmPrompt === 'close'}
        icon="lock-closed-outline"
        title="Close this request?"
        cancelLabel="Keep open"
        confirmLabel="Close request"
        loading={ownerExpireRequest.isPending}
        errorMessage={ownerExpireRequest.isError ? toUserMessage(ownerExpireRequest.error) : null}
        onClose={() => setConfirmPrompt(null)}
        onConfirm={submitExpireRequest}
      >
        <p>It will stop accepting new responses. You can still view responses and history.</p>
      </ConfirmSheet>

      <InsufficientWalletSheet
        open={insufficientWalletPrompt !== null}
        onClose={() => setInsufficientWalletPrompt(null)}
        onAddMoney={() => {
          const prompt = insufficientWalletPrompt;
          if (!prompt) return;
          savePendingFollowUp({
            kind: 'wallet_accept_response',
            requestId: id,
            responseId: prompt.responseId,
          });
          setInsufficientWalletPrompt(null);
          router.push(
            walletTopUpPath({
              returnTo: `/request/${id}`,
              requiredLockMajor: prompt.requiredLockMajor,
              availableMajor: wallet.data?.available ?? 0,
            }),
          );
        }}
      />
    </Screen>
  );
}
