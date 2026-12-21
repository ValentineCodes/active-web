import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { addHours, format, set } from 'date-fns';
import type { BottomSheetModal } from '@gorhom/bottom-sheet';

import { PersonProfileBottomSheet } from '@/components/PersonProfileBottomSheet';
import { ChooseResponderSheet } from '@/components/request-flow/ChooseResponderSheet';
import { MilestonePlanCard } from '@/components/request-flow/MilestonePlanCard';
import { resolveAcceptMilestonePlan } from '@/components/request-flow/ResponseMilestoneSection';
import {
  ExtendResponseDeadlineSheet,
  type ExtendResponseDeadlineSheetHandle,
} from '@/components/request-flow/ExtendResponseDeadlineSheet';
import { InsufficientWalletSheet } from '@/components/request-flow/InsufficientWalletSheet';
import { ReportIssueModal } from '@/components/ReportIssueModal';
import { RequestPostMediaSection } from '@/components/request-flow/RequestPostMediaSection';
import { RequestCallout } from '@/components/request-flow/RequestCallout';
import { RequestCompletionCard } from '@/components/request-flow/RequestCompletionCard';
import { RequestFlowHeader } from '@/components/request-flow/RequestFlowHeader';
import { RequestMetaRow } from '@/components/request-flow/RequestMetaRow';
import { RequestOfferWhenCard } from '@/components/request-flow/RequestOfferWhenCard';
import { RequestPersonCard } from '@/components/request-flow/RequestPersonCard';
import { RequestTagsLine } from '@/components/request-flow/RequestTagsLine';
import { RequestTitleSection } from '@/components/request-flow/RequestTitleSection';
import { ResponseCard } from '@/components/ResponseCard';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { ActivityCardListSkeleton, RequestDetailSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { useQueryErrorToast } from '@/lib/query/use-query-error-toast';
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
import { useOpenPreHandshakeConversation } from '@/features/requests/conversation-api';
import {
  conversationUnreadFromMap,
  useConversationUnreadByIdMap,
} from '@/features/requests/conversation-inbox-api';
import { myRequestActivityBadge } from '@/features/requests/activity-list';
import { partitionRequestResponsesForRequester } from '@/features/requests/request-response-sections';
import { responseStatusBadge } from '@/features/requests/status';
import { isRequestEditable } from '@/features/requests/edit-eligibility';
import {
  canReuseRequest,
  isAwaitingReviewRequestView,
  isExpiredRequestView,
  reuseRequestButtonLabelForRequest,
} from '@/features/requests/reuse';
import { REQUEST_MAX_LIFETIME_HOURS } from '@/features/domain/model';
import {
  formatAgo,
  formatMoney,
  formatRequestOfferLocationLabel,
  formatWhenHome,
  formatWhenRequestCard,
} from '@/lib/format';
import { markRequestResponseNotificationsRead } from '@/features/notifications/inbox';
import { REQUEST_REPORT_ISSUES } from '@/features/support/report-issue-options';
import { usePullToRefresh } from '@/lib/query/use-pull-to-refresh';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';
import { showAppToast } from '@/lib/toast';
import { queryKeys } from '@/lib/query/keys';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMyWallet } from '@/features/wallet/api';
import { isInsufficientWalletBalanceError, toUserMessage } from '@/lib/supabase/errors';
import {
  consumePendingFollowUp,
  readPendingFollowUp,
  savePendingFollowUp,
} from '@/features/auth/pending-follow-up';
import { openWalletTopUp, walletLockAmountMajor } from '@/features/wallet/top-up';
import {
  milestoneProposalItems,
  proposedMilestonesForResponseCard,
  useRequestMilestoneProposals,
  useRequestPaymentStructure,
} from '@/features/requests/milestone-api';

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

export default function RequestDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const profileSheetRef = useRef<BottomSheetModal>(null);
  const extendDeadlineSheetRef = useRef<ExtendResponseDeadlineSheetHandle>(null);
  const reopenExtendSheetAfterPickerRef = useRef(false);
  const [profilePreview, setProfilePreview] = useState<ResponderProfilePreview | null>(null);
  const [reportIssueOpen, setReportIssueOpen] = useState(false);
  const [chooseResponderPrompt, setChooseResponderPrompt] = useState<ChooseResponderPrompt | null>(null);
  const [insufficientWalletPrompt, setInsufficientWalletPrompt] = useState<InsufficientWalletPrompt | null>(
    null,
  );
  const walletAcceptResumeConsumed = useRef(false);

  const request = useMyRequest(id);
  const responses = useRequestResponses(id);
  useQueryErrorToast(request, { enabled: request.isError && !request.data });
  useQueryErrorToast(responses, { enabled: responses.isError && !responses.data });
  const cancelRequest = useCancelRequest(id);
  const extendRequest = useExtendRequest(id);
  const ownerExpireRequest = useOwnerExpireRequest(id);
  const acceptResponse = useAcceptResponse(id);
  const declineResponse = useDeclineResponse(id);
  const [extendDeadlineAt, setExtendDeadlineAt] = useState(() =>
    addHours(new Date(), REQUEST_MAX_LIFETIME_HOURS),
  );
  const [extendIosPicker, setExtendIosPicker] = useState<'date' | 'time' | null>(null);
  const [extendIosPickerDraft, setExtendIosPickerDraft] = useState(() =>
    addHours(new Date(), REQUEST_MAX_LIFETIME_HOURS),
  );
  const safeInsets = useSafeAreaInsets();

  const extendDeadlineDateLabel = useMemo(
    () => format(extendDeadlineAt, 'EEEE, d MMM'),
    [extendDeadlineAt],
  );
  const extendDeadlineTimeLabel = useMemo(
    () => format(extendDeadlineAt, 'h:mm a'),
    [extendDeadlineAt],
  );
  const openPreHandshakeChat = useOpenPreHandshakeConversation();
  const unreadByConversationId = useConversationUnreadByIdMap();
  const queryClient = useQueryClient();
  const wallet = useMyWallet();
  const paymentStructure = useRequestPaymentStructure(id);
  const milestoneProposals = useRequestMilestoneProposals(
    id,
    paymentStructure.data === 'milestone',
  );

  useLiveRequest(id);

  const dismissProfileSheet = useCallback(() => {
    profileSheetRef.current?.dismiss();
    setProfilePreview(null);
  }, []);

  const discussResponse = useCallback(
    (responseId: string, conversationId: string | null) => {
      if (conversationId) {
        dismissProfileSheet();
        router.push(`/messages/${conversationId}`);
        return;
      }
      openPreHandshakeChat.mutate(responseId, {
        onSuccess: (openedId) => {
          queryClient.setQueryData<NonNullable<typeof responses.data>>(
            responses.queryKey,
            (current) =>
              current?.map((row) =>
                row.response_id === responseId
                  ? { ...row, pre_handshake_conversation_id: openedId }
                  : row,
              ),
          );
          dismissProfileSheet();
          router.push(`/messages/${openedId}`);
        },
        onError: (error) => {
          showAppToast(error instanceof Error ? error.message : 'Could not open chat', 'warning');
        },
      });
    },
    [dismissProfileSheet, openPreHandshakeChat, queryClient, responses.queryKey],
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
          showAppToast('Helper confirmed — open the engagement for chat and details', 'info');
        },
        onError: (error) => {
          if (isInsufficientWalletBalanceError(error)) {
            dismissProfileSheet();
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
    [acceptResponse, dismissProfileSheet, request.data?.offered_amount, responses.data],
  );

  const confirmChooseResponder = useCallback(() => {
    if (!chooseResponderPrompt) return;
    const { responseId, onAccepted } = chooseResponderPrompt;

    acceptResponder(responseId, onAccepted);
  }, [acceptResponder, chooseResponderPrompt]);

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

  useFocusEffect(
    useCallback(() => {
      void wallet.refetch();
      void markRequestResponseNotificationsRead(id).then(() => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.notificationUnreadCount });
        void queryClient.invalidateQueries({ queryKey: queryKeys.notificationInbox });
      });
    }, [id, queryClient, wallet]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!id || walletAcceptResumeConsumed.current || !request.data || !wallet.isSuccess) return;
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
          showAppToast('Helper confirmed — open the engagement for chat and details', 'info');
        },
        onError: (error) => {
          if (isInsufficientWalletBalanceError(error)) {
            dismissProfileSheet();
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
      dismissProfileSheet,
      id,
      request.data,
      responses.data,
      wallet.isSuccess,
    ]),
  );

  const onPullRefresh = useCallback(
    () => Promise.all([request.refetch(), responses.refetch()]),
    [request, responses],
  );
  const { refreshing, onRefresh } = usePullToRefresh(onPullRefresh);

  useEffect(() => {
    if (profilePreview) profileSheetRef.current?.present();
  }, [profilePreview]);

  const openResponderProfile = (preview: ResponderProfilePreview) => {
    setProfilePreview(preview);
  };

  const finishExtendPickerFlow = useCallback(() => {
    setExtendIosPicker(null);
    if (!reopenExtendSheetAfterPickerRef.current) return;
    reopenExtendSheetAfterPickerRef.current = false;
    requestAnimationFrame(() => {
      extendDeadlineSheetRef.current?.present();
    });
  }, []);

  const runAfterExtendSheetDismissed = useCallback((run: () => void) => {
    reopenExtendSheetAfterPickerRef.current = true;
    extendDeadlineSheetRef.current?.dismiss();
    setTimeout(run, 350);
  }, []);

  const openExtendDatePicker = useCallback(() => {
    runAfterExtendSheetDismissed(() => {
      if (Platform.OS === 'android') {
        DateTimePickerAndroid.open({
          value: extendDeadlineAt,
          mode: 'date',
          minimumDate: new Date(),
          maximumDate: addHours(new Date(), REQUEST_MAX_LIFETIME_HOURS),
          onDismiss: finishExtendPickerFlow,
          onChange: (event, date) => {
            if (event.type === 'dismissed') {
              finishExtendPickerFlow();
              return;
            }
            if (event.type !== 'set' || !date) return;
            setExtendDeadlineAt((prev) =>
              set(prev, {
                year: date.getFullYear(),
                month: date.getMonth(),
                date: date.getDate(),
              }),
            );
            finishExtendPickerFlow();
          },
        });
        return;
      }

      setExtendIosPickerDraft(extendDeadlineAt);
      setExtendIosPicker('date');
    });
  }, [extendDeadlineAt, finishExtendPickerFlow, runAfterExtendSheetDismissed]);

  const openExtendTimePicker = useCallback(() => {
    runAfterExtendSheetDismissed(() => {
      if (Platform.OS === 'android') {
        DateTimePickerAndroid.open({
          value: extendDeadlineAt,
          mode: 'time',
          onDismiss: finishExtendPickerFlow,
          onChange: (event, date) => {
            if (event.type === 'dismissed') {
              finishExtendPickerFlow();
              return;
            }
            if (event.type !== 'set' || !date) return;
            setExtendDeadlineAt((prev) =>
              set(prev, {
                hours: date.getHours(),
                minutes: date.getMinutes(),
                seconds: 0,
                milliseconds: 0,
              }),
            );
            finishExtendPickerFlow();
          },
        });
        return;
      }

      setExtendIosPickerDraft(extendDeadlineAt);
      setExtendIosPicker('time');
    });
  }, [extendDeadlineAt, finishExtendPickerFlow, runAfterExtendSheetDismissed]);

  const confirmExtendIosPicker = useCallback(() => {
    if (extendIosPicker === 'date') {
      setExtendDeadlineAt((prev) =>
        set(prev, {
          year: extendIosPickerDraft.getFullYear(),
          month: extendIosPickerDraft.getMonth(),
          date: extendIosPickerDraft.getDate(),
        }),
      );
    } else if (extendIosPicker === 'time') {
      setExtendDeadlineAt((prev) =>
        set(prev, {
          hours: extendIosPickerDraft.getHours(),
          minutes: extendIosPickerDraft.getMinutes(),
          seconds: 0,
          milliseconds: 0,
        }),
      );
    }
    finishExtendPickerFlow();
  }, [extendIosPicker, extendIosPickerDraft, finishExtendPickerFlow]);

  if (showQuerySkeleton(request)) {
    return (
      <Screen>
        <RequestFlowHeader title="Your request" onBack={() => router.back()} />
        <RequestDetailSkeleton />
      </Screen>
    );
  }

  const data = request.data;
  if (!data) {
    return (
      <Screen>
        <RequestFlowHeader title="Your request" onBack={() => router.back()} />
        {request.isError ? (
          <View className="px-5 pt-4">
            <InlineError error={request.error} onRetry={() => void request.refetch()} />
          </View>
        ) : (
          <RequestDetailSkeleton />
        )}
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
    (data.status === 'posted' || data.status === 'searching') &&
    !isAwaitingReview &&
    !isExpiredRequest;
  const responseSections = partitionRequestResponsesForRequester(
    responses.data ?? [],
    data.status,
    {
      isAwaitingReview,
      isExpiredRequest,
    },
  );
  const pending = responseSections.selectablePending;
  const redirectsToEngagement = ['completion_pending', 'disputed', 'no_show'].includes(data.status);
  const reuseLabel = canReuseRequest(data.status, data.expires_at)
    ? reuseRequestButtonLabelForRequest(data.status, data.expires_at)
    : null;

  const amount =
    data.offered_amount !== null ? formatMoney(data.offered_amount, data.currency) : null;
  const metaTime = formatAgo(data.updated_at ?? data.created_at);
  const acceptedProvider = responseSections.accepted;

  const confirmCancel = () =>
    Alert.alert('Cancel request?', 'Anyone who responded will be told it is no longer open.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel request',
        style: 'destructive',
        onPress: () =>
          cancelRequest.mutate(undefined, {
            onSuccess: () => showAppToast('Request cancelled'),
          }),
      },
    ]);

  const canEdit = isRequestEditable({
    status: data.status,
    expires_at: data.expires_at,
    accepted_at: data.accepted_at,
    pending_response_count: data.pending_response_count,
    is_editable: data.is_editable,
  });

  const menuActions = isOpen
    ? [
        ...(canEdit
          ? [{ label: 'Edit Request', onPress: () => router.push(`/request/edit/${id}`) }]
          : []),
        { label: 'Cancel request', destructive: true, onPress: confirmCancel },
      ]
    : isAwaitingReview
      ? [{ label: 'Cancel request', destructive: true, onPress: confirmCancel }]
      : undefined;

  const openExtendDeadline = () => {
    setExtendDeadlineAt(addHours(new Date(), REQUEST_MAX_LIFETIME_HOURS));
    extendDeadlineSheetRef.current?.present();
  };

  const submitExtendDeadline = () => {
    if (extendDeadlineAt.getTime() <= Date.now() + 5 * 60 * 1000) {
      showAppToast('Choose a deadline at least 5 minutes from now.', 'warning');
      return;
    }

    extendRequest.mutate(extendDeadlineAt, {
      onSuccess: () => {
        extendDeadlineSheetRef.current?.dismiss();
        showAppToast('Request extended for new responses');
      },
    });
  };

  const confirmExpireRequest = () =>
    Alert.alert(
      'Close this request?',
      'It will stop accepting new responses. You can still view responses and history.',
      [
        { text: 'Keep open', style: 'cancel' },
        {
          text: 'Close request',
          style: 'destructive',
          onPress: () =>
            ownerExpireRequest.mutate(undefined, {
              onSuccess: () => showAppToast('Request closed'),
            }),
        },
      ],
    );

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
    identityVerified: response.identity_verified,
    pendingResponse: allowSelection
      ? {
          responseId: response.response_id,
          responderAvailable: response.responder_available,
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
        completionPercent={response.completion_percent}
        identityVerified={response.identity_verified}
        onViewProfile={() =>
          openResponderProfile(responderProfileFromResponse(response, options.allowSelection))
        }
        message={response.message}
        quotedAmount={response.quoted_amount}
        requesterOffer={data.offered_amount}
        currency={data.currency}
        createdAt={response.created_at}
        responderAvailable={response.responder_available}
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

  if (redirectsToEngagement) {
    return <Redirect href={`/engagement/${id}`} />;
  }

  return (
    <Screen>
      <RequestFlowHeader
        title="Your request"
        onBack={() => router.back()}
        menuActions={menuActions}
      />

      <ScrollView
        contentContainerClassName="gap-6 p-5 pb-12"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <RequestMetaRow badgeLabel={badge.label} badgeTone={badge.tone} trailing={metaTime} />

        <RequestTitleSection title={data.title} description={data.description} />

        <RequestPostMediaSection
          attachmentPath={data.attachment_path}
          videoPath={data.video_path}
        />

        {amount ? (
          <RequestOfferWhenCard
            amount={amount}
            whenLabel={formatWhenRequestCard(data.scheduled_for)}
            whenDetail={formatWhenHome(data.scheduled_for)}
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
            <Text className="text-sm text-muted">Active support is reviewing the issue.</Text>
          </RequestCallout>
        ) : null}

        {data.status === 'completed' && !data.is_rated ? (
          <Button label="Rate them" size="lg" onPress={() => router.push(`/rate/${id}`)} />
        ) : null}

        {data.status === 'completed' && data.is_rated && acceptedProvider ? (
          <RequestPersonCard
            avatarPath={acceptedProvider.avatar_path}
            name={acceptedProvider.display_name}
            ratingAverage={acceptedProvider.rating_average}
            ratingCount={acceptedProvider.rating_count}
            completionPercent={acceptedProvider.completion_percent}
            identityVerified={acceptedProvider.identity_verified}
            onPress={() =>
              openResponderProfile({
                userId: acceptedProvider.responder_id,
                displayName: acceptedProvider.display_name,
                avatarPath: acceptedProvider.avatar_path,
                bio: acceptedProvider.bio,
                ratingAverage: acceptedProvider.rating_average,
                ratingCount: acceptedProvider.rating_count,
                completionPercent: acceptedProvider.completion_percent,
                identityVerified: acceptedProvider.identity_verified,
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
            onPress={() => router.push(`/request/new?from=${id}`)}
          />
        ) : null}

        {data.status === 'completed' || data.status === 'cancelled' || isExpiredRequest ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setReportIssueOpen(true)}
            className="items-center py-2 active:opacity-80"
          >
            <Text className="text-base font-semibold text-danger">Report an issue</Text>
          </Pressable>
        ) : null}

        {isAwaitingReview ? (
          <RequestCallout tone="warning" title="Awaiting review">
            <Text className="text-base text-muted">
              The response window ended. Review responses below, extend for more responses, or close
              the request.
            </Text>
          </RequestCallout>
        ) : null}

        {isExpiredRequest ? (
          <RequestCallout tone="warning" title="Expired">
            <Text className="text-base text-muted">
              Nobody was connected in time. Send a new one when you are ready.
            </Text>
          </RequestCallout>
        ) : null}

        {isAwaitingReview ? (
          <View className="flex-row gap-3">
            <Button
              label="Close request"
              variant="secondary"
              className="flex-1"
              size="lg"
              onPress={confirmExpireRequest}
              loading={ownerExpireRequest.isPending}
            />
            <Button
              label="Extend"
              className="flex-1"
              size="lg"
              onPress={openExtendDeadline}
              loading={extendRequest.isPending}
            />
          </View>
        ) : null}

        {responseSections.hasActiveEngagement && acceptedProvider ? (
          <View className="gap-4">
            <Button
              label="Open engagement"
              size="lg"
              corner="2xl"
              onPress={() => router.push(`/engagement/${id}`)}
            />
            {renderResponseCard(acceptedProvider, {
              allowSelection: false,
              statusLabel: 'Active helper',
              statusTone: 'active',
            })}
          </View>
        ) : null}

        {showResponsePanels ? (
          <View className="gap-6">
            {isOpen || isAwaitingReview ? (
              <View className="gap-4">
                <Text className="text-lg font-bold text-ink">
                  {pending.length === 1 ? '1 Response' : `${pending.length} Responses`}
                </Text>

                {responses.isPending && !responses.data ? (
                  <ActivityCardListSkeleton count={2} />
                ) : null}

                {responses.isSuccess &&
                pending.length === 0 &&
                !responseSections.hasActiveEngagement ? (
                  <Text className="text-base text-muted">
                    Your request is visible to people nearby. They see approximate distance, not
                    your exact location.
                  </Text>
                ) : null}

                {acceptResponse.isError &&
                acceptResponse.error &&
                !isInsufficientWalletBalanceError(acceptResponse.error) ? (
                  <InlineError error={acceptResponse.error} />
                ) : null}

                {pending.map((response) => renderResponseCard(response, { allowSelection: true }))}

                {cancelRequest.isError ? <InlineError error={cancelRequest.error} /> : null}
                {extendRequest.isError ? <InlineError error={extendRequest.error} /> : null}
                {ownerExpireRequest.isError ? (
                  <InlineError error={ownerExpireRequest.error} />
                ) : null}
              </View>
            ) : null}

            {responseSections.referencePending.length > 0 ? (
              <View className="gap-4">
                <Text className="text-lg font-bold text-ink">Other offers</Text>
                <Text className="text-base text-muted">
                  These helpers responded earlier. You can choose one if your engagement ends.
                </Text>
                {responseSections.referencePending.map((response) =>
                  renderResponseCard(response, {
                    allowSelection: false,
                    statusLabel: 'Saved offer',
                    statusTone: 'info',
                  }),
                )}
              </View>
            ) : null}

            {responseSections.declined.length > 0 ? (
              <View className="gap-4">
                <Text className="text-lg font-bold text-ink">Declined offers</Text>
                {responseSections.declined.map((response) => {
                  const badge = responseStatusBadge('declined');
                  return renderResponseCard(response, {
                    allowSelection: false,
                    statusLabel: badge.label,
                    statusTone: badge.tone,
                  });
                })}
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <ExtendResponseDeadlineSheet
        ref={extendDeadlineSheetRef}
        deadlineDateLabel={extendDeadlineDateLabel}
        deadlineTimeLabel={extendDeadlineTimeLabel}
        onRequestDatePicker={openExtendDatePicker}
        onRequestTimePicker={openExtendTimePicker}
        onDismiss={() => {
          if (!reopenExtendSheetAfterPickerRef.current) {
            setExtendIosPicker(null);
          }
        }}
        onExtend={submitExtendDeadline}
        extendLoading={extendRequest.isPending}
      />

      {extendIosPicker ? (
        <Modal transparent visible animationType="slide" onRequestClose={finishExtendPickerFlow}>
          <Pressable
            accessibilityRole="button"
            className="flex-1 justify-end bg-black/40"
            onPress={finishExtendPickerFlow}
          >
            <Pressable
              accessibilityRole="none"
              onPress={(event) => event.stopPropagation()}
              className="gap-4 rounded-t-3xl bg-surface px-5 pt-4"
              style={{ paddingBottom: safeInsets.bottom + 20 }}
            >
              <DateTimePicker
                value={extendIosPickerDraft}
                mode={extendIosPicker}
                display="spinner"
                minimumDate={extendIosPicker === 'date' ? new Date() : undefined}
                maximumDate={
                  extendIosPicker === 'date'
                    ? addHours(new Date(), REQUEST_MAX_LIFETIME_HOURS)
                    : undefined
                }
                onChange={(_, date) => {
                  if (date) setExtendIosPickerDraft(date);
                }}
              />
              <View className="flex-row gap-3">
                <Button
                  label="Cancel"
                  variant="secondary"
                  className="flex-1"
                  size="lg"
                  onPress={finishExtendPickerFlow}
                />
                <Button
                  label="Done"
                  className="flex-1"
                  size="lg"
                  onPress={confirmExtendIosPicker}
                />
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}

      <ReportIssueModal
        visible={reportIssueOpen}
        issues={REQUEST_REPORT_ISSUES}
        onClose={() => setReportIssueOpen(false)}
        onSubmit={() => {
          setReportIssueOpen(false);
          showAppToast('Thanks — we received your report');
        }}
      />

      {profilePreview ? (
        <PersonProfileBottomSheet
          key={profilePreview.userId}
          sheetRef={profileSheetRef}
          userId={profilePreview.userId}
          displayName={profilePreview.displayName}
          avatarPath={profilePreview.avatarPath}
          bio={profilePreview.bio}
          ratingAverage={profilePreview.ratingAverage}
          ratingCount={profilePreview.ratingCount}
          completionPercent={profilePreview.completionPercent}
          identityVerified={profilePreview.identityVerified}
          responseActions={
            profilePreview.pendingResponse && responseSections.canAccept
              ? {
                  responderAvailable: profilePreview.pendingResponse.responderAvailable,
                  acceptLoading: acceptResponse.isPending,
                  declineLoading: declineResponse.isPending,
                  onDecline: (reason) =>
                    declineResponse.mutate(
                      { responseId: profilePreview.pendingResponse!.responseId, reason },
                      {
                        onSuccess: () => {
                          profileSheetRef.current?.dismiss();
                          setProfilePreview(null);
                          showAppToast('Declined');
                        },
                      },
                    ),
                  onAccept: () => {
                    setChooseResponderPrompt({
                      displayName: profilePreview.displayName,
                      responseId: profilePreview.pendingResponse!.responseId,
                      onAccepted: () => {
                        profileSheetRef.current?.dismiss();
                        setProfilePreview(null);
                      },
                    });
                    profileSheetRef.current?.dismiss();
                    setProfilePreview(null);
                  },
                }
              : undefined
          }
        />
      ) : null}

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
          openWalletTopUp({
            returnTo: `/request/${id}`,
            requiredLockMajor: prompt.requiredLockMajor,
            availableMajor: wallet.data?.available ?? 0,
          });
        }}
      />
    </Screen>
  );
}
