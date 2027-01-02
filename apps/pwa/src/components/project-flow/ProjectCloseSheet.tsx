'use client';

import { ConfirmSheet } from '@/components/ui/ConfirmSheet';
import { InlineError } from '@/components/ui/StateView';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { useCloseProject, useProjectClosureBlockers } from '@/features/projects/project-funding-api';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';

export function ProjectCloseSheet({
  open,
  projectId,
  onClose,
}: {
  open: boolean;
  projectId: string;
  onClose: () => void;
}) {
  const blockers = useProjectClosureBlockers(projectId, open);
  const close = useCloseProject(projectId);
  const blocked = (blockers.data?.length ?? 0) > 0;

  return (
    <ConfirmSheet
      open={open}
      icon="lock-closed-outline"
      title="Close project?"
      cancelLabel="Keep open"
      confirmLabel="Close project"
      loading={close.isPending}
      confirmDisabled={!blockers.isSuccess}
      hideConfirm={blocked}
      onClose={onClose}
      onConfirm={() =>
        close.mutate(undefined, {
          onSuccess: () => {
            toast.success('Project closed');
            onClose();
          },
          onError: (error) => {
            toast.error(toUserMessage(error));
            void blockers.refetch();
          },
        })
      }
    >
      {blockers.isPending ? <SkeletonBlock className="h-16 w-full rounded-2xl" /> : null}
      {blockers.isError ? (
        <InlineError error={blockers.error} onRetry={() => void blockers.refetch()} />
      ) : null}
      {blocked ? (
        <>
          <p>Sort these out before closing:</p>
          <ul className="flex flex-col gap-2 rounded-2xl bg-warning-soft px-4 py-3 text-ink">
            {blockers.data!.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        </>
      ) : blockers.isSuccess ? (
        <p>
          Pending offers end and no new offers or contributions are accepted. Chat becomes
          read-only. All history stays, and your open-project slot is freed. This cannot be undone.
        </p>
      ) : null}
    </ConfirmSheet>
  );
}
