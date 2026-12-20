'use client';

import { Button } from '@/components/ui/Button';
import { VaulSheet } from '@/components/ui/VaulSheet';

export function ProjectVoteRejectWorkerSheet({
  open,
  onClose,
  workerDisplayName,
  pending,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  workerDisplayName: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  const handleDismiss = () => {
    if (pending) return;
    onClose();
  };

  return (
    <VaulSheet
      open={open}
      onClose={handleDismiss}
      dismissible={!pending}
      contentClassName="pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-3">
          <h2 className="text-2xl font-bold tracking-tight text-ink">Reject {workerDisplayName}</h2>
          <p className="text-base leading-relaxed text-ink">
            Contributor votes are against approving this worker. Reject them and close this vote?
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Button
            label={pending ? 'Rejecting…' : 'Reject worker'}
            variant="danger"
            size="lg"
            corner="2xl"
            loading={pending}
            disabled={pending}
            onClick={() => onConfirm()}
          />
          <Button label="Cancel" variant="ghost" disabled={pending} onClick={handleDismiss} />
        </div>
      </div>
    </VaulSheet>
  );
}