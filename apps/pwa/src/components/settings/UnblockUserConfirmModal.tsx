'use client';

import { VaulSheet } from '@/components/ui/VaulSheet';
import { Button } from '@/components/ui/Button';

type Props = {
  open: boolean;
  displayName: string;
  loading?: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

export function UnblockUserConfirmModal({
  open,
  displayName,
  loading = false,
  onClose,
  onConfirm,
}: Props) {
  const label = displayName.trim() || 'this user';

  return (
    <VaulSheet
      open={open}
      onClose={onClose}
      dismissible={!loading}
      elevated
      className="mx-0 max-w-none rounded-t-3xl"
      footer={
        <div className="flex flex-row gap-2">
          <Button label="Cancel" variant="ghost" className="flex-1" disabled={loading} onClick={onClose} />
          <Button
            label="Unblock"
            variant="active"
            className="flex-1"
            loading={loading}
            onClick={onConfirm}
          />
        </div>
      }
    >
      <div
        role="alertdialog"
        aria-labelledby="unblock-user-title"
        aria-describedby="unblock-user-description"
      >
        <h2 id="unblock-user-title" className="text-lg font-bold text-ink">
          Unblock {label}?
        </h2>
        <p id="unblock-user-description" className="mt-1 text-sm leading-5 text-muted">
          Their posts can show up in your feed again.
        </p>
      </div>
    </VaulSheet>
  );
}