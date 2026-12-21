import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomSheetModal } from '@gorhom/bottom-sheet';

import {
  ProjectContributeSheet,
  type ProjectContributeInsufficientWalletPrompt,
  type ProjectContributeSheetHandle,
} from '@/components/project-flow/ProjectContributeSheet';
import { PersonProfileBottomSheet } from '@/components/PersonProfileBottomSheet';
import { InsufficientWalletSheet } from '@/components/request-flow/InsufficientWalletSheet';
import { RequestPersonCard } from '@/components/request-flow/RequestPersonCard';
import { ProjectDetailTabs, type ProjectDetailTab } from '@/components/project-flow/ProjectDetailTabs';
import { ProjectResponseTabPanel } from '@/components/project-flow/ProjectResponseTabPanel';
import { ProjectResponsesPanel } from '@/components/project-flow/ProjectResponsesPanel';
import { ResponseCreationFlow } from '@/components/ResponseCreationFlow';
import { ProjectGroupChatFab } from '@/components/project-flow/ProjectGroupChatFab';
import { useWorkerProjectPreHandshakeConversation } from '@/features/projects/project-conversation-api';
import { useConversationUnreadCount } from '@/features/requests/conversation-inbox-api';
import {
  projectRespondCompensationMajor,
  projectResponseWizardInitialOffer,
  projectToRespondable,
  useProjectForRespond,
  useRespondToProject,
  useWithdrawProjectResponse,
} from '@/features/projects/project-responses-api';
import { toUserMessage } from '@/lib/supabase/errors';
import { showAppToast } from '@/lib/toast';
import { ProjectFundingCard } from '@/components/project-flow/ProjectFundingCard';
import { RequestPostMediaSection } from '@/components/request-flow/RequestPostMediaSection';
import { RequestFlowHeader } from '@/components/request-flow/RequestFlowHeader';
import { RequestMetaRow } from '@/components/request-flow/RequestMetaRow';
import { RequestTagsLine } from '@/components/request-flow/RequestTagsLine';
import { RequestTitleSection } from '@/components/request-flow/RequestTitleSection';
import {
  ScrollEndRespondButton,
  useNearScrollEnd,
} from '@/components/request-flow/ScrollEndRespondButton';
import { Screen } from '@/components/ui/Screen';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { RequestDetailSkeleton } from '@/components/ui/content-skeletons';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { MARKET } from '@/config';
import {
  useCancelProject,
  useProject,
  useProjectActivity,
  useProjectResponses,
} from '@/features/projects/project-api';
import { isProjectEditable } from '@/features/projects/edit-eligibility';
import { projectCreatorProfileFields } from '@/features/projects/project-creator-profile';
import { projectViewerMayViewAssignments } from '@/features/projects/project-assignments-visibility';
import {
  projectContributionRemainingMajor,
  projectViewerMayContribute,
} from '@/features/projects/project-contribute';
import { projectDetailBadge } from '@/features/projects/project-status';
import { useProfile } from '@/features/profile/api';
import {
  formatAgo,
  formatCoarseLocationLabel,
  formatMoney,
  formatWhenHome,
} from '@/lib/format';
import { usePullToRefresh } from '@/lib/query/use-pull-to-refresh';
import { useMyWallet } from '@/features/wallet/api';
import {
  consumePendingFollowUp,
  readPendingFollowUp,
  savePendingFollowUp,
} from '@/features/auth/pending-follow-up';
import { openWalletTopUp } from '@/features/wallet/top-up';
import { usePostOverflowActions } from '@/features/social/use-post-overflow-actions';
import { MARKETPLACE_CONTENT_REPORT_ISSUES } from '@/features/support/report-issue-options';
import { ReportIssueModal } from '@/components/ReportIssueModal';

function koboToMajor(kobo: number) {
  return kobo / 100;
}

function fundingProgress(contributed: number, budget: number, minTarget: number) {
  const pctBudget = budget > 0 ? Math.min(100, Math.round((contributed / budget) * 100)) : 0;
  const metMin = contributed >= minTarget;
  return { pctBudget, metMin };
}

export function ProjectDetailScreen({ projectId }: { projectId: string }) {
  const safeInsets = useSafeAreaInsets();
  const [tab, setTab] = useState<ProjectDetailTab>('activity');
  const defaultTabSet = useRef(false);
  const listRef = useRef<FlatList | null>(null);
  const { nearEnd, onScroll, onContentSizeChange, onLayout } = useNearScrollEnd(tab);
  const [inFlow, setInFlow] = useState(false);
  const [flowStep, setFlowStep] = useState(0);
  const [flowKey, setFlowKey] = useState(0);
  const [insufficientWalletPrompt, setInsufficientWalletPrompt] =
    useState<ProjectContributeInsufficientWalletPrompt | null>(null);
  const contributeSheetRef = useRef<ProjectContributeSheetHandle>(null);
  const walletContributeResumeConsumed = useRef(false);
  const creatorProfileSheetRef = useRef<BottomSheetModal>(null);

  const project = useProject(projectId);
  const cancelProject = useCancelProject();
  const { existingResponse, respondAllowed, isPending: respondMetaPending } =
    useProjectForRespond(projectId);
  const respond = useRespondToProject();
  const withdraw = useWithdrawProjectResponse();
  const wallet = useMyWallet();
  const mayViewAssignments = Boolean(
    project.data && projectViewerMayViewAssignments(project.data),
  );
  const projectResponses = useProjectResponses(projectId, { enabled: mayViewAssignments });
  const activity = useProjectActivity(projectId);
  const profile = useProfile();
  const detail = project.data;
  const postOverflow = usePostOverflowActions({
    entity: 'project',
    entityId: projectId,
    authorUserId: detail?.creator_id ?? '00000000-0000-0000-0000-000000000000',
    authorDisplayName: detail?.creator_display_name ?? null,
    title: detail?.title ?? 'Project',
    isOwn: Boolean(detail?.viewer_is_creator),
  });
  const workerPreHandshakeChat = useWorkerProjectPreHandshakeConversation(
    projectId,
    Boolean(detail && !detail.viewer_is_creator && existingResponse),
  );
  const workerPreHandshakeConversationId = workerPreHandshakeChat.data ?? null;
  const workerPreHandshakeUnread = useConversationUnreadCount(workerPreHandshakeConversationId);
  const showAssignmentsTabFromData = Boolean(
    detail && projectViewerMayViewAssignments(detail),
  );

  const showResponseTab = Boolean(detail && !detail.viewer_is_creator);

  useEffect(() => {
    if (!detail || defaultTabSet.current) return;
    defaultTabSet.current = true;
    if (!detail.viewer_is_creator) {
      setTab('response');
    } else if (showAssignmentsTabFromData) {
      setTab('assignments');
    }
  }, [detail, showAssignmentsTabFromData]);

  useEffect(() => {
    if (!showAssignmentsTabFromData && tab === 'assignments') {
      setTab(showResponseTab ? 'response' : 'activity');
    }
    if (!showResponseTab && tab === 'response') {
      setTab('activity');
    }
  }, [showAssignmentsTabFromData, showResponseTab, tab]);

  const creatorUsername =
    detail && profile.data?.id === detail.creator_id ? profile.data.username ?? null : null;

  const refetchAll = useCallback(async () => {
    await Promise.all([
      project.refetch(),
      projectResponses.refetch(),
      activity.refetch(),
    ]);
  }, [activity.refetch, project.refetch, projectResponses.refetch]);

  const { refreshing, onRefresh } = usePullToRefresh(refetchAll);

  const progress = useMemo(() => {
    if (!detail) return null;
    return fundingProgress(
      detail.contributed_total_kobo,
      detail.budget_total_kobo,
      detail.min_funding_target_kobo,
    );
  }, [detail]);

  const canContribute = Boolean(detail && projectViewerMayContribute(detail));

  useFocusEffect(
    useCallback(() => {
      if (!canContribute || walletContributeResumeConsumed.current || !wallet.isSuccess) return;
      const followUp = readPendingFollowUp();
      if (followUp?.kind !== 'wallet_project_contribute' || followUp.projectId !== projectId) return;
      walletContributeResumeConsumed.current = true;
      const amountMajor = followUp.amountMajor;
      consumePendingFollowUp();
      contributeSheetRef.current?.present();
      contributeSheetRef.current?.submitAmountMajor(amountMajor);
    }, [canContribute, projectId, wallet.isSuccess]),
  );

  const headerTitle = detail?.viewer_is_creator ? 'Your project' : 'Project';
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
    respond.reset();
    setFlowStep(0);
    setFlowKey((k) => k + 1);
    setInFlow(true);
  }, [flowRequest, respond]);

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
      showAppToast('Enter a valid compensation amount.', 'warning');
      return;
    }
    if (budgetMajor > 0 && compensation > budgetMajor) {
      showAppToast('Your offer cannot exceed the project budget.', 'warning');
      return;
    }
    respond.mutate(
      {
        projectId,
        message: payload.message,
        compensationMajor: compensation,
        proposedDeliveryDurationValue: payload.proposedDeliveryDurationValue,
        proposedDeliveryDurationUnit: payload.proposedDeliveryDurationUnit,
      },
      {
        onError: (error) => {
          showAppToast(toUserMessage(error), 'error');
        },
        onSuccess: () => {
          exitFlow();
          setTab('response');
          showAppToast(existingResponse ? 'Response updated' : 'Response sent');
        },
      },
    );
  };

  const confirmCancelProject = () => {
    Alert.alert(
      'Cancel project?',
      'This deletes the project and removes it from your profile and the home feed.',
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Cancel project',
          style: 'destructive',
          onPress: () =>
            cancelProject.mutate(projectId, {
              onSuccess: () => {
                showAppToast('Project deleted');
                router.back();
              },
            }),
        },
      ],
    );
  };

  const confirmWithdraw = () => {
    Alert.alert(
      'Cancel response?',
      'You can respond again later if the project is still open.',
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Cancel response',
          style: 'destructive',
          onPress: () =>
            withdraw.mutate(projectId, {
              onSuccess: () => showAppToast('Response cancelled'),
            }),
        },
      ],
    );
  };

  if (project.isPending || (showResponseTab && respondMetaPending)) {
    return (
      <Screen className="flex-1">
        <RequestFlowHeader title={headerTitle} onBack={() => router.back()} />
        <RequestDetailSkeleton />
      </Screen>
    );
  }

  if (project.isError) {
    return (
      <Screen className="flex-1">
        <RequestFlowHeader title="Project" onBack={() => router.back()} />
        <View className="px-5 pt-4">
          <InlineError error={project.error} onRetry={() => void project.refetch()} />
        </View>
      </Screen>
    );
  }

  if (!detail) {
    return (
      <Screen className="flex-1">
        <RequestFlowHeader title="Project" onBack={() => router.back()} />
        <EmptyState
          layout="list"
          icon="lock-closed-outline"
          title="Project unavailable"
          message="This project may be private, invite-only, or restricted."
        />
      </Screen>
    );
  }

  const badge = projectDetailBadge({
    status: detail.status,
    funding_status: detail.funding_status,
  });
  const metaTime = formatAgo(
    detail.funding_opened_at ?? detail.funding_deadline_at ?? new Date().toISOString(),
  );
  const locationLabel = detail.location_label
    ? formatCoarseLocationLabel(detail.location_label)
    : 'Not set';

  const creatorProfile = projectCreatorProfileFields(detail);
  const showAssignmentsTab = showAssignmentsTabFromData;

  const activeQuery = activity;

  const listData = useMemo(() => {
    if (tab === 'response' || tab === 'assignments') return [];
    if (activeQuery.isPending || activeQuery.isError) return [];
    return activeQuery.data ?? [];
  }, [
    activeQuery.data,
    activeQuery.isError,
    activeQuery.isPending,
    showAssignmentsTab,
    tab,
  ]);

  const listHeader = useMemo(
    () => (
      <View className="gap-5 pb-2">
        <RequestMetaRow badgeLabel={badge.label} badgeTone={badge.tone} trailing={metaTime} />

        <RequestTitleSection title={detail.title} description={detail.description} />

        <RequestPostMediaSection
          attachmentPath={detail.attachment_path}
          videoPath={detail.video_path}
        />

        {progress ? (
          <ProjectFundingCard
            budgetLabel={formatMoney(koboToMajor(detail.budget_total_kobo), MARKET.currency)}
            contributedLabel={formatMoney(koboToMajor(detail.contributed_total_kobo), MARKET.currency)}
            progressPct={progress.pctBudget}
            minTargetLabel={formatMoney(koboToMajor(detail.min_funding_target_kobo), MARKET.currency)}
            minTargetMet={progress.metMin}
            whenLabel={
              detail.funding_deadline_at
                ? formatWhenHome(detail.funding_deadline_at)
                : 'Not set'
            }
            locationLabel={locationLabel}
            fundingStatusLabel={detail.funding_status}
            onOpenContribute={
              canContribute ? () => contributeSheetRef.current?.present() : undefined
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
            onPress={() => creatorProfileSheetRef.current?.present()}
          />
        ) : null}

        {creatorUsername ? (
          <Pressable onPress={() => router.push(`/u/${creatorUsername}` as Href)} className="py-1">
            <Text className="text-base font-semibold text-brand">View your public profile</Text>
          </Pressable>
        ) : null}

        <ProjectDetailTabs
          active={tab}
          onChange={setTab}
          showAssignments={showAssignmentsTab}
          showResponse={showResponseTab}
        />

        {tab === 'response' && showResponseTab ? (
          <ProjectResponseTabPanel
            budgetMajor={budgetMajor}
            existingResponse={existingResponse}
            respondAllowed={respondAllowed}
            respondError={respond.error}
            withdrawError={withdraw.error}
            withdrawLoading={withdraw.isPending}
            onEditResponse={beginFlow}
            onCancelResponse={confirmWithdraw}
            onDiscussPress={
              workerPreHandshakeConversationId
                ? () => router.push(`/messages/${workerPreHandshakeConversationId}`)
                : undefined
            }
            discussUnreadCount={workerPreHandshakeUnread}
          />
        ) : null}

        {tab === 'assignments' && showAssignmentsTab ? (
          <ProjectResponsesPanel
            responses={projectResponses}
            allowDiscuss={Boolean(detail.viewer_is_creator)}
            requesterOffer={budgetMajor}
          />
        ) : null}
      </View>
    ),
    [
      badge.label,
      badge.tone,
      canContribute,
      creatorProfile,
      creatorUsername,
      detail.attachment_path,
      detail.creator_avatar_path,
      detail.creator_display_name,
      detail.description,
      detail.funding_deadline_at,
      detail.funding_status,
      detail.tag_slugs,
      detail.title,
      detail.viewer_is_creator,
      detail.viewer_is_contributor,
      locationLabel,
      showAssignmentsTab,
      showResponseTab,
      existingResponse,
      workerPreHandshakeChat.data,
      workerPreHandshakeChat.isPending,
      respondAllowed,
      respond.error,
      withdraw.error,
      withdraw.isPending,
      beginFlow,
      budgetMajor,
      metaTime,
      progress,
      projectId,
      projectResponses,
      tab,
    ],
  );

  const keyExtractor = useCallback(
    (item: (typeof listData)[number], index: number) => {
      return `activity-${index}`;
    },
    [tab],
  );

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

  const creatorMenuActions = canEditProject
    ? [
        { label: 'Edit project', onPress: () => router.push(`/project/edit/${projectId}`) },
        { label: 'Cancel project', destructive: true, onPress: confirmCancelProject },
      ]
    : undefined;

  const headerMenuActions = detail.viewer_is_creator
    ? [
        ...postOverflow.menuActions.filter((action) => action.label === 'Share post'),
        ...(creatorMenuActions ?? []),
      ]
    : postOverflow.menuActions;

  if (inFlow && flowRequest) {
    return (
      <Screen className="flex-1">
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
          submitError={respond.error}
          onSubmit={submitResponse}
        />
      </Screen>
    );
  }

  return (
    <Screen className="relative flex-1" edges={['top', 'bottom']}>
      <RequestFlowHeader
        title={headerTitle}
        onBack={() => router.back()}
        menuActions={headerMenuActions.length > 0 ? headerMenuActions : undefined}
      />

      <View className="min-h-0 flex-1">
        <FlatList
          ref={listRef}
          key={tab}
          data={listData}
          keyExtractor={keyExtractor}
          ListHeaderComponent={listHeader}
          contentContainerStyle={{
            gap: 12,
            paddingHorizontal: 20,
            paddingBottom:
              workerPreHandshakeConversationId ||
              (tab === 'response' && showResponseTab && !existingResponse && respondAllowed)
                ? 128
                : 48,
            flexGrow: listData.length === 0 ? 1 : undefined,
          }}
          keyboardShouldPersistTaps="handled"
          onScroll={onScroll}
          scrollEventThrottle={16}
          onContentSizeChange={onContentSizeChange}
          onLayout={onLayout}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            tab === 'response' || tab === 'assignments' ? (
              <View />
            ) : (
              <View className="min-h-[200px] justify-center">
                <ProjectDetailTabEmpty
                  tab={tab}
                  query={activeQuery}
                  showAssignmentsTab={showAssignmentsTab}
                />
              </View>
            )
          }
          renderItem={({ item }) => <ProjectDetailTabRow tab={tab} item={item} />}
        />
      </View>

      <PersonProfileBottomSheet
        sheetRef={creatorProfileSheetRef}
        userId={detail.creator_id}
        displayName={detail.creator_display_name}
        avatarPath={detail.creator_avatar_path}
        bio={detail.creator_bio}
        ratingAverage={creatorProfile.ratingAverage}
        ratingCount={creatorProfile.ratingCount}
        completionPercent={creatorProfile.completionPercent}
        identityVerified={creatorProfile.identityVerified}
      />

      <ProjectContributeSheet
        ref={contributeSheetRef}
        projectId={projectId}
        minContributionMajor={koboToMajor(detail.min_contribution_kobo)}
        maxContributionMajor={projectContributionRemainingMajor(
          detail.budget_total_kobo,
          detail.contributed_total_kobo,
        )}
        projectTitle={detail.title}
        onInsufficientWallet={setInsufficientWalletPrompt}
      />

      <InsufficientWalletSheet
        open={insufficientWalletPrompt !== null}
        onClose={() => setInsufficientWalletPrompt(null)}
        onAddMoney={() => {
          const prompt = insufficientWalletPrompt;
          if (!prompt) return;
          savePendingFollowUp({
            kind: 'wallet_project_contribute',
            projectId,
            amountMajor: prompt.requiredLockMajor,
          });
          setInsufficientWalletPrompt(null);
          openWalletTopUp({
            returnTo: `/project/${projectId}`,
            requiredLockMajor: prompt.requiredLockMajor,
            availableMajor: wallet.data?.available ?? 0,
          });
        }}
      />

      {tab === 'response' && showResponseTab && !existingResponse && respondAllowed && nearEnd ? (
        <ScrollEndRespondButton label="Respond" onPress={beginFlow} />
      ) : null}

      {workerPreHandshakeConversationId ? (
        <ProjectGroupChatFab
          accessibilityLabel="Open chat with creator"
          onPress={() =>
            router.push(`/messages/${workerPreHandshakeConversationId}` as Href)
          }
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

type TabQuery = ReturnType<typeof useProjectActivity>;

function ProjectDetailTabEmpty({
  tab,
  query,
  showAssignmentsTab,
}: {
  tab: ProjectDetailTab;
  query: TabQuery;
  showAssignmentsTab: boolean;
}) {
  if (query.isPending) {
    return <SkeletonBlock className="h-20 w-full rounded-2xl" />;
  }
  if (query.isError) {
    return <InlineError error={query.error} onRetry={() => void query.refetch()} />;
  }
  return (
    <EmptyState
      layout="list"
      icon="time-outline"
      title="No activity yet"
      message="Contributions, funding milestones, and other updates appear here."
    />
  );
}

function ProjectDetailTabRow({
  tab,
  item,
}: {
  tab: ProjectDetailTab;
  item: Record<string, unknown>;
}) {
  if (tab === 'activity' && 'summary' in item) {
    const row = item as { summary: string; event_at: string | null; event_type: string };
    return (
      <View className="flex-row gap-3 rounded-2xl border border-hairline bg-elevated px-4 py-3">
        <View className="mt-0.5 h-2 w-2 rounded-full bg-brand" />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-base font-medium text-ink">{row.summary}</Text>
          {row.event_at ? (
            <Text className="text-xs text-muted">{formatWhenHome(row.event_at)}</Text>
          ) : null}
        </View>
      </View>
    );
  }

  return null;
}