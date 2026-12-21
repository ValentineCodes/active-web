import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { BottomSheetModal } from '@gorhom/bottom-sheet';

import { PersonProfileBottomSheet } from '@/components/PersonProfileBottomSheet';
import { ProjectGroupChatFab } from '@/components/project-flow/ProjectGroupChatFab';
import { ExistingResponseCard } from '@/components/request-flow/ExistingResponseCard';
import { RequestCallout } from '@/components/request-flow/RequestCallout';
import { RequestFlowHeader } from '@/components/request-flow/RequestFlowHeader';
import { RequestHelpSummary } from '@/components/RequestHelpSummary';
import {
  RequestLocationModal,
  type RequestLocationSheetHandle,
} from '@/components/RequestLocationModal';
import { ResponseCreationFlow } from '@/components/ResponseCreationFlow';
import { useProfile } from '@/features/profile/api';
import {
  ScrollEndRespondButton,
  useNearScrollEnd,
} from '@/components/request-flow/ScrollEndRespondButton';
import { Screen } from '@/components/ui/Screen';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { useQueryErrorToast } from '@/lib/query/use-query-error-toast';
import { isHelperEngagementView } from '@/features/requests/activity-list';
import {
  canRespondToRequest,
  responseWizardInitialOffer,
  useMyResponses,
  useRequestForResponse,
  useRespondToRequest,
  useResponderPreHandshakeConversation,
  useWithdrawResponse,
} from '@/features/requests/responses-api';
import {
  parsePositionParam,
  positionErrorMessage,
  readPositionIfPermitted,
  requestPosition,
  type Position,
} from '@/lib/location';
import { syncPushToken } from '@/lib/notifications';
import { showAppToast } from '@/lib/toast';
import { useColors } from '@/theme';
import {
  useRequestMilestonePlanForRespond,
  useSubmitResponseMilestoneProposal,
} from '@/features/requests/milestone-api';
import type { MilestoneRpcItem } from '@/features/requests/milestones';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';
import { useSession } from '@/features/auth/session';
import { usePostOverflowActions } from '@/features/social/use-post-overflow-actions';
import { MARKETPLACE_CONTENT_REPORT_ISSUES } from '@/features/support/report-issue-options';
import { ReportIssueModal } from '@/components/ReportIssueModal';
import { useConversationUnreadCount } from '@/features/requests/conversation-inbox-api';

type PendingSubmit = {
  message: string | null;
  quotedAmount: number | null;
  proposedDeliveryDurationValue: number;
  proposedDeliveryDurationUnit: import('@/features/requests/delivery-duration').DeliveryDurationUnit;
  milestoneProposal?: MilestoneRpcItem[] | null;
};

export default function RespondScreen() {
  const colors = useColors();
  const safeInsets = useSafeAreaInsets();
  const { id, lat, lng, start } = useLocalSearchParams<{
    id: string;
    lat?: string;
    lng?: string;
    start?: string;
  }>();
  const myResponses = useMyResponses();
  const profile = useProfile();
  const respond = useRespondToRequest();
  const withdrawResponse = useWithdrawResponse();
  const submitMilestoneProposal = useSubmitResponseMilestoneProposal();
  const milestonePlan = useRequestMilestonePlanForRespond(id);
  const queryClient = useQueryClient();

  const seedPosition = useMemo(() => parsePositionParam(lat, lng), [lat, lng]);
  const [position, setPosition] = useState<Position | null>(() => seedPosition);
  const [locationChecked, setLocationChecked] = useState(() => seedPosition !== null);
  const [inFlow, setInFlow] = useState(false);
  const [flowStep, setFlowStep] = useState(0);
  const [flowKey, setFlowKey] = useState(0);
  const [locationModalLoading, setLocationModalLoading] = useState(false);
  const [locationModalError, setLocationModalError] = useState<string | null>(null);
  const autoStartPending = useRef(start === '1');
  const profileSheetRef = useRef<BottomSheetModal>(null);
  const locationSheetRef = useRef<RequestLocationSheetHandle>(null);
  const pendingSubmitRef = useRef<PendingSubmit | null>(null);
  const { nearEnd, onScroll, onContentSizeChange, onLayout } = useNearScrollEnd();

  const {
    request,
    existingResponse,
    declinedParticipation,
    needsLocation,
    isPending,
    isError,
    error,
    refetch,
  } = useRequestForResponse(id, position);
  const { session } = useSession();
  const postOverflow = usePostOverflowActions({
    entity: 'request',
    entityId: id,
    authorUserId: request?.requester_id ?? '00000000-0000-0000-0000-000000000000',
    authorDisplayName: request?.requester_display_name ?? null,
    title: request?.title ?? 'Request',
    isOwn: Boolean(session?.user.id && request && session.user.id === request.requester_id),
  });
  useQueryErrorToast({ isError, isFetching: isPending, error: isError ? error : undefined });
  useQueryErrorToast(profile, { enabled: profile.isError && !profile.data });
  const preHandshakeConversation = useResponderPreHandshakeConversation(id);
  const workerDiscussConversationId =
    existingResponse && preHandshakeConversation.data
      ? preHandshakeConversation.data
      : null;
  const workerDiscussUnread = useConversationUnreadCount(workerDiscussConversationId);
  const [pullRefreshing, setPullRefreshing] = useState(false);

  const onPullRefresh = useCallback(async () => {
    setPullRefreshing(true);
    try {
      await Promise.all([refetch(), profile.refetch(), preHandshakeConversation.refetch()]);
    } finally {
      setPullRefreshing(false);
    }
  }, [preHandshakeConversation.refetch, profile.refetch, refetch]);

  useFocusEffect(
    useCallback(() => {
      if (seedPosition) {
        setPosition(seedPosition);
        setLocationChecked(true);
        return;
      }

      let active = true;

      void (async () => {
        const existing = await readPositionIfPermitted();
        if (!active) return;
        setPosition(existing);
        setLocationChecked(true);
      })();

      return () => {
        active = false;
      };
    }, [seedPosition]),
  );

  const requesterOffer = request?.offered_amount ?? null;
  const initialOfferInput = useMemo(
    () =>
      requesterOffer !== null
        ? responseWizardInitialOffer(existingResponse?.quotedAmount, requesterOffer)
        : '',
    [existingResponse?.quotedAmount, requesterOffer],
  );
  const initialMessage = existingResponse?.message ?? '';

  const requesterMilestones = milestonePlan.data?.requesterMilestones ?? [];
  const myProposedMilestones = milestonePlan.data?.myProposedMilestones ?? [];

  const responseProposedMilestoneTotalMajor = useMemo(() => {
    if (myProposedMilestones.length < 2) return undefined;
    const quoted = existingResponse?.quotedAmount;
    if (quoted != null && quoted > 0) return quoted;
    return request?.offered_amount ?? undefined;
  }, [myProposedMilestones.length, existingResponse?.quotedAmount, request?.offered_amount]);

  const beginFlow = useCallback(() => {
    respond.reset();
    setFlowStep(0);
    setFlowKey((current) => current + 1);
    setInFlow(true);
  }, [respond]);

  useEffect(() => {
    if (!autoStartPending.current || isPending || !request) return;
    if (existingResponse) {
      autoStartPending.current = false;
      return;
    }
    if (!canRespondToRequest(request)) {
      autoStartPending.current = false;
      return;
    }
    autoStartPending.current = false;
    const handle = setTimeout(() => beginFlow(), 0);
    return () => clearTimeout(handle);
  }, [isPending, request, existingResponse, beginFlow]);

  const exitFlow = () => {
    setInFlow(false);
    setFlowStep(0);
  };

  const activeAsHelper = myResponses.data?.find(
    (row) =>
      row.request_id === id &&
      isHelperEngagementView({
        responseStatus: row.response_status,
        requestStatus: row.request_status,
      }),
  );

  const mutateResponse = (postPosition: Position, payload: PendingSubmit) => {
    if (!request) return;

    respond.mutate(
      {
        requestId: request.request_id,
        message: payload.message,
        quotedAmount: payload.quotedAmount,
        position: postPosition,
        proposedDeliveryDurationValue: payload.proposedDeliveryDurationValue,
        proposedDeliveryDurationUnit: payload.proposedDeliveryDurationUnit,
      },
      {
        onSuccess: () => {
          void (async () => {
            if (payload.milestoneProposal && payload.milestoneProposal.length >= 2) {
              await queryClient.invalidateQueries({ queryKey: queryKeys.myResponses });
              const { data, error } = await supabase.rpc('my_responses');
              if (error) throw error;
              const row = data?.find(
                (entry) =>
                  entry.request_id === request.request_id && entry.response_status === 'pending',
              );
              if (row?.response_id) {
                await submitMilestoneProposal.mutateAsync({
                  responseId: row.response_id,
                  requestId: request.request_id,
                  items: payload.milestoneProposal,
                });
              }
            }
            void syncPushToken({ mode: 'contextual' });
            await queryClient.invalidateQueries({
              queryKey: queryKeys.requestMilestonePlan(request.request_id),
            });
            showAppToast(existingResponse ? 'Response updated' : 'Response sent');
            exitFlow();
          })().catch((error: unknown) => {
            showAppToast(
              error instanceof Error ? error.message : 'Could not save milestone proposal.',
              'warning',
            );
          });
        },
      },
    );
  };

  const submitResponse = (payload: PendingSubmit) => {
    if (position) {
      mutateResponse(position, payload);
      return;
    }

    pendingSubmitRef.current = payload;
    setLocationModalError(null);
    setTimeout(() => {
      locationSheetRef.current?.present();
    }, 0);
  };

  const shareLocationForResponse = async () => {
    setLocationModalLoading(true);
    setLocationModalError(null);

    const result = await requestPosition();
    if (!result.ok) {
      setLocationModalError(
        positionErrorMessage(result, 'Turn it on in Settings to send your response.'),
      );
      setLocationModalLoading(false);
      return;
    }

    setPosition(result.position);
    setLocationModalLoading(false);
    locationSheetRef.current?.dismiss();

    const payload = pendingSubmitRef.current;
    pendingSubmitRef.current = null;
    if (payload) mutateResponse(result.position, payload);
  };

  if (!locationChecked || (isPending && !request)) {
    return (
      <Screen edges={['top', 'bottom']}>
        <RequestFlowHeader title="Request" onBack={() => router.back()} />
        <ScrollView
          className="flex-1"
          contentContainerClassName="flex-grow"
          refreshControl={
            <RefreshControl refreshing={pullRefreshing} onRefresh={() => void onPullRefresh()} />
          }
        />
      </Screen>
    );
  }

  if (activeAsHelper) {
    return <Redirect href={`/engagement/${id}`} />;
  }

  if (needsLocation) {
    return (
      <Screen edges={['top', 'bottom']}>
        <RequestFlowHeader title="Request" onBack={() => router.back()} />
        <EmptyState
          icon="location-outline"
          title="Location is needed"
          message="We use your location once to see if this request is relevant near you. Exact addresses stay private."
          action={{
            label: 'Use my location',
            onPress: () => {
              void requestPosition().then((result) => {
                if (result.ok) setPosition(result.position);
              });
            },
          }}
        />
      </Screen>
    );
  }

  if (!request) {
    return (
      <Screen edges={['top', 'bottom']}>
        <RequestFlowHeader title="Request" onBack={() => router.back()} />
        <EmptyState
          icon="alert-circle-outline"
          title="Couldn't load this request"
          message="Check your connection and try again."
          action={{ label: 'Retry', onPress: () => void refetch() }}
        />
      </Screen>
    );
  }

  const respondAllowed = canRespondToRequest(request);

  if (inFlow) {
    return (
      <>
        <Screen edges={['top', 'bottom']}>
          <ResponseCreationFlow
            key={flowKey}
            step={flowStep}
            onStepChange={setFlowStep}
            onExit={exitFlow}
            request={request}
            initialYourOffer={initialOfferInput}
            initialMessage={initialMessage}
            initialProposedDeliveryDurationValue={existingResponse?.proposedDeliveryDurationValue}
            initialProposedDeliveryDurationUnit={existingResponse?.proposedDeliveryDurationUnit}
            isUpdate={Boolean(existingResponse)}
            submitting={respond.isPending}
            submitError={respond.error}
            onSubmit={submitResponse}
            milestoneMode={milestonePlan.data?.paymentStructure === 'milestone'}
            requesterMilestones={milestonePlan.data?.requesterMilestones ?? []}
          />
        </Screen>

        <RequestLocationModal
          ref={locationSheetRef}
          title="Location needed to respond"
          body="We use your location once to confirm this request is near you. Nobody sees your exact address — only roughly how close you are — until you are selected."
          loading={locationModalLoading}
          errorMessage={locationModalError}
          showSaveForFuture={false}
          onDismiss={() => {
            pendingSubmitRef.current = null;
            setLocationModalError(null);
          }}
          onSelectSavedPlace={() => {}}
          onShareLocation={() => void shareLocationForResponse()}
        />
      </>
    );
  }

  const confirmWithdraw = () => {
    if (!existingResponse) return;

    Alert.alert('Cancel response?', 'You can respond again later if the request is still open.', [
      { text: 'Keep response', style: 'cancel' },
      {
        text: 'Cancel response',
        style: 'destructive',
        onPress: () =>
          withdrawResponse.mutate(existingResponse.responseId, {
            onSuccess: () => {
              showAppToast('Response cancelled');
              router.back();
            },
          }),
      },
    ]);
  };

  const showRespondCta = !declinedParticipation && !existingResponse && respondAllowed;
  const scrollBottomPadding = showRespondCta
    ? 'pb-28'
    : workerDiscussConversationId
      ? 'pb-32'
      : 'pb-12';

  return (
    <Screen className="relative flex-1" edges={['top', 'bottom']}>
      <RequestFlowHeader
        title="Request"
        onBack={() => router.back()}
        menuActions={postOverflow.menuActions}
      />

      <ScrollView
        contentContainerClassName={`gap-6 p-5 ${scrollBottomPadding}`}
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        scrollEventThrottle={16}
        onContentSizeChange={onContentSizeChange}
        onLayout={onLayout}
        refreshControl={
          <RefreshControl refreshing={pullRefreshing} onRefresh={() => void onPullRefresh()} />
        }
      >
        <RequestHelpSummary
          request={request}
          paymentStructure={
            existingResponse ? 'single' : (milestonePlan.data?.paymentStructure ?? 'single')
          }
          milestoneItems={existingResponse ? [] : requesterMilestones}
          existingResponse={Boolean(existingResponse)}
          onRequesterPress={() => profileSheetRef.current?.present()}
        />

        {declinedParticipation ? (
          <RequestCallout
            tone="danger"
            title={
              declinedParticipation.requestStillOpen
                ? 'You were rejected for this task'
                : "You weren't selected for this task"
            }
          >
            {declinedParticipation.declineReason ? (
              <Text className="text-sm leading-5 text-muted">
                {declinedParticipation.declineReason}
              </Text>
            ) : (
              <Text className="text-sm text-muted">
                {declinedParticipation.requestStillOpen
                  ? 'The requester decided not to move forward with your offer.'
                  : 'Someone else was chosen for this request.'}
              </Text>
            )}
          </RequestCallout>
        ) : null}

        {declinedParticipation ? null : existingResponse ? (
          <ExistingResponseCard
            currency={request.currency}
            quotedAmount={existingResponse.quotedAmount}
            requesterOffer={requesterOffer}
            createdAt={existingResponse.createdAt}
            message={existingResponse.message}
            compactPendingStatus
            pendingStatusLabel="Awaiting review"
            proposedMilestones={
              myProposedMilestones.length >= 2 ? myProposedMilestones : undefined
            }
            proposedMilestoneTotalMajor={responseProposedMilestoneTotalMajor}
            proposedDeliveryDurationValue={existingResponse.proposedDeliveryDurationValue}
            proposedDeliveryDurationUnit={existingResponse.proposedDeliveryDurationUnit}
            proposedDeliveryAt={existingResponse.proposedDeliveryAt}
            proposedDeliveryTimezone={existingResponse.proposedDeliveryTimezone}
            onEdit={beginFlow}
            onCancel={confirmWithdraw}
            cancelLoading={withdrawResponse.isPending}
            onDiscussPress={
              workerDiscussConversationId
                ? () => router.push(`/messages/${workerDiscussConversationId}`)
                : undefined
            }
            discussUnreadCount={workerDiscussUnread}
          />
        ) : respondAllowed ? (
          <View className="flex-row items-start gap-3 rounded-2xl bg-surface p-4">
            <Ionicons name="lock-closed-outline" size={18} color={colors.muted} />
            <Text className="flex-1 text-sm text-muted">
              They see your name, rating, and roughly how close you are. Exact location and phone
              are shared only if you are selected.
            </Text>
          </View>
        ) : null}

        {respond.isError ? <InlineError error={respond.error} /> : null}
        {withdrawResponse.isError ? <InlineError error={withdrawResponse.error} /> : null}

      </ScrollView>

      {showRespondCta && nearEnd ? (
        <ScrollEndRespondButton label="Respond" onPress={beginFlow} />
      ) : null}

      <PersonProfileBottomSheet
        key={request.requester_id}
        sheetRef={profileSheetRef}
        userId={request.requester_id}
        displayName={request.requester_display_name}
        avatarPath={request.requester_avatar_path}
        bio={request.requester_bio}
        ratingAverage={request.requester_rating_average}
        ratingCount={request.requester_rating_count}
        completionPercent={request.requester_completion_percent}
        identityVerified={request.requester_identity_verified ?? false}
      />

      {workerDiscussConversationId ? (
        <ProjectGroupChatFab
          accessibilityLabel="Open chat with requester"
          unreadCount={workerDiscussUnread}
          onPress={() => router.push(`/messages/${workerDiscussConversationId}`)}
        />
      ) : null}

      <ReportIssueModal
        visible={postOverflow.reportOpen}
        issues={MARKETPLACE_CONTENT_REPORT_ISSUES}
        onClose={() => postOverflow.setReportOpen(false)}
        onSubmit={(payload) => postOverflow.submitReport(payload.issueId, payload.comment)}
      />
    </Screen>
  );
}
