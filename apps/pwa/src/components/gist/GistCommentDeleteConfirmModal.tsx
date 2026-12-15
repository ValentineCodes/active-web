'use client';

import { VaulSheet } from '@/components/ui/VaulSheet';
import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';

type Props = {
  open: boolean;
  loading?: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

export function GistCommentDeleteConfirmModal({
  open,
  loading = false,
  onClose,
  onConfirm,
}: Props) {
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
          <Button
            label="Delete"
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
        aria-labelledby="delete-comment-title"
        aria-describedby="delete-comment-description"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-danger-soft">
          <IonIcon icon={ionIcons['trash-outline']} size={22} color={colors.danger} />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 id="delete-comment-title" className="text-lg font-bold text-ink">
            Delete comment?
          </h2>
          <p id="delete-comment-description" className="mt-1 text-sm leading-5 text-muted">
            This will remove the comment and any replies to it. This can&apos;t be undone.
          </p>
        </div>
      </div>
    </VaulSheet>
  );
}