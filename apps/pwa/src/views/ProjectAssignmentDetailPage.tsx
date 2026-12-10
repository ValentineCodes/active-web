'use client';

import { useEffect, useMemo, useState } from 'react';

import {
  PersonProfileSheet,
  type PersonProfilePreview,
} from '@/components/profile/PersonProfileSheet';
import { ProjectAssignmentCompletionSection } from '@/components/project-flow/ProjectAssignmentCompletionSection';
import { ProjectAssignmentDeadlineCard } from '@/components/project-flow/ProjectAssignmentDeadlineCard';
import { ProjectGroupChatFab } from '@/components/project-flow/ProjectGroupChatFab';
import { MilestonePlanCard } from '@/components/request-flow/MilestonePlanCard';
import { RequestCallout } from '@/components/request-flow/RequestCallout';
import { RequestFlowHeader } from '@/components/request-flow/RequestFlowHeader';
import { RequestPersonCard } from '@/components/request-flow/RequestPersonCard';
import { RequestTitleSection } from '@/components/request-flow/RequestTitleSection';
import { ReportIssueModal } from '@/components/support/ReportIssueModal';
import { Badge } from '@/components/ui/Badge';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { EmptyState, InlineError, LoadingState } from '@/components/ui/StateView';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { MARKET } from '@/config';
import {
  useApproveProjectAssignmentPayout,
  useProject,
  useProjectAssignment,
  useProjectAssignmentMilestones,
  useReportProjectAssignmentProblem,
} from '@/features/projects/project-api';
import {
  assignmentReleasePaymentOwnerButtons,
  personProfileFromProjectAssignment,
  projectAssignmentSectionHeading,
  projectAssignmentStatusBadge,
  resolveAssignmentOpenReleasePaymentVote,
  viewerIsProjectOwner,
} from '@/features/projects/project-assignment-presentation';
import {
  useFinalizePassingProjectVoteProposal,
  useOpenProjectVotes,
  useProjectVoteProposal,
  useRejectSubmissionForFailingOpenReleaseVote,
} from '@/features/projects/project-vote-api';
import { projectReleasePaymentOwnerActions } from '@/features/projects/project-vote-presentation';
import { overflowMenuIcons } from '@/features/social/overflow-menu-actions';
import { REQUEST_REPORT_ISSUES } from '@/features/support/report-issue-options';
import { conversationHref } from '@/lib/conversation-navigation';
import { projectAssignmentRateHref } from '@/lib/project-assignment-rating-navigation';
import { formatMoney, formatWhenHome } from '@/lib/format';
import { useRouter } from '@/lib/navigation';
import { useRouteParam } from '@/lib/route-param';
import { toUserMessage } from '@/lib/supabase/errors';
import { showAppToast } from '@/lib/toast';

function koboToMajor(kobo: number) {
  return kobo / 100;
}

export function ProjectAssignmentDetailPage() {
  const router = useRouter();
  const projectId = useRouteParam('id');
  const assignmentId = useRouteParam('assignmentId');

  const project = useProject(projectId);
  const assignment = useProjectAssignment(assignmentId);
  const milestones = useProjectAssignmentMilestones(assignmentId);

  const row = assignment.data;

  const approvePayout = useApproveProjectAssignmentPayout(projectId);
  const reportProblem = useReportProjectAssignmentProblem(assignmentId);
  const voteProjectId = row?.project_id ?? projectId;
  const viewerIsProjectOwnerFlag = viewerIsProjectOwner({
    projectViewerIsCreator: project.data?.viewer_is_creator,
    assignmentViewerIsCreator: row?.viewer_is_creator,
  });
  const openVotes = useOpenProjectVotes(
    viewerIsProjectOwnerFlag && voteProjectId ? voteProjectId : undefined,
  );
  const releaseProposalIdToFetch = useMemo(() => {
    if (!viewerIsProjectOwnerFlag || !row) return undefined;
    if (row.open_release_vote_proposal_id) return row.open_release_vote_proposal_id;
    return resolveAssignmentOpenReleasePaymentVote(row, openVotes.data)?.proposal_id;
  }, [openVotes.data, row, viewerIsProjectOwnerFlag]);

  const openReleaseProposal = useProjectVoteProposal(releaseProposalIdToFetch);
  const finalizePassingReleaseVote = useFinalizePassingProjectVoteProposal(projectId);
  const rejectSubmissionVote = useRejectSubmissionForFailingOpenReleaseVote(projectId);

  const [reportOpen, setReportOpen] = useState(false);
  const [rejectSubmissionConfirmOpen, setRejectSubmissionConfirmOpen] = useState(false);
  const [workerProfilePreview, setWorkerProfilePreview] = useState<PersonProfilePreview | null>(
    null,
  );
  const projectMismatch = Boolean(row && row.project_id !== projectId);

  const { vote: openReleasePaymentVote, actions: releasePaymentOwnerActions } = useMemo(() => {
    if (!row || !viewerIsProjectOwnerFlag) {
      return {
        vote: null,
        actions: projectReleasePaymentOwnerActions(null),
      };
    }
    return assignmentReleasePaymentOwnerButtons(row, openVotes.data, openReleaseProposal.data);
  }, [openReleaseProposal.data, openVotes.data, row, viewerIsProjectOwnerFlag]);

  const showReleasePaymentFromVote = releasePaymentOwnerActions.showReleasePayment;
  const showDeclinePaymentFromVote = releasePaymentOwnerActions.showDeclinePayment;

  const milestoneItems = useMemo(() => {
    if (!milestones.data?.length) return null;
    return milestones.data.map((m) => ({
      position: m.milestone_position,
      title: m.title,
      description: '',
      amount: koboToMajor(m.amount_kobo),
    }));
  }, [milestones.data]);

  const assignmentHref = `/project/${projectId}/assignment/${assignmentId}`;
  const projectHref = `/project/${projectId}`;
  const returnTo = assignmentHref;
  const groupChatId = project.data?.group_chat_conversation_id ?? null;

  const statusBadge = row ? projectAssignmentStatusBadge(row.status) : null;
  const projectTitle = project.data?.title ?? null;
  const assignmentSectionHeading = row
    ? projectAssignmentSectionHeading(row.title, projectTitle)
    : '';

  useEffect(() => {
    if (row?.viewer_is_worker && projectId) {
      router.replace(`/project/${projectId}`);
    }
  }, [projectId, row?.viewer_is_worker, router]);

  const finalizeReleaseVoteAndPay = () => {
    if (!row || !openReleasePaymentVote) return;
    const shouldPromptRate = row.viewer_may_rate && !row.viewer_has_rated;
    finalizePassingReleaseVote.mutate(
      { proposalId: openReleasePaymentVote.proposal_id, assignmentId: row.assignment_id },
      {
        onSuccess: () => {
          showAppToast('Payment released', 'success');
          void assignment.refetch();
          void openVotes.refetch();
          void project.refetch();
          if (shouldPromptRate && projectId && assignmentId) {
            router.replace(
              projectAssignmentRateHref(projectId, assignmentId, { returnTo: assignmentHref }),
            );
          }
        },
        onError: (error) => showAppToast(toUserMessage(error), 'danger'),
      },
    );
  };

  const confirmRejectSubmissionFromVote = () => {
    if (!row || !openReleasePaymentVote) return;
    rejectSubmissionVote.mutate(
      {
        proposalId: openReleasePaymentVote.proposal_id,
        assignmentId: row.assignment_id,
        note: null,
      },
      {
        onSuccess: () => {
          setRejectSubmissionConfirmOpen(false);
          showAppToast('Submission sent back to worker', 'success');
          void assignment.refetch();
          void openVotes.refetch();
        },
        onError: (error) => showAppToast(toUserMessage(error), 'danger'),
      },
    );
  };

  const releasePayment = () => {
    if (!row?.creator_may_release_payment) return;
    const shouldPromptRate = row.viewer_may_rate && !row.viewer_has_rated;
    const requiresGovernance = row.project_requires_contributor_governance ?? false;
    approvePayout.mutate(
      {
        assignmentId: row.assignment_id,
        milestoneId: row.release_payment_milestone_id,
        requiresContributorGovernance: requiresGovernance,
      },
      {
        onSuccess: (result) => {
          if (result.kind === 'vote') {
            showAppToast('Contributor vote started', 'success');
            router.push(`/project/${projectId}?tab=decisions`);
            return;
          }
          showAppToast('Payment released', 'success');
          void project.refetch();
          if (shouldPromptRate && projectId && assignmentId) {
            router.replace(
              projectAssignmentRateHref(projectId, assignmentId, { returnTo: assignmentHref }),
            );
          }
        },
        onError: (error) => showAppToast(toUserMessage(error), 'danger'),
      },
    );
  };

  const submitReport = (payload: { issueId: string; comment: string }) => {
    reportProblem.mutate(
      {
        description:
          payload.comment.trim().length > 0
            ? payload.comment.trim()
            : 'Reported from assignment detail',
      },
      {
        onSuccess: () => showAppToast('Thanks — we received your report'),
        onError: (error) => showAppToast(toUserMessage(error), 'danger'),
      },
    );
  };

  if (assignment.isPending || project.isPending) {
    return (
      <Screen className="flex min-h-0 flex-1 flex-col">
        <RequestFlowHeader title="Assignment" onBack={() => router.replace(projectHref)} />
        <div className="flex flex-col gap-3 px-5">
          <SkeletonBlock className="h-24 w-full rounded-2xl" />
          <SkeletonBlock className="h-40 w-full rounded-2xl" />
        </div>
      </Screen>
    );
  }

  if (assignment.isError) {
    return (
      <Screen className="flex min-h-0 flex-1 flex-col">
        <RequestFlowHeader title="Assignment" onBack={() => router.replace(projectHref)} />
        <div className="px-5">
          <InlineError error={assignment.error} onRetry={() => void assignment.refetch()} />
        </div>
      </Screen>
    );
  }

  if (row?.viewer_is_worker) {
    return (
      <Screen className="flex min-h-0 flex-1 flex-col">
        <RequestFlowHeader title="Assignment" onBack={() => router.replace(projectHref)} />
        <div className="px-5">
          <LoadingState label="Opening project…" />
        </div>
      </Screen>
    );
  }

  if (!row || projectMismatch) {
    return (
      <Screen className="flex min-h-0 flex-1 flex-col">
        <RequestFlowHeader title="Assignment" onBack={() => router.replace(projectHref)} />
        <EmptyState
          icon="lock-closed-outline"
          title="Assignment unavailable"
          message={
            projectMismatch
              ? 'This assignment does not belong to that project.'
              : 'You may not have access, or the assignment was removed.'
          }
        />
      </Screen>
    );
  }

  const compensationLabel = formatMoney(koboToMajor(row.compensation_total_kobo), MARKET.currency);
  const headerMenuActions = row.viewer_may_report
    ? [
        {
          label: 'Report an issue',
          icon: overflowMenuIcons.reportIssue,
          onPress: () => setReportOpen(true),
          destructive: true as const,
        },
      ]
    : undefined;

  return (
    <Screen className="relative flex min-h-0 flex-1 flex-col">
      <RequestFlowHeader
        title="Assignment"
        onBack={() => router.replace(projectHref)}
        menuActions={headerMenuActions}
      />

      <div
        className={`min-h-0 flex-1 overflow-y-auto px-5 ${groupChatId ? 'pb-28' : 'pb-12'}`}
      >
        <div className="flex flex-col gap-5">
          {statusBadge ? <Badge label={statusBadge.label} tone={statusBadge.tone} /> : null}

          <RequestPersonCard
            avatarPath={row.worker_avatar_path}
            name={row.worker_display_name}
            ratingAverage={row.worker_rating_average}
            ratingCount={row.worker_rating_count}
            completionPercent={null}
            onPress={() => setWorkerProfilePreview(personProfileFromProjectAssignment(row))}
          />

          {assignmentSectionHeading ? (
            <RequestTitleSection title={assignmentSectionHeading} description={row.description} />
          ) : row.description?.trim() ? (
            <p className="text-base leading-6 text-muted">{row.description.trim()}</p>
          ) : null}

          <p className="text-xl font-bold text-ink">{compensationLabel}</p>

          {row.deliverables ? (
            <div className="flex flex-col gap-2 rounded-2xl bg-surface p-4">
              <p className="text-xs font-bold uppercase tracking-widest text-subtle">Deliverables</p>
              <p className="whitespace-pre-wrap text-base text-ink">{row.deliverables}</p>
            </div>
          ) : null}

          <ProjectAssignmentDeadlineCard
            dueAt={row.due_at}
            status={row.status}
            commencedAt={row.commenced_at}
            proposedDeliveryDurationValue={row.proposed_delivery_duration_value}
            proposedDeliveryDurationUnit={row.proposed_delivery_duration_unit}
          />

          {!row.reservation_secured ? (
            <RequestCallout tone="warning" title="Compensation not secured">
              <p className="text-sm text-muted">
                Secure compensation from the project pool before work can start.
              </p>
            </RequestCallout>
          ) : null}

          {row.has_open_dispute ? (
            <RequestCallout tone="danger" title="Open dispute">
              <p className="text-sm text-muted">Payment release is paused while a dispute is open.</p>
            </RequestCallout>
          ) : null}

          {milestoneItems && milestoneItems.length >= 2 ? (
            <MilestonePlanCard
              paymentStructure="milestone"
              totalMajor={koboToMajor(row.compensation_total_kobo)}
              milestones={milestoneItems}
              currency={MARKET.currency}
              heading="Milestone plan"
              variant="default"
            />
          ) : null}

          {milestones.data && milestones.data.length > 0 ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold text-ink">Milestone progress</p>
              <ul className="flex flex-col gap-2">
                {milestones.data.map((milestone) => (
                  <li
                    key={milestone.milestone_id}
                    className="rounded-xl border border-hairline bg-surface px-3 py-2"
                  >
                    <p className="font-medium text-ink">
                      {milestone.milestone_position}. {milestone.title}
                    </p>
                    <p className="text-sm capitalize text-muted">
                      {milestone.status.replaceAll('_', ' ')} ·{' '}
                      {formatMoney(koboToMajor(milestone.amount_kobo), MARKET.currency)}
                      {row.status !== 'completed' && milestone.due_at
                        ? ` · due ${formatWhenHome(milestone.due_at)}`
                        : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {row.status === 'completed' ? (
            <ProjectAssignmentCompletionSection
              completedAt={row.completed_at}
              receivedRatingStars={row.received_rating_stars}
              receivedRatingComment={row.received_rating_comment}
              viewerMayRate={Boolean(row.viewer_may_rate)}
              viewerIsCreator={Boolean(row.viewer_is_creator)}
              onRate={() => router.push(projectAssignmentRateHref(projectId, assignmentId))}
            />
          ) : null}

          {row.open_release_vote_proposal_id &&
          (row.viewer_may_vote_release || row.viewer_is_creator) ? (
            <Button
              label="View pending decisions"
              variant="secondary"
              size="lg"
              corner="2xl"
              onClick={() => router.push(`/project/${projectId}?tab=decisions`)}
            />
          ) : null}

          <div className="flex flex-col gap-2 pt-2">
            {showReleasePaymentFromVote ? (
              <Button
                label={finalizePassingReleaseVote.isPending ? 'Releasing…' : 'Release payment'}
                size="lg"
                corner="2xl"
                loading={finalizePassingReleaseVote.isPending}
                onClick={finalizeReleaseVoteAndPay}
              />
            ) : null}

            {showDeclinePaymentFromVote ? (
              <Button
                label="Decline payment"
                variant="secondary"
                size="lg"
                corner="2xl"
                onClick={() => setRejectSubmissionConfirmOpen(true)}
              />
            ) : null}

            {row.viewer_is_creator && row.creator_may_release_payment ? (
              <Button
                label={
                  approvePayout.isPending
                    ? 'Submitting…'
                    : row.project_requires_contributor_governance
                      ? 'Accept submission'
                      : 'Release payment'
                }
                size="lg"
                corner="2xl"
                loading={approvePayout.isPending}
                onClick={releasePayment}
              />
            ) : null}

          </div>
        </div>
      </div>

      {groupChatId ? (
        <ProjectGroupChatFab
          unreadCount={project.data?.group_chat_unread_count ?? 0}
          onPress={() => router.push(conversationHref(groupChatId, returnTo))}
        />
      ) : null}

      <ReportIssueModal
        open={reportOpen}
        issues={REQUEST_REPORT_ISSUES}
        onClose={() => setReportOpen(false)}
        onSubmit={submitReport}
      />

      <PersonProfileSheet
        open={workerProfilePreview !== null}
        profile={workerProfilePreview}
        onClose={() => setWorkerProfilePreview(null)}
      />

      <BottomSheet
        open={rejectSubmissionConfirmOpen}
        title="Decline payment"
        onClose={() => setRejectSubmissionConfirmOpen(false)}
        dismissible={!rejectSubmissionVote.isPending}
        footer={
          <div className="flex flex-col gap-2">
            <Button
              label={rejectSubmissionVote.isPending ? 'Declining…' : 'Decline payment'}
              variant="danger"
              size="lg"
              corner="2xl"
              loading={rejectSubmissionVote.isPending}
              onClick={() => confirmRejectSubmissionFromVote()}
            />
            <Button
              label="Cancel"
              variant="secondary"
              size="lg"
              corner="2xl"
              disabled={rejectSubmissionVote.isPending}
              onClick={() => setRejectSubmissionConfirmOpen(false)}
            />
          </div>
        }
      >
        <p className="text-base leading-relaxed text-ink">
          Contributor votes are against releasing payment for this submission. Send it back so the
          worker can update their work and submit again?
        </p>
      </BottomSheet>
    </Screen>
  );
}