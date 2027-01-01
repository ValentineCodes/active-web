'use client';

import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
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
    <BottomSheet
      open={open}
      title="Close project"
      onClose={onClose}
      dismissible={!close.isPending}
      footer={
        <div className="flex flex-col gap-2">
          {!blocked ? (
            <Button
              label="Close project"
              variant="danger"
              size="lg"
              corner="2xl"
              loading={close.isPending}
              disabled={close.isPending || !blockers.isSuccess}
              onClick={() =>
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
            />
          ) : null}
          <Button
            label="Keep open"
            variant="secondary"
            size="lg"
            corner="2xl"
            disabled={close.isPending}
            onClick={onClose}
          />
        </div>
      }
    >
      <div className="flex flex-col gap-3 text-base leading-relaxed text-ink">
        {blockers.isPending ? <SkeletonBlock className="h-16 w-full rounded-2xl" /> : null}
        {blockers.isError ? (
          <InlineError error={blockers.error} onRetry={() => void blockers.refetch()} />
        ) : null}
        {blocked ? (
          <>
            <p>Sort these out before closing:</p>
            <ul className="flex flex-col gap-2 rounded-2xl bg-warning-soft px-4 py-3 text-sm">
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
      </div>
    </BottomSheet>
  );
}
