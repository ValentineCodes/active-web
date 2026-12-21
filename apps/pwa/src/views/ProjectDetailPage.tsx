'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PersonProfileSheet,
  type PersonProfilePreview,
} from '@/components/profile/PersonProfileSheet';
import { ProjectContributeModal } from '@/components/project-flow/ProjectContributeModal';
import { ProjectContributeSuccessOverlay } from '@/components/project-flow/ProjectContributeSuccessOverlay';
import { ProjectInviteContributorsModal } from '@/components/project-flow/ProjectInviteContributorsModal';
import { ProjectGroupChatFab } from '@/components/project-flow/ProjectGroupChatFab';
import { ProjectActivityPanel } from '@/components/project-flow/ProjectDetailTabPanels';
import { ProjectDecisionsPanel } from '@/components/project-flow/ProjectDecisionsPanel';
import { ProjectResponsesPanel } from '@/components/project-flow/ProjectResponsesPanel';
import { ProjectDetailTabs, type ProjectDetailTab } from '@/components/project-flow/ProjectDetailTabs';
import { ProjectFundingCard } from '@/components/project-flow/ProjectFundingCard';
import { ProjectRefundsPanel } from '@/components/project-flow/ProjectRefundsPanel';
import { ProjectResponseTabPanel } from '@/components/project-flow/ProjectResponseTabPanel';
import {
  ScrollEndRespondButton,
  useNearScrollEnd,
} from '@/components/request-flow/ScrollEndRespondButton';
import { ProjectWorkerWorkPanel } from '@/components/project-flow/ProjectWorkerWorkPanel';
import { RequestPostMediaSection } from '@/components/request-flow/RequestPostMediaSection';
import { ResponseCreationFlow } from '@/components/request-flow/ResponseCreationFlow';
import { RequestFlowHeader } from '@/components/request-flow/RequestFlowHeader';
import { RequestMetaRow } from '@/components/request-flow/RequestMetaRow';
import { RequestPersonCard } from '@/components/request-flow/RequestPersonCard';
import { RequestTagsLine } from '@/components/request-flow/RequestTagsLine';
import { RequestTitleSection } from '@/components/request-flow/RequestTitleSection';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { ProjectDetailSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { MARKET } from '@/config';
import { useContextualAuth } from '@/features/auth/ContextualAuthProvider';
import { useHasSession } from '@/features/auth/use-user-id';
import {
  consumePendingFollowUp,
  readPendingFollowUp,
} from '@/features/auth/pending-follow-up';
import { RESUME_CONTRIBUTE_QUERY } from '@/features/auth/pending-action-resume';
import { useMyWallet } from '@/features/wallet/api';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { useOptionalMyProfile } from '@/features/profile/api';
import {
  useCancelProject,
  useMyProjectAssignments,
  useProject,
  useProjectActivity,
  useProjectResponses,
} from '@/features/projects/project-api';
import { isProjectEditable } from '@/features/projects/edit-eligibility';
import { filterWorkerAssignmentsForProject } from '@/features/projects/project-worker-work';
import { useMyProjectResponse } from '@/features/projects/project-responses-api';
import { projectViewerMayViewAssignments } from '@/features/projects/project-assignments-visibility';
import {
  personProfileFromProjectDetail,
  projectCreatorProfileFields,
} from '@/features/projects/project-creator-profile';
import {
  guestMaySeeProjectContributeCta,
  projectContributionRemainingMajor,
  projectViewerMayContribute,
} from '@/features/projects/project-contribute';
import { useWorkerProjectPreHandshakeConversation } from '@/features/projects/project-conversation-api';
import { useConversationUnreadCount } from '@/features/requests/conversation-inbox-api';
import { conversationHref } from '@/lib/conversation-navigation';
import {
  projectRespondCompensationMajor,
  projectResponseWizardInitialOffer,
  projectToRespondable,
  useProjectForRespond,
  useRespondToProject,
  useWithdrawProjectResponse,
} from '@/features/projects/project-responses-api';
import { toUserMessage } from '@/lib/supabase/errors';
import { useProjectDetailBack } from '@/lib/project-detail-navigation';
import {
  isProjectFundingUnsuccessfulView,
  projectDetailBadge,
  projectShowsFundingRaised,
} from '@/features/projects/project-status';
import {
  formatCoarseLocationLabel,
  formatMoney,
  formatDetailDeadlineRelative,
  formatWhenHome,
} from '@/lib/format';
import { useRouteParam } from '@/lib/route-param';
import { toast } from 'sonner';
import { useProjectRefundContributions } from '@/features/projects/project-refunds-api';
import { useOpenProjectVotes } from '@/features/projects/project-vote-api';
import { projectViewerMaySeeDecisionsTab } from '@/features/projects/project-vote-presentation';
import { useOpenOverflowReportFromQuery } from '@/features/social/use-open-overflow-report-from-query';
import { usePostOverflowActions } from '@/features/social/use-post-overflow-actions';
import { MARKETPLACE_CONTENT_REPORT_ISSUES } from '@/features/support/report-issue-options';
import { PostOverflowModals } from '@/components/social/PostOverflowModals';
import { isPostOverflowShareAction } from '@/features/social/post-overflow-constants';
import {
  overflowMenuIcons,
  type OverflowMenuAction,
} from '@/features/social/overflow-menu-actions';

function koboToMajor(kobo: number) {
  return kobo / 100;
}

function fundingProgress(contributed: number, budget: number) {
  const pctBudget = budget > 0 ? Math.min(100, Math.round((contributed / budget) * 100)) : 0;
  return { pctBudget };
}

export function ProjectDetailPage() {
  const router = useRouter();
  const search = useSearchParams();
  const contextualAuth = useContextualAuth();
  const hasSession = useHasSession();
  const id = useRouteParam('id');
  const backFromProject = useProjectDetailBack();
  const contributeResumeConsumed = useRef(false);
  const walletContributeResumeConsumed = useRef(false);
  const [tab, setTab] = useState<ProjectDetailTab>('activity');
  const [contributeOpen, setContributeOpen] = useState(false);
  const [contributionThanks, setContributionThanks] = useState<number | null>(null);
  const [autoSubmitContributeMajor, setAutoSubmitContributeMajor] = useState<number | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [creatorProfilePreview, setCreatorProfilePreview] = useState<PersonProfilePreview | null>(
    null,
  );
  const defaultTabSet = useRef(false);
  const { nearEnd, scrollRef } = useNearScrollEnd();

  const profile = useOptionalMyProfile();
  const project = useProject(id);
  const wallet = useMyWallet();
  const cancelProject = useCancelProject();
  const { existingResponse, respondAllowed, isPending: respondMetaPending } = useProjectForRespond(id);
  const respond = useRespondToProject();
  const withdraw = useWithdrawProjectResponse();

  const [inFlow, setInFlow] = useState(false);
  const [flowStep, setFlowStep] = useState(0);
  const [flowKey, setFlowKey] = useState(0);

  const detail = project.data;

  const postOverflow = usePostOverflowActions({
    entity: 'project',
    entityId: id,
    authorUserId: detail?.creator_id ?? '00000000-0000-0000-0000-000000000000',
    authorDisplayName: detail?.creator_display_name ?? null,
    title: detail?.title ?? 'Project',
    isOwn: Boolean(detail?.viewer_is_creator),
  });
  useOpenOverflowReportFromQuery(postOverflow.setReportOpen);

  const mayViewAssignments = Boolean(
    detail && projectViewerMayViewAssignments(detail),
  );
  const projectResponses = useProjectResponses(id, { enabled: mayViewAssignments });
  const myProjectResponse = useMyProjectResponse(id);
  const myProjectAssignments = useMyProjectAssignments({
    enabled: hasSession && Boolean(detail && !detail.viewer_is_creator),
  });
  const activity = useProjectActivity(id);
  const workerActiveAssignments = useMemo(
    () => filterWorkerAssignmentsForProject(myProjectAssignments.data ?? [], id),
    [id, myProjectAssignments.data],
  );
  const workerHasActiveWork = workerActiveAssignments.length > 0;

  const workerPreHandshakeChat = useWorkerProjectPreHandshakeConversation(
    id,
    hasSession &&
      Boolean(
        detail &&
          !detail.viewer_is_creator &&
          existingResponse &&
          !workerHasActiveWork,
      ),
  );
  const workerPreHandshakeConversationIdForUnread = workerPreHandshakeChat.data ?? null;
  const workerPreHandshakeUnread = useConversationUnreadCount(
    workerPreHandshakeConversationIdForUnread,
  );
  const headerTitle = detail?.viewer_is_creator ? 'Your project' : 'Project';
  const showAssignmentsTabFromData = Boolean(
    detail && projectViewerMayViewAssignments(detail),
  );
  const showWorkerWorkTab = Boolean(
    hasSession && detail && !detail.viewer_is_creator && workerHasActiveWork,
  );
  const showResponseTab = Boolean(detail && !detail.viewer_is_creator && !workerHasActiveWork);
  const maySeeDecisions = Boolean(detail && projectViewerMaySeeDecisionsTab(detail));
  const openVotes = useOpenProjectVotes(maySeeDecisions && hasSession ? id : undefined);
  const showDecisionsTab = Boolean(
    maySeeDecisions && hasSession && (openVotes.data?.length ?? 0) > 0,
  );

  const fundingUnsuccessfulForRefunds = Boolean(
    detail &&
      isProjectFundingUnsuccessfulView({
        status: detail.status,
        funding_status: detail.funding_status,
      }),
  );
  const projectRefunds = useProjectRefundContributions(hasSession && detail ? id : undefined);
  const showRefundsTab = Boolean(
    hasSession &&
      (fundingUnsuccessfulForRefunds ||
        (projectRefunds.data?.some((row) => row.eligible_refund_kobo > 0) ?? false)),
  );

  useEffect(() => {
    const tabParam = search.get('tab');
    if (tabParam === 'decisions' && showDecisionsTab) {
      setTab('decisions');
    }
    if (tabParam === 'refunds' && showRefundsTab) {
      setTab('refunds');
    }
  }, [search, showDecisionsTab, showRefundsTab]);

  useEffect(() => {
    if (!detail || defaultTabSet.current) return;
    defaultTabSet.current = true;
    if (!detail.viewer_is_creator) {
      setTab(workerHasActiveWork ? 'work' : 'response');
    } else if (showAssignmentsTabFromData) {
      setTab('responses');
    }
  }, [detail, hasSession, showAssignmentsTabFromData, workerHasActiveWork]);

  useEffect(() => {
    if (!showAssignmentsTabFromData && tab === 'responses') {
      setTab(showWorkerWorkTab ? 'work' : showResponseTab ? 'response' : 'activity');
    }
    if (!showResponseTab && tab === 'response') {
      setTab(showWorkerWorkTab ? 'work' : 'activity');
    }
    if (!showWorkerWorkTab && tab === 'work') {
      setTab(showResponseTab ? 'response' : 'activity');
    }
    if (!showDecisionsTab && tab === 'decisions') {
      setTab(showAssignmentsTabFromData ? 'responses' : 'activity');
    }
    if (!showRefundsTab && tab === 'refunds') {
      setTab(showAssignmentsTabFromData ? 'responses' : 'activity');
    }
  }, [showAssignmentsTabFromData, showDecisionsTab, showRefundsTab, showResponseTab, showWorkerWorkTab, tab]);

  const progress = useMemo(() => {
    if (!detail) return null;
    return fundingProgress(detail.contributed_total_kobo, detail.budget_total_kobo);
  }, [detail]);

  const canContribute = Boolean(hasSession && detail && projectViewerMayContribute(detail));
  const showGuestContributeEntry = Boolean(
    !hasSession && detail && projectShowsFundingRaised(detail.funding_status) && guestMaySeeProjectContributeCta(detail),
  );

  const openGuestRespondAuth = useCallback(() => {
    contextualAuth.requestAuth({ type: 'navigate', path: `/project/${id}` });
  }, [contextualAuth, id]);

  const openContributeEntry = useCallback(() => {
    if (!detail) return;
    if (hasSession && canContribute) {
      setContributeOpen(true);
      return;
    }
    if (!hasSession) {
      contextualAuth.requestAuth({ type: 'contribute', projectId: id });
    }
  }, [canContribute, contextualAuth, detail, hasSession, id]);

  useEffect(() => {
    if (!hasSession || !detail || contributeResumeConsumed.current) return;
    if (search.get(RESUME_CONTRIBUTE_QUERY) !== '1') return;
    contributeResumeConsumed.current = true;
    router.replace(`/project/${id}`);
    if (canContribute) setContributeOpen(true);
  }, [canContribute, detail, hasSession, id, router, search]);

  useEffect(() => {
    if (!hasSession || !detail || !canContribute || walletContributeResumeConsumed.current) return;
    if (!wallet.isSuccess) return;
    const followUp = readPendingFollowUp();
    if (followUp?.kind !== 'wallet_project_contribute' || followUp.projectId !== id) return;
    walletContributeResumeConsumed.current = true;
    consumePendingFollowUp();
    setContributeOpen(true);
    setAutoSubmitContributeMajor(followUp.amountMajor);
  }, [canContribute, detail, hasSession, id, wallet.isSuccess]);

  const canInviteContributors = Boolean(
    hasSession &&
      detail?.viewer_is_creator &&
      detail.funding_visibility === 'invite_only',
  );
  const budgetMajor = detail ? detail.budget_total_kobo / 100 : 0;
  const flowRequest = useMemo(
    () => (detail ? projectToRespondable(detail) : null),
    [detail],
  );

  const initialOfferInput = useMemo(
    () => projectResponseWizardInitialOffer(existingResponse?.quotedAmount, budgetMajor),
    [existingResponse?.quotedAmount, budgetMajor],
  );
  const initialMessage = existingResponse?.message ?? '';

  const beginFlow = useCallback(() => {
    if (!flowRequest) return;
    if (workerHasActiveWork && !existingResponse) return;
    respond.reset();
    setFlowStep(0);
    setFlowKey((k) => k + 1);
    setInFlow(true);
  }, [existingResponse, flowRequest, respond, workerHasActiveWork]);

  const exitFlow = () => {
    setInFlow(false);
    setFlowStep(0);
  };

  const submitResponse = (payload: {
    message: string | null;
    quotedAmount: number | null;
    proposedDeliveryDurationValue: number;
    proposedDeliveryDurationUnit: import('@/features/requests/delivery-duration').DeliveryDurationUnit;
  }) => {
    const compensation = projectRespondCompensationMajor(payload.quotedAmount, budgetMajor);
    if (compensation === null) {
      toast.warning('Enter a valid compensation amount.');
      return;
    }
    if (budgetMajor > 0 && compensation > budgetMajor) {
      toast.warning('Your offer cannot exceed the project budget.');
      return;
    }
    respond.mutate(
      {
        projectId: id,
        message: payload.message,
        compensationMajor: compensation,
        proposedDeliveryDurationValue: payload.proposedDeliveryDurationValue,
        proposedDeliveryDurationUnit: payload.proposedDeliveryDurationUnit,
      },
      {
        onError: (error) => {
          toast.error(toUserMessage(error));
        },
        onSuccess: () => {
          exitFlow();
          setTab('response');
          toast.success(existingResponse ? 'Response updated' : 'Response sent');
        },
      },
    );
  };

  const confirmCancelProject = () => {
    const confirmed = window.confirm(
      'Cancel project?\n\nThis deletes the project and removes it from your profile and the home feed.',
    );
    if (!confirmed) return;
    cancelProject.mutate(id, {
      onSuccess: () => {
        toast.success('Project deleted');
        router.back();
      },
    });
  };

  const confirmWithdraw = () => {
    if (
      !window.confirm(
        'Cancel response?\n\nYou can respond again later if the project is still open.',
      )
    ) {
      return;
    }
    withdraw.mutate(id, {
      onSuccess: () => toast.success('Response cancelled'),
    });
  };

  const workerAssignmentsLoading =
    Boolean(detail && !detail.viewer_is_creator) && myProjectAssignments.isPending;

  if (project.isPending || (hasSession && (workerAssignmentsLoading || (showResponseTab && respondMetaPending)))) {
    return (
      <Screen className="flex min-h-0 flex-1 flex-col">
        <RequestFlowHeader title={headerTitle} onBack={backFromProject} />
        <ProjectDetailSkeleton />
      </Screen>
    );
  }

  if (project.isError) {
    return (
      <Screen className="flex min-h-0 flex-1 flex-col">
        <RequestFlowHeader title="Project" onBack={backFromProject} />
        <div className="px-5">
          <InlineError error={project.error} onRetry={() => void project.refetch()} />
        </div>
      </Screen>
    );
  }

  if (!detail) {
    return (
      <Screen className="flex min-h-0 flex-1 flex-col">
        <RequestFlowHeader title="Project" onBack={backFromProject} />
        <EmptyState
          icon="lock-closed-outline"
          title="Project unavailable"
          message="This project may be private, invite-only, or restricted."
        />
      </Screen>
    );
  }

  if (inFlow && flowRequest) {
    return (
      <Screen className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col bg-canvas">
          <ResponseCreationFlow
            key={flowKey}
            step={flowStep}
            onStepChange={setFlowStep}
            onExit={exitFlow}
            request={flowRequest}
            initialYourOffer={initialOfferInput}
            initialMessage={initialMessage}
            initialProposedDeliveryDurationValue={existingResponse?.proposedDeliveryDurationValue}
            initialProposedDeliveryDurationUnit={existingResponse?.proposedDeliveryDurationUnit}
            isUpdate={Boolean(existingResponse)}
            submitting={respond.isPending}
            submitError={respond.error ?? null}
            onSubmit={submitResponse}
          />
        </div>
      </Screen>
    );
  }

  const badge = projectDetailBadge({
    status: detail.status,
    funding_status: detail.funding_status,
  });
  const metaTime = detail.funding_deadline_at
    ? formatDetailDeadlineRelative(detail.funding_deadline_at)
    : detail.funding_opened_at
      ? formatWhenHome(detail.funding_opened_at)
      : 'Recently';

  const locationLabel = detail.location_label
    ? formatCoarseLocationLabel(detail.location_label)
    : 'Not set';

  const creatorProfile = projectCreatorProfileFields(detail);
  const showAssignmentsTab = hasSession && showAssignmentsTabFromData;
  const groupChatConversationId = hasSession ? (detail.group_chat_conversation_id ?? null) : null;
  const groupChatUnread = hasSession ? (detail.group_chat_unread_count ?? 0) : 0;
  const workerPreHandshakeConversationId = hasSession ? (workerPreHandshakeChat.data ?? null) : null;
  const showWorkerDiscussFab = Boolean(workerPreHandshakeConversationId);
  const showGroupChatFab = Boolean(groupChatConversationId);
  const respondCta =
    tab === 'response' && showResponseTab && !existingResponse && respondAllowed
      ? {
          label: hasSession ? 'Respond' : 'Sign in to respond',
          onClick: hasSession ? beginFlow : openGuestRespondAuth,
        }
      : null;
  const scrollBottomPadding =
    showWorkerDiscussFab || showGroupChatFab ? 'pb-32' : respondCta ? 'pb-28' : 'pb-12';

  const canEditProject =
    detail.viewer_is_creator &&
    isProjectEditable({
      status: detail.status,
      funding_status: detail.funding_status,
      funding_deadline_at: detail.funding_deadline_at,
      response_count: detail.response_count,
      contributed_total_kobo: detail.contributed_total_kobo,
      is_editable: detail.is_editable,
    });

  const fundingUnsuccessful = isProjectFundingUnsuccessfulView({
    status: detail.status,
    funding_status: detail.funding_status,
  });
  const showCreatorRepost = detail.viewer_is_creator && fundingUnsuccessful;

  const creatorMenuActions: OverflowMenuAction[] = [];

  if (canEditProject) {
    creatorMenuActions.push(
      {
        label: 'Edit',
        icon: overflowMenuIcons.edit,
        onPress: () => router.push(`/project/new?edit=${id}`),
      },
      {
        label: 'Cancel',
        icon: overflowMenuIcons.cancel,
        destructive: true,
        onPress: confirmCancelProject,
      },
    );
  } else if (detail.viewer_is_creator && fundingUnsuccessful) {
    creatorMenuActions.push({
      label: 'Cancel',
      icon: overflowMenuIcons.cancel,
      destructive: true,
      onPress: confirmCancelProject,
    });
  }

  const headerMenuActions = detail.viewer_is_creator
    ? [
        ...postOverflow.menuActions.filter(isPostOverflowShareAction),
        ...creatorMenuActions,
      ]
    : postOverflow.menuActions;

  return (
    <Screen className="relative flex min-h-0 flex-1 flex-col">
      <RequestFlowHeader
        title={headerTitle}
        onBack={backFromProject}
        menuActions={headerMenuActions.length > 0 ? headerMenuActions : undefined}
      />

      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          className={`h-full overflow-y-auto px-5 ${scrollBottomPadding}`}
        >
          <div className="flex flex-col gap-5">
            <RequestMetaRow badgeLabel={badge.label} badgeTone={badge.tone} trailing={metaTime} />

            <RequestTitleSection title={detail.title} description={detail.description} />

            <RequestPostMediaSection
              attachmentPath={detail.attachment_path}
              videoPath={detail.video_path}
              videoPosterPath={detail.video_poster_path}
            />

            {progress ? (
              <ProjectFundingCard
                budgetLabel={formatMoney(koboToMajor(detail.budget_total_kobo), MARKET.currency)}
                contributedLabel={formatMoney(
                  koboToMajor(detail.contributed_total_kobo),
                  MARKET.currency,
                )}
                progressPct={progress.pctBudget}
                whenLabel={
                  detail.funding_deadline_at
                    ? formatDetailDeadlineRelative(detail.funding_deadline_at)
                    : 'Not set'
                }
                locationLabel={locationLabel}
                fundingStatusLabel={detail.funding_status}
                showContributedProgress={projectShowsFundingRaised(detail.funding_status)}
                onOpenContribute={
                  canContribute || showGuestContributeEntry ? openContributeEntry : undefined
                }
                onOpenInvite={
                  canInviteContributors &&
                  projectShowsFundingRaised(detail.funding_status)
                    ? () => setInviteOpen(true)
                    : undefined
                }
                currency={MARKET.currency}
                budgetBreakdown={
                  detail.viewer_may_view_budget_breakdown &&
                  detail.paid_out_total_kobo != null &&
                  detail.reserved_total_kobo != null &&
                  detail.available_total_kobo != null
                    ? {
                        paidOutKobo: detail.paid_out_total_kobo,
                        reservedKobo: detail.reserved_total_kobo,
                        availableKobo: detail.available_total_kobo,
                      }
                    : null
                }
              />
            ) : null}

            <RequestTagsLine slugs={detail.tag_slugs} />

            {!detail.viewer_is_creator && detail.creator_display_name ? (
              <RequestPersonCard
                avatarSize="sm"
                avatarPath={detail.creator_avatar_path}
                name={detail.creator_display_name}
                ratingAverage={creatorProfile.ratingAverage}
                ratingCount={creatorProfile.ratingCount}
                completionPercent={creatorProfile.completionPercent}
                identityVerified={creatorProfile.identityVerified}
                onPress={() => setCreatorProfilePreview(personProfileFromProjectDetail(detail))}
              />
            ) : null}

            {showCreatorRepost ? (
              <Button
                label="Repost"
                size="lg"
                onClick={() => router.push(`/project/new?from=${id}`)}
              />
            ) : null}

            <ProjectDetailTabs
              active={tab}
              onChange={setTab}
              showAssignments={showAssignmentsTab}
              showResponse={showResponseTab}
              showWorkerWork={showWorkerWorkTab}
              showDecisions={showDecisionsTab}
              showRefunds={showRefundsTab}
            />

            <div className="flex flex-col gap-3 pb-2">
              {tab === 'work' && showWorkerWorkTab ? (
                <ProjectWorkerWorkPanel
                  projectId={id}
                  assignments={workerActiveAssignments}
                  assignmentsLoading={myProjectAssignments.isPending}
                  assignmentsError={
                    myProjectAssignments.error instanceof Error
                      ? myProjectAssignments.error
                      : null
                  }
                  onRetry={() => void myProjectAssignments.refetch()}
                />
              ) : null}
              {tab === 'response' && showResponseTab ? (
                <ProjectResponseTabPanel
                  budgetMajor={budgetMajor}
                  existingResponse={existingResponse}
                  respondAllowed={respondAllowed && !workerHasActiveWork}
                  respondError={respond.error instanceof Error ? respond.error : null}
                  withdrawError={withdraw.error instanceof Error ? withdraw.error : null}
                  withdrawLoading={withdraw.isPending}
                  onEditResponse={beginFlow}
                  onCancelResponse={confirmWithdraw}
                  onDiscussPress={
                    workerPreHandshakeConversationIdForUnread
                      ? () =>
                          router.push(
                            conversationHref(
                              workerPreHandshakeConversationIdForUnread,
                              `/project/${id}`,
                            ),
                          )
                      : undefined
                  }
                  discussUnreadCount={workerPreHandshakeUnread}
                />
              ) : null}
              {tab === 'responses' && showAssignmentsTab ? (
                <ProjectResponsesPanel
                  responses={projectResponses}
                  allowDiscuss={Boolean(detail.viewer_is_creator)}
                  allowReview={Boolean(detail.viewer_is_creator)}
                  projectId={id}
                  requesterOffer={budgetMajor}
                />
              ) : null}
              {tab === 'decisions' && showDecisionsTab ? (
                <ProjectDecisionsPanel
                  projectId={id}
                  decisions={openVotes}
                  fundingFullyFunded={detail.funding_status === 'fully_funded'}
                />
              ) : null}
              {tab === 'refunds' && showRefundsTab ? (
                <ProjectRefundsPanel projectId={id} refunds={projectRefunds} />
              ) : null}
              {tab === 'activity' ? (
                !hasSession && activity.isPending && activity.fetchStatus === 'idle' ? (
                  <EmptyState
                    icon="time-outline"
                    title="Sign in to see activity"
                    message="Contribution updates are visible to signed-in members."
                  />
                ) : (
                  <ProjectActivityPanel activity={activity} />
                )
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <PersonProfileSheet
        open={creatorProfilePreview !== null}
        profile={creatorProfilePreview}
        onClose={() => setCreatorProfilePreview(null)}
      />

      <ProjectContributeModal
        open={contributeOpen}
        projectId={id}
        projectTitle={detail.title}
        minContributionMajor={koboToMajor(detail.min_contribution_kobo)}
        maxContributionMajor={projectContributionRemainingMajor(
          detail.budget_total_kobo,
          detail.contributed_total_kobo,
        )}
        onClose={() => setContributeOpen(false)}
        onContributed={setContributionThanks}
        autoSubmitAmountMajor={autoSubmitContributeMajor}
        onAutoSubmitHandled={() => setAutoSubmitContributeMajor(null)}
      />

      {canInviteContributors ? (
        <ProjectInviteContributorsModal
          open={inviteOpen}
          projectId={id}
          onClose={() => setInviteOpen(false)}
        />
      ) : null}

      {respondCta && nearEnd ? (
        <ScrollEndRespondButton label={respondCta.label} onClick={respondCta.onClick} />
      ) : null}

      <ProjectContributeSuccessOverlay
        open={contributionThanks !== null}
        amountLabel={
          contributionThanks === null ? '' : formatMoney(contributionThanks, MARKET.currency)
        }
        projectTitle={detail.title}
        fromCreator={detail.viewer_is_creator}
        onContinue={() => setContributionThanks(null)}
      />

      {workerPreHandshakeConversationId ? (
        <ProjectGroupChatFab
          accessibilityLabel="Open chat with creator"
          onPress={() =>
            router.push(
              conversationHref(workerPreHandshakeConversationId, `/project/${id}`),
            )
          }
        />
      ) : null}
      {groupChatConversationId ? (
        <ProjectGroupChatFab
          unreadCount={groupChatUnread}
          onPress={() =>
            router.push(conversationHref(groupChatConversationId, `/project/${id}`))
          }
        />
      ) : null}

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
    </Screen>
  );
}