'use client';

import { Button } from '@/components/ui/Button';
import { VaulSheet } from '@/components/ui/VaulSheet';

export function GroupChatBlockMemberSheet({
  open,
  memberLabel,
  onClose,
  onConfirm,
  loading,
}: {
  open: boolean;
  memberLabel: string;
  onClose: () => void;
  onConfirm: () => void;
  loading?: boolean;
}) {
  return (
    <VaulSheet open={open} onClose={onClose} contentClassName="px-5 py-4">
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-bold text-ink">Block {memberLabel}?</h2>
        <p className="text-sm text-muted">
          They will be removed from this chat and their messages will be hidden for everyone in this
          thread.
        </p>
        <div className="flex flex-row gap-2 pt-1">
          <Button label="Cancel" variant="ghost" className="flex-1" onClick={onClose} />
          <Button
            label="Block"
            variant="danger"
            className="flex-1"
            loading={loading}
            onClick={onConfirm}
          />
        </div>
      </div>
    </VaulSheet>
  );
}