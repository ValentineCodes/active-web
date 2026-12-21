'use client';

import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { ionIcons } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';

export function ProfileItemRemoveSheet({
  open,
  title,
  description,
  loading = false,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  loading?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const colors = useColors();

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
          <Button label="Remove" variant="danger" className="flex-1" loading={loading} onClick={onConfirm} />
        </div>
      }
    >
      <div
        className="flex flex-row items-start gap-3"
        role="alertdialog"
        aria-labelledby="profile-item-remove-title"
        aria-describedby="profile-item-remove-description"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-danger-soft">
          <IonIcon icon={ionIcons['trash-outline']} size={22} color={colors.danger} />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 id="profile-item-remove-title" className="text-lg font-bold text-ink">
            {title}
          </h2>
          <p id="profile-item-remove-description" className="mt-1 text-sm leading-5 text-muted">
            {description}
          </p>
        </div>
      </div>
    </VaulSheet>
  );
}
