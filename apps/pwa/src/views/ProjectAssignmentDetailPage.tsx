'use client';

import { useEffect, useMemo, useState } from 'react';

import {
  PersonProfileSheet,
  type PersonProfilePreview,
} from '@/components/profile/PersonProfileSheet';
import { ProjectAssignmentCompletionSection } from '@/components/project-flow/ProjectAssignmentCompletionSection';
import { ProjectAssignmentDeadlineCard } from '@/components/project-flow/ProjectAssignmentDeadlineCard';
import { ProjectGroupChatFab } from '@/components/project-flow/ProjectGroupChatFab';
import { RequestCallout } from '@/components/request-flow/RequestCallout';
import { RequestFlowHeader } from '@/components/request-flow/RequestFlowHeader';
import { RequestPersonCard } from '@/components/request-flow/RequestPersonCard';
import { RequestTitleSection } from '@/components/request-flow/RequestTitleSection';
import { ReportIssueModal } from '@/components/support/ReportIssueModal';
import { Badge } from '@/components/ui/Badge';
import { ProjectConfirmSheet } from '@/components/project-flow/ProjectConfirmSheet';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { RequestDetailSkeleton } from '@/components/ui/content-skeletons';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { MARKET } from '@/config';
import {
  useProject,
  useProjectAssignment,
  useReportProjectAssignmentProblem,
} from '@/features/projects/project-api';
import {
  useOpenPaymentVote,
  useRequestProjectChanges,
} from '@/features/projects/project-funding-api';
import {
  personProfileFromProjectAssignment,
  projectAssignmentSectionHeading,
  projectAssignmentStatusBadge,
} from '@/features/projects/project-assignment-presentation';
import { overflowMenuIcons } from '@/features/social/overflow-menu-actions';
import { REQUEST_REPORT_ISSUES } from '@/features/support/report-issue-options';
import { conversationHref } from '@/lib/conversation-navigation';
import { projectAssignmentRateHref } from '@/lib/project-assignment-rating-navigation';
import { formatMoney } from '@/lib/format';
import { useRouter } from '@/lib/navigation';
import { useRememberedScroll } from '@/lib/navigation/use-remembered-scroll';
import { useRouteParam } from '@/lib/route-param';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';

function koboToMajor(kobo: number) {
  return kobo / 100;
}

export function ProjectAssignmentDetailPage() {
  const router = useRouter();
  const projectId = useRouteParam('id');
  const assignmentId = useRouteParam('assignmentId');
  const scrollMemoryRef = useRememberedScroll(`screen:assignment:${assignmentId}`);

  const project = useProject(projectId);
  const assignment = useProjectAssignment(assignmentId);

  const row = assignment.data;

  const reportProblem = useReportProjectAssignmentProblem(assignmentId);
  const acceptSubmission = useOpenPaymentVote(projectId);
  const requestChanges = useRequestProjectChanges(projectId);
  const [reportOpen, setReportOpen] = useState(false);
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);
  const [changesNote, setChangesNote] = useState('');
  const [workerProfilePreview, setWorkerProfilePreview] = useState<PersonProfilePreview | null>(
    null,
  );
  const projectMismatch = Boolean(row && row.project_id !== projectId);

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

  const confirmAccept = () => {
    if (!row?.pending_submission_id) return;
    acceptSubmission.mutate(row.pending_submission_id, {
      onSuccess: () => {
        setAcceptOpen(false);
        // Paid at once when nobody else has to vote; otherwise the vote is now open.
        void assignment.refetch().then(({ data }) => {
          if (data?.status === 'completed') {
            toast.success('Payment released');
            router.replace(
              projectAssignmentRateHref(projectId, assignmentId, { returnTo: assignmentHref }),
            );
            return;
          }
          toast.success('Payment vote opened');
          router.push(`/project/${projectId}?tab=decisions`);
        });
      },
      onError: (error) => toast.error(toUserMessage(error)),
    });
  };

  const confirmChanges = () => {
    if (!row?.pending_submission_id) return;
    requestChanges.mutate(
      { submissionId: row.pending_submission_id, note: changesNote.trim() },
      {
        onSuccess: () => {
          setChangesOpen(false);
          setChangesNote('');
          toast.success('Changes requested');
        },
        onError: (error) => toast.error(toUserMessage(error)),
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
        onSuccess: () => toast.success('Thanks — we received your report'),
        onError: (error) => toast.error(toUserMessage(error)),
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
          <RequestDetailSkeleton />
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

      <div ref={scrollMemoryRef}
        className={`min-h-0 flex-1 overflow-y-auto px-5 ${groupChatId ? 'pb-28' : 'pb-12'}`}
      >
        <div className="flex flex-col gap-5">
          {statusBadge ? <Badge label={statusBadge.label} tone={statusBadge.tone} /> : null}

          <RequestPersonCard
            avatarPath={row.worker_avatar_path}
            name={row.worker_display_name}
            ratingAverage={row.worker_rating_average}
            ratingCount={row.worker_rating_count}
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

          {row.has_open_dispute ? (
            <RequestCallout tone="danger" title="Open dispute">
              <p className="text-sm text-muted">Payment release is paused while a dispute is open.</p>
            </RequestCallout>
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

          {row.open_payment_decision_id ? (
            <Button
              label="View payment vote"
              variant="secondary"
              size="lg"
              corner="2xl"
              onClick={() => router.push(`/project/${projectId}?tab=decisions`)}
            />
          ) : null}

          {row.creator_may_review_submission ? (
            <div className="flex flex-col gap-2 pt-2">
              <p className="text-sm text-muted">
                Work was submitted. Check it in the team chat, then choose.
              </p>
              <Button
                label="Accept submission"
                size="lg"
                corner="2xl"
                onClick={() => setAcceptOpen(true)}
              />
              <Button
                label="Request changes"
                variant="secondary"
                size="lg"
                corner="2xl"
                onClick={() => setChangesOpen(true)}
              />
            </div>
          ) : null}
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

      <ProjectConfirmSheet
        open={acceptOpen}
        title="Accept submission"
        confirmLabel="Accept"
        buttonRow
        pending={acceptSubmission.isPending}
        onClose={() => setAcceptOpen(false)}
        onConfirm={confirmAccept}
      >
        <p className="text-muted">
          This asks everyone who funded this worker to approve paying{' '}
          <strong className="font-bold text-ink">{compensationLabel}</strong>. They have{' '}
          24 hours;{' '}
          <strong className="font-bold text-ink">no response counts as Yes</strong>. If you funded it,
          your Yes is recorded now. Once it is approved, you release the payment.
        </p>
      </ProjectConfirmSheet>

      <ProjectConfirmSheet
        open={changesOpen}
        title="Request changes"
        confirmLabel="Send back"
        buttonRow
        pending={requestChanges.isPending}
        onClose={() => setChangesOpen(false)}
        onConfirm={confirmChanges}
      >
        <textarea
          value={changesNote}
          onChange={(event) => setChangesNote(event.target.value.slice(0, 500))}
          rows={4}
          aria-label="What needs to change"
          placeholder="What needs to change?"
          className="w-full resize-none rounded-2xl bg-surface px-4 py-3 text-base text-ink outline-none"
        />
      </ProjectConfirmSheet>
    </Screen>
  );
}