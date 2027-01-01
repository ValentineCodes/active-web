'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { ProjectAssignmentSubmitSheet } from '@/components/project-flow/ProjectAssignmentSubmitSheet';
import { Button } from '@/components/ui/Button';
import type { ProjectAssignmentDetail } from '@/features/projects/project-api';
import { useStartProjectAssignment } from '@/features/projects/project-api';
import { queryKeys } from '@/lib/query/keys';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';
import { useRouter } from '@/lib/navigation';
import { conversationHref } from '@/lib/conversation-navigation';
import { RequestCallout } from '@/components/request-flow/RequestCallout';
import { workerAssignmentAwaitingSubmissionReview } from '@/features/projects/project-assignment-presentation';

export function ProjectWorkerAssignmentActions({
  row,
  projectId,
  assignmentTitle,
}: {
  row: ProjectAssignmentDetail;
  projectId?: string;
  assignmentTitle?: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const start = useStartProjectAssignment();
  const [submitOpen, setSubmitOpen] = useState(false);

  if (!row.viewer_is_worker) return null;

  const canCommence =
    row.status === 'accepted' && row.reservation_secured && !row.has_open_dispute;
  const awaitingReview = workerAssignmentAwaitingSubmissionReview(row);
  const canSubmit = row.worker_may_submit;

  const onSubmitted = async (result: { conversationId: string | null }) => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.projectAssignment(row.assignment_id) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.myProjectAssignments });
    if (projectId) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
    }
    if (result.conversationId) {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.requestMessages(result.conversationId),
      });
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {canCommence ? (
        <Button
          label={start.isPending ? 'Starting…' : 'Start work'}
          variant="active"
          size="lg"
          corner="2xl"
          loading={start.isPending}
          onClick={() =>
            start.mutate(row.assignment_id, {
              onSuccess: () => toast.success('Work commenced'),
              onError: (error) => toast.error(toUserMessage(error)),
            })
          }
        />
      ) : null}

      {awaitingReview ? (
        <RequestCallout tone="warning" title="Awaiting review">
          <p className="text-sm text-ink">
            {row.open_payment_decision_id
              ? 'Your work was accepted. The people who funded your fee are voting on payment.'
              : 'Your deliverables are in the project team chat. The creator will review them.'}
          </p>
        </RequestCallout>
      ) : null}

      {canSubmit ? (
        <Button
          label="Submit"
          variant="active"
          size="lg"
          corner="2xl"
          onClick={() => setSubmitOpen(true)}
        />
      ) : null}

      <ProjectAssignmentSubmitSheet
        open={submitOpen}
        assignmentId={row.assignment_id}
        assignmentTitle={assignmentTitle ?? row.title}
        onClose={() => setSubmitOpen(false)}
        onSubmitted={(result) => {
          void onSubmitted(result).then(() => {
          if (result.conversationId) {
            const returnTo = `/project/${projectId ?? row.project_id}`;
            router.push(conversationHref(result.conversationId, returnTo));
          }
          });
        }}
      />
    </div>
  );
}