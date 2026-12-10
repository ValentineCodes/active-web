'use client';

import { VaulSheet } from '@/components/ui/VaulSheet';
import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';

type Props = {
  open: boolean;
  displayName: string;
  loading?: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

export function BlockUserConfirmModal({
  open,
  displayName,
  loading = false,
  onClose,
  onConfirm,
}: Props) {
  const colors = useColors();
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
            label="Block"
            variant="danger"
            className="flex-1"
            loading={loading}
            onClick={onConfirm}
          />
        </div>
      }
    >
      <div
        className="flex flex-row items-start gap-3"
        role="alertdialog"
        aria-labelledby="block-user-title"
        aria-describedby="block-user-description"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-danger-soft">
          <IonIcon icon={ionIcons['ban-outline']} size={22} color={colors.danger} />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 id="block-user-title" className="text-lg font-bold text-ink">
            Block {label}?
          </h2>
          <p id="block-user-description" className="mt-1 text-sm leading-5 text-muted">
            You won&apos;t see their posts in your feed. You can unblock them anytime in Settings.
          </p>
        </div>
      </div>
    </VaulSheet>
  );
}