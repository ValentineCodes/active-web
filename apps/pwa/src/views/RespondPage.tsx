'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';

import { RequestHelpSummary } from '@/components/RequestHelpSummary';
import {
  PersonProfileSheet,
  personProfileFromRespondableRequest,
} from '@/components/profile/PersonProfileSheet';
import { ExistingResponseCard } from '@/components/request-flow/ExistingResponseCard';
import { RequestCallout } from '@/components/request-flow/RequestCallout';
import { ProjectGroupChatFab } from '@/components/project-flow/ProjectGroupChatFab';
import { RequestFlowHeader } from '@/components/request-flow/RequestFlowHeader';
import { ResponseCreationFlow } from '@/components/request-flow/ResponseCreationFlow';
import { RequestLocationModal } from '@/components/RequestLocationModal';
import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { RequestDetailSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { ionIcons } from '@/components/ui/ion-icons';
import { useOptionalMyProfile } from '@/features/profile/api';
import {
  savedLocationPosition,
  useMySavedLocations,
  type SavedLocation,
} from '@/features/profile/saved-locations-api';
import { isHelperEngagementView } from '@/features/requests/activity-list';
import {
  canRespondToRequest,
  responseWizardInitialOffer,
  useMyResponses,
  useRequestForResponse,
  useResponderPreHandshakeConversation,
  useRespondToRequest,
  useWithdrawResponse,
} from '@/features/requests/responses-api';
import {
  parsePositionParam,
  positionErrorMessage,
  readForegroundPermission,
  readPositionIfPermitted,
  requestPosition,
  type ForegroundPermission,
  type Position,
} from '@/lib/geolocation';
import { conversationHref } from '@/lib/conversation-navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  useRequestMilestonePlanForRespond,
  useSubmitResponseMilestoneProposal,
} from '@/features/requests/milestone-api';
import type { MilestoneRpcItem } from '@/features/requests/milestones';
import { queryKeys } from '@/lib/query/keys';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { supabase } from '@/lib/supabase/client';
import { useRouteParam } from '@/lib/route-param';
import { useContextualAuth } from '@/features/auth/ContextualAuthProvider';
import { useHasSession, useOptionalUserId } from '@/features/auth/use-user-id';
import { useOpenOverflowReportFromQuery } from '@/features/social/use-open-overflow-report-from-query';
import { usePostOverflowActions } from '@/features/social/use-post-overflow-actions';
import { MARKETPLACE_CONTENT_REPORT_ISSUES } from '@/features/support/report-issue-options';
import { PostOverflowModals } from '@/components/social/PostOverflowModals';
import { useConversationUnreadCount } from '@/features/requests/conversation-inbox-api';
import {
  guestMaySubmitRequestResponse,
  guestShowsRequestParticipation,
} from '@/features/marketplace/guest-view';
import { toast } from 'sonner';
import { useColors } from '@/theme/ThemeProvider';

type PendingSubmit = {
  message: string | null;
  quotedAmount: number | null;
  proposedDeliveryDurationValue: number;
  proposedDeliveryDurationUnit: import('@/features/requests/delivery-duration').DeliveryDurationUnit;
  milestoneProposal?: MilestoneRpcItem[] | null;
};

type PendingLocationAction =
  | { type: 'begin-flow' }
  | { type: 'submit'; payload: PendingSubmit };

export function RespondPage() {
  const router = useRouter();
  const colors = useColors();
  const hasSession = useHasSession();
  const contextualAuth = useContextualAuth();
  const id = useRouteParam('id');
  const search = useSearchParams();
  const start = search.get('start');
  const seedPosition = useMemo(
    () => parsePositionParam(search.get('lat') ?? undefined, search.get('lng') ?? undefined),
    [search],
  );

  const myResponses = useMyResponses();
  const profile = useOptionalMyProfile();
  const respond = useRespondToRequest();
  const withdrawResponse = useWithdrawResponse();
  const submitMilestoneProposal = useSubmitResponseMilestoneProposal();
  const milestonePlan = useRequestMilestonePlanForRespond(id, hasSession);
  const queryClient = useQueryClient();
  const preHandshakeConversation = useResponderPreHandshakeConversation(id);
  const savedLocations = useMySavedLocations();

  const [position, setPosition] = useState<Position | null>(() => seedPosition);
  const [locationChecked, setLocationChecked] = useState(() => seedPosition !== null);
  const [inFlow, setInFlow] = useState(false);
  const [flowStep, setFlowStep] = useState(0);
  const [flowKey, setFlowKey] = useState(0);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [locationModalLoading, setLocationModalLoading] = useState(false);
  const [locationModalError, setLocationModalError] = useState<string | null>(null);
  const [foregroundPermission, setForegroundPermission] = useState<ForegroundPermission | null>(
    null,
  );
  const [requesterProfileOpen, setRequesterProfileOpen] = useState(false);

  const autoStartPending = useRef(start === '1');
  const pendingLocationRef = useRef<PendingLocationAction | null>(null);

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

  const workerDiscussConversationId =
    existingResponse && preHandshakeConversation.data
      ? preHandshakeConversation.data
      : null;
  const workerDiscussUnread = useConversationUnreadCount(workerDiscussConversationId);

  const userId = useOptionalUserId();
  const postOverflow = usePostOverflowActions({
    entity: 'request',
    entityId: id,
    authorUserId: request?.requester_id ?? '00000000-0000-0000-0000-000000000000',
    authorDisplayName: request?.requester_display_name ?? null,
    title: request?.title ?? 'Request',
    isOwn: Boolean(userId && request && userId === request.requester_id),
  });
  useOpenOverflowReportFromQuery(postOverflow.setReportOpen);

  useEffect(() => {
    if (!hasSession) {
      setLocationChecked(true);
      return;
    }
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
  }, [hasSession, seedPosition]);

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

  const openLocationSheet = useCallback((pending: PendingLocationAction) => {
    void (async () => {
      const permission = await readForegroundPermission();
      setForegroundPermission(permission);
      if (permission === 'denied') {
        toast.warning(
          'Location access is off. Turn it on in browser settings to respond to this request.',
        );
      }
      pendingLocationRef.current = pending;
      setLocationModalError(null);
      setLocationModalOpen(true);
    })();
  }, []);

  const tryBeginFlow = useCallback(() => {
    if (position || existingResponse) {
      beginFlow();
      return;
    }
    openLocationSheet({ type: 'begin-flow' });
  }, [position, existingResponse, beginFlow, openLocationSheet]);

  useEffect(() => {
    if (!hasSession || !autoStartPending.current || isPending || !request) return;
    if (existingResponse) {
      autoStartPending.current = false;
      return;
    }
    if (!canRespondToRequest(request) && !needsLocation) {
      autoStartPending.current = false;
      return;
    }
    autoStartPending.current = false;
    const handle = window.setTimeout(() => tryBeginFlow(), 0);
    return () => window.clearTimeout(handle);
  }, [hasSession, isPending, request, needsLocation, existingResponse, tryBeginFlow]);

  const exitFlow = () => {
    setInFlow(false);
    setFlowStep(0);
  };

  const activeAsHelper = hasSession
    ? myResponses.data?.find(
    (row) =>
      row.request_id === id &&
      isHelperEngagementView({
        responseStatus: row.response_status,
        requestStatus: row.request_status,
      }),
  )
    : undefined;

  const participationVisible = guestShowsRequestParticipation(hasSession);

  const mutateResponse = (postPosition: Position | null, payload: PendingSubmit) => {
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
        onError: (error) => {
          toast.error(error.message);
        },
        onSuccess: () => {
          void (async () => {
            if (payload.milestoneProposal && payload.milestoneProposal.length >= 2) {
              await queryClient.invalidateQueries({ queryKey: queryKeys.myResponses });
              const { data, error } = await supabase.rpc('my_responses');
              if (error) throw error;
              const row = data?.find(
                (entry: { request_id: string; response_status: string; response_id?: string }) =>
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
            await queryClient.invalidateQueries({
              queryKey: queryKeys.requestMilestonePlan(request.request_id),
            });
            toast.success(existingResponse ? 'Response updated' : 'Response sent');
            exitFlow();
          })().catch((err: unknown) => {
            toast.warning(
              err instanceof Error ? err.message : 'Could not save milestone proposal.',
            );
          });
        },
      },
    );
  };

  const completeAfterLocation = (nextPosition: Position) => {
    setPosition(nextPosition);
    setLocationModalLoading(false);
    setLocationModalOpen(false);
    const pending = pendingLocationRef.current;
    pendingLocationRef.current = null;
    if (!pending) return;
    if (pending.type === 'begin-flow') beginFlow();
    else mutateResponse(nextPosition, pending.payload);
  };

  const submitResponse = (payload: PendingSubmit) => {
    if (position) {
      mutateResponse(position, payload);
      return;
    }
    if (existingResponse) {
      mutateResponse(null, payload);
      return;
    }
    openLocationSheet({ type: 'submit', payload });
  };

  const selectSavedPlaceForRespond = (place: SavedLocation) => {
    if (locationModalLoading) return;
    setLocationModalLoading(true);
    setLocationModalError(null);
    completeAfterLocation(savedLocationPosition(place));
  };

  const shareLocationForResponse = () => {
    if (locationModalLoading) return;

    setLocationModalLoading(true);
    setLocationModalError(null);

    const positionRequest = requestPosition({ fresh: true });

    void (async () => {
      try {
        const result = await positionRequest;
        setForegroundPermission(await readForegroundPermission());

        if (!result.ok) {
          setLocationModalError(
            positionErrorMessage(result, 'Turn it on in browser settings to send your response.'),
          );
          return;
        }

        completeAfterLocation(result.position);
      } catch {
        setLocationModalError('Could not get your location. Try again.');
      } finally {
        setLocationModalLoading(false);
      }
    })();
  };

  const dismissLocationModal = () => {
    if (locationModalLoading) return;
    pendingLocationRef.current = null;
    setLocationModalError(null);
    setLocationModalOpen(false);
  };

  const confirmWithdraw = () => {
    if (!existingResponse) return;
    const confirmed = window.confirm(
      'Cancel response?\n\nYou can respond again later if the request is still open.',
    );
    if (!confirmed) return;

    withdrawResponse.mutate(existingResponse.responseId, {
      onSuccess: () => {
        toast.success('Response cancelled');
        router.back();
      },
    });
  };

  const locationModal = (
    <RequestLocationModal
      open={locationModalOpen}
      onClose={dismissLocationModal}
      nested={false}
      title="Location needed to respond"
      body="We use your location once to confirm this request is near you. Nobody sees your exact address — only roughly how close you are — until you are selected."
      loading={locationModalLoading}
      errorMessage={locationModalError}
      showSaveForFuture={false}
      locationPermissionDenied={foregroundPermission === 'denied'}
      savedPlaces={savedLocations.data ?? []}
      savedPlacesLoading={savedLocations.isPending}
      onSelectSavedPlace={selectSavedPlaceForRespond}
      onShareLocation={shareLocationForResponse}
    />
  );

  if (!locationChecked || (isPending && !request)) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-canvas">
        <RequestFlowHeader title="Request" onBack={() => router.back()} />
        <RequestDetailSkeleton />
      </div>
    );
  }

  if (activeAsHelper) {
    return <Navigate to={`/engagement/${id}`} replace />;
  }

  if (isError) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-canvas">
        <RequestFlowHeader title="Request" onBack={() => router.back()} />
        <InlineError error={error} onRetry={() => void refetch()} />
      </div>
    );
  }

  if (!request) {
    return (
      <div className="flex min-h-0 flex-1 flex-col bg-canvas">
        <RequestFlowHeader title="Request" onBack={() => router.back()} />
        <EmptyState
          layout="list"
          icon="alert-circle"
          title="Couldn't load this request"
          message="Check your connection and try again."
          action={{ label: 'Retry', onPress: () => void refetch() }}
        />
      </div>
    );
  }

  const respondAllowed = guestMaySubmitRequestResponse(hasSession, request);

  if (inFlow) {
    return (
      <>
        <div className="flex min-h-0 flex-1 flex-col bg-canvas">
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
            submitError={respond.error instanceof Error ? respond.error : null}
            onSubmit={submitResponse}
            milestoneMode={milestonePlan.data?.paymentStructure === 'milestone'}
            requesterMilestones={milestonePlan.data?.requesterMilestones ?? []}
          />
        </div>
        {locationModal}
      </>
    );
  }

  const scrollBottomPadding = workerDiscussConversationId ? 'pb-32' : 'pb-12';

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-canvas">
      <RequestFlowHeader
        title="Request"
        onBack={() => router.back()}
        menuActions={request ? postOverflow.menuActions : undefined}
      />

      <div className={`min-h-0 flex-1 overflow-y-auto p-5 ${scrollBottomPadding}`}>
        <div className="flex flex-col gap-6">
          <RequestHelpSummary
            request={request}
            paymentStructure={
              existingResponse
                ? 'single'
                : (milestonePlan.data?.paymentStructure ?? 'single')
            }
            milestoneItems={existingResponse ? [] : requesterMilestones}
            existingResponse={Boolean(existingResponse)}
            onRequesterPress={() => setRequesterProfileOpen(true)}
          />

          {participationVisible && declinedParticipation ? (
            <RequestCallout
              tone="danger"
              title={
                declinedParticipation.requestStillOpen
                  ? 'You were rejected for this task'
                  : "You weren't selected for this task"
              }
            >
              <p className="text-sm leading-5 text-muted">
                {declinedParticipation.declineReason ??
                  (declinedParticipation.requestStillOpen
                    ? 'The requester decided not to move forward with your offer.'
                    : 'Someone else was chosen for this request.')}
              </p>
            </RequestCallout>
          ) : null}

          {participationVisible && !declinedParticipation && existingResponse ? (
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
              onEdit={tryBeginFlow}
              onCancel={confirmWithdraw}
              cancelLoading={withdrawResponse.isPending}
              onDiscussPress={
                workerDiscussConversationId
                  ? () =>
                      router.push(
                        conversationHref(workerDiscussConversationId, `/request/${id}`),
                      )
                  : undefined
              }
              discussUnreadCount={workerDiscussUnread}
            />
          ) : participationVisible && respondAllowed ? (
            <div className="flex flex-row items-start gap-3 rounded-2xl bg-surface p-4">
              <IonIcon icon={ionIcons['lock-closed-outline']} size={18} color={colors.muted} />
              <p className="flex-1 text-sm text-muted">
                They see your name, rating, and roughly how close you are. Exact location and phone are
                shared only if you are selected.
              </p>
            </div>
          ) : null}

          {participationVisible && respond.isError ? <InlineError error={respond.error} /> : null}
          {participationVisible && withdrawResponse.isError ? (
            <InlineError error={withdrawResponse.error} />
          ) : null}

          {!hasSession && request ? (
            <Button
              label="Sign in to respond"
              variant="active"
              size="lg"
              corner="2xl"
              onClick={() => contextualAuth.requestAuth({ type: 'respond', requestId: id })}
            />
          ) : null}
          {participationVisible &&
          !declinedParticipation &&
          !existingResponse &&
          hasSession &&
          respondAllowed ? (
            <Button
              label="Respond"
              variant="active"
              size="lg"
              corner="2xl"
              onClick={tryBeginFlow}
            />
          ) : null}
        </div>
      </div>

      <PersonProfileSheet
        open={requesterProfileOpen}
        profile={personProfileFromRespondableRequest(request)}
        onClose={() => setRequesterProfileOpen(false)}
      />
      {participationVisible && workerDiscussConversationId ? (
        <ProjectGroupChatFab
          accessibilityLabel="Open chat with requester"
          unreadCount={workerDiscussUnread}
          onPress={() =>
            router.push(conversationHref(workerDiscussConversationId, `/request/${id}`))
          }
        />
      ) : null}
      {participationVisible ? locationModal : null}
      <PostOverflowModals
        reportOpen={postOverflow.reportOpen}
        onReportClose={() => postOverflow.setReportOpen(false)}
        onReportSubmit={({ issueId, comment }) => postOverflow.submitReport(issueId, comment)}
        reportIssues={MARKETPLACE_CONTENT_REPORT_ISSUES}
        blockOpen={postOverflow.blockOpen}
        onBlockClose={() => postOverflow.setBlockOpen(false)}
        onBlockConfirm={() => postOverflow.confirmBlock()}
        blockTargetLabel={postOverflow.blockTargetLabel}
        blockPending={postOverflow.blockPending}
      />
    </div>
  );
}