'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PersonProfileSheet,
  type PersonProfilePreview,
} from '@/components/profile/PersonProfileSheet';
import { ProjectContributeSuccessOverlay } from '@/components/project-flow/ProjectContributeSuccessOverlay';
import { ProjectInviteContributorsModal } from '@/components/project-flow/ProjectInviteContributorsModal';
import { ProjectGroupChatFab } from '@/components/project-flow/ProjectGroupChatFab';
import { ProjectActivityPanel } from '@/components/project-flow/ProjectDetailTabPanels';
import { ProjectCloseSheet } from '@/components/project-flow/ProjectCloseSheet';
import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { ProjectContributorsPanel } from '@/components/project-flow/ProjectContributorsPanel';
import { ProjectDecisionsPanel } from '@/components/project-flow/ProjectDecisionsPanel';
import { ProjectFinancesPanel } from '@/components/project-flow/ProjectFinancesPanel';
import { ProjectResponsesPanel } from '@/components/project-flow/ProjectResponsesPanel';
import { ProjectDetailTabs, type ProjectDetailTab } from '@/components/project-flow/ProjectDetailTabs';
import { ProjectFundingCard } from '@/components/project-flow/ProjectFundingCard';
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
import { projectDetailBadge } from '@/features/projects/project-status';
import { projectFundingProgressPct } from '@/features/projects/project-funding';
import { useProjectDecisions } from '@/features/projects/project-funding-api';
import {
  formatCoarseLocationLabel,
  formatMoney,
  formatDetailDeadlineRelative,
  formatWhenHome,
} from '@/lib/format';
import { readRememberedView, writeRememberedView } from '@/lib/navigation/scroll-offset-store';
import { useRememberedScroll } from '@/lib/navigation/use-remembered-scroll';
import { useRouteParam } from '@/lib/route-param';
import { toast } from 'sonner';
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

export function ProjectDetailPage() {
  const router = useRouter();
  const search = useSearchParams();
  const contextualAuth = useContextualAuth();
  const hasSession = useHasSession();
  const id = useRouteParam('id');
  const backFromProject = useProjectDetailBack();
  const contributeResumeConsumed = useRef(false);
  const [tab, setTab] = useState<ProjectDetailTab>('activity');
  const [closeOpen, setCloseOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [contributionThanks, setContributionThanks] = useState<number | null>(null);
  const [commitResume, setCommitResume] = useState<{
    obligationId: string;
    amountMajor: number;
  } | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [creatorProfilePreview, setCreatorProfilePreview] = useState<PersonProfilePreview | null>(
    null,
  );
  const defaultTabSet = useRef(false);
  const { nearEnd, scrollRef } = useNearScrollEnd();
  const rememberScroll = useRememberedScroll(`screen:project:${id}`);
  const pageScrollRef = useCallback(
    (node: HTMLDivElement | null) => {
      scrollRef(node);
      rememberScroll(node);
    },
    [rememberScroll, scrollRef],
  );

  const profile = useOptionalMyProfile();
  const project = useProject(id);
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
  const showWorkerWorkTab = Boolean(
    hasSession && detail && !detail.viewer_is_creator && workerHasActiveWork,
  );
  const isMember = Boolean(detail?.viewer_is_creator || detail?.viewer_is_contributor);
  const showResponseTab = Boolean(
    detail && !detail.viewer_is_creator && !workerHasActiveWork && detail.status === 'live',
  );
  const decisions = useProjectDecisions(id, Boolean(detail));
  const hasDecisions =
    (decisions.data?.funding.length ?? 0) + (decisions.data?.payments.length ?? 0) > 0;

  const tabs = useMemo(() => {
    const next: ProjectDetailTab[] = [];
    if (showWorkerWorkTab) next.push('work');
    if (showResponseTab) next.push('response');
    if (hasSession && mayViewAssignments) next.push('workers');
    if (detail?.viewer_is_creator) next.push('contributors');
    if (hasSession && (isMember || hasDecisions)) next.push('decisions');
    if (hasSession && isMember) next.push('finances');
    next.push('activity');
    return next;
  }, [
    detail?.viewer_is_creator,
    hasDecisions,
    hasSession,
    isMember,
    mayViewAssignments,
    showResponseTab,
    showWorkerWorkTab,
  ]);

  const tabParam = search.get('tab');
  useEffect(() => {
    if (tabParam && tabs.includes(tabParam as ProjectDetailTab)) {
      setTab(tabParam as ProjectDetailTab);
    }
  }, [tabParam, tabs]);

  useEffect(() => {
    if (!detail || defaultTabSet.current) return;
    defaultTabSet.current = true;
    if (tabParam) return;
    const remembered = readRememberedView(`project-tab:${id}`) as ProjectDetailTab | null;
    if (remembered) {
      setTab(remembered);
    } else if (!detail.viewer_is_creator) {
      setTab(workerHasActiveWork ? 'work' : 'response');
    } else {
      setTab('workers');
    }
  }, [detail, id, tabParam, workerHasActiveWork]);

  const activeTab = tabs.includes(tab) ? tab : tabs[0]!;

  const openGuestRespondAuth = useCallback(() => {
    contextualAuth.requestAuth({ type: 'navigate', path: `/project/${id}` });
  }, [contextualAuth, id]);

  useEffect(() => {
    if (!hasSession || !detail || contributeResumeConsumed.current) return;
    if (search.get(RESUME_CONTRIBUTE_QUERY) !== '1') return;
    contributeResumeConsumed.current = true;
    router.replace(`/project/${id}?tab=decisions`);
  }, [detail, hasSession, id, router, search]);

  useEffect(() => {
    if (!hasSession) return;
    const followUp = readPendingFollowUp();
    if (followUp?.kind !== 'wallet_project_contribute' || followUp.projectId !== id) return;
    consumePendingFollowUp();
    setCommitResume({ obligationId: followUp.obligationId, amountMajor: followUp.amountMajor });
    setTab('decisions');
  }, [hasSession, id]);

  const canInviteContributors = Boolean(
    hasSession &&
      detail?.viewer_is_creator &&
      detail.status === 'live' &&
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

  const deleteProject = () => {
    cancelProject.mutate(id, {
      onSuccess: () => {
        toast.success('Project deleted');
        router.back();
      },
    });
  };

  const submitWithdraw = () => {
    withdraw.mutate(id, {
      onSuccess: () => {
        setWithdrawOpen(false);
        toast.success('Response cancelled');
      },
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

  const badge = projectDetailBadge(detail.status);
  const targetDatePassed = new Date(detail.funding_deadline_at).getTime() <= Date.now();
  const targetDateLabel = targetDatePassed
    ? formatWhenHome(detail.funding_deadline_at)
    : formatDetailDeadlineRelative(detail.funding_deadline_at);
  const metaTime = formatWhenHome(detail.created_at);

  const locationLabel = detail.location_label
    ? formatCoarseLocationLabel(detail.location_label)
    : 'Not set';

  const creatorProfile = projectCreatorProfileFields(detail);
  const groupChatConversationId = hasSession ? (detail.group_chat_conversation_id ?? null) : null;
  const groupChatUnread = hasSession ? (detail.group_chat_unread_count ?? 0) : 0;
  const workerPreHandshakeConversationId = hasSession ? (workerPreHandshakeChat.data ?? null) : null;
  const showWorkerDiscussFab = Boolean(workerPreHandshakeConversationId);
  const showGroupChatFab = Boolean(groupChatConversationId);
  const respondCta =
    activeTab === 'response' && showResponseTab && !existingResponse && respondAllowed
      ? {
          label: hasSession ? 'Respond' : 'Sign in to respond',
          onClick: hasSession ? beginFlow : openGuestRespondAuth,
        }
      : null;
  const scrollBottomPadding =
    showWorkerDiscussFab || showGroupChatFab ? 'pb-32' : respondCta ? 'pb-28' : 'pb-12';

  const canEditProject = detail.viewer_is_creator && isProjectEditable(detail);

  const creatorMenuActions: OverflowMenuAction[] = [];

  if (canEditProject) {
    creatorMenuActions.push(
      {
        label: 'Edit',
        icon: overflowMenuIcons.edit,
        onPress: () => router.push(`/project/new?edit=${id}`),
      },
      {
        label: 'Delete',
        icon: overflowMenuIcons.cancel,
        destructive: true,
        onPress: () => setDeleteOpen(true),
      },
    );
  }
  if (detail.viewer_is_creator && detail.status === 'live') {
    creatorMenuActions.push({
      label: 'Close project',
      icon: overflowMenuIcons.cancel,
      destructive: true,
      onPress: () => setCloseOpen(true),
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
          ref={pageScrollRef}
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

            <ProjectFundingCard
              budgetLabel={formatMoney(koboToMajor(detail.budget_total_kobo), MARKET.currency)}
              contributedLabel={formatMoney(
                koboToMajor(detail.contributed_total_kobo),
                MARKET.currency,
              )}
              progressPct={projectFundingProgressPct(
                detail.contributed_total_kobo,
                detail.budget_total_kobo,
              )}
              whenLabel={targetDateLabel}
              locationLabel={locationLabel}
              onOpenInvite={canInviteContributors ? () => setInviteOpen(true) : undefined}
            />

            <RequestTagsLine slugs={detail.tag_slugs} />

            {!detail.viewer_is_creator && detail.creator_display_name ? (
              <RequestPersonCard
                avatarSize="sm"
                avatarPath={detail.creator_avatar_path}
                name={detail.creator_display_name}
                ratingAverage={creatorProfile.ratingAverage}
                ratingCount={creatorProfile.ratingCount}
                identityVerified={creatorProfile.identityVerified}
                onPress={() => setCreatorProfilePreview(personProfileFromProjectDetail(detail))}
              />
            ) : null}

            <ProjectDetailTabs
              active={activeTab}
              onChange={(next) => {
                writeRememberedView(`project-tab:${id}`, next);
                setTab(next);
              }}
              tabs={tabs}
            />

            <div className="flex flex-col gap-3 pb-2">
              {activeTab === 'work' ? (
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
              {activeTab === 'response' ? (
                <ProjectResponseTabPanel
                  budgetMajor={budgetMajor}
                  existingResponse={existingResponse}
                  respondAllowed={respondAllowed && !workerHasActiveWork}
                  respondError={respond.error instanceof Error ? respond.error : null}
                  withdrawError={withdraw.error instanceof Error ? withdraw.error : null}
                  withdrawLoading={withdraw.isPending}
                  onEditResponse={beginFlow}
                  onCancelResponse={() => setWithdrawOpen(true)}
                  // The floating button is the team chat here, so the private chat needs its own.
                  onDiscussPress={
                    groupChatConversationId && workerPreHandshakeConversationIdForUnread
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
              {activeTab === 'workers' ? (
                <ProjectResponsesPanel
                  responses={projectResponses}
                  allowDiscuss={Boolean(detail.viewer_is_creator)}
                  allowReview={Boolean(detail.viewer_is_creator && detail.status === 'live')}
                  projectId={id}
                  requesterOffer={budgetMajor}
                />
              ) : null}
              {activeTab === 'contributors' ? (
                <ProjectContributorsPanel
                  projectId={id}
                  projectLive={detail.status === 'live'}
                />
              ) : null}
              {activeTab === 'decisions' ? (
                <ProjectDecisionsPanel
                  projectId={id}
                  decisions={decisions}
                  resume={commitResume}
                  onResumeHandled={() => setCommitResume(null)}
                  onCommitted={setContributionThanks}
                />
              ) : null}
              {activeTab === 'finances' ? <ProjectFinancesPanel projectId={id} /> : null}
              {activeTab === 'activity' ? (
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

      {detail.viewer_is_creator ? (
        <ProjectCloseSheet open={closeOpen} projectId={id} onClose={() => setCloseOpen(false)} />
      ) : null}

      <ConfirmSheet
        open={withdrawOpen}
        icon="close-circle-outline"
        title="Cancel response?"
        cancelLabel="Keep response"
        confirmLabel="Cancel response"
        loading={withdraw.isPending}
        errorMessage={withdraw.isError ? toUserMessage(withdraw.error) : null}
        onClose={() => setWithdrawOpen(false)}
        onConfirm={submitWithdraw}
      >
        <p>You can respond again later if the project is still open.</p>
      </ConfirmSheet>

      {detail.viewer_is_creator ? (
        <ConfirmSheet
          open={deleteOpen}
          icon="trash-outline"
          title="Delete project?"
          cancelLabel="Keep project"
          confirmLabel="Delete"
          loading={cancelProject.isPending}
          errorMessage={cancelProject.isError ? toUserMessage(cancelProject.error) : null}
          onClose={() => {
            cancelProject.reset();
            setDeleteOpen(false);
          }}
          onConfirm={deleteProject}
        >
          <p>This removes the project from your profile and the home feed.</p>
        </ConfirmSheet>
      ) : null}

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

      {workerPreHandshakeConversationId && !groupChatConversationId ? (
        <ProjectGroupChatFab
          accessibilityLabel="Open chat with creator"
          unreadCount={workerPreHandshakeUnread}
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