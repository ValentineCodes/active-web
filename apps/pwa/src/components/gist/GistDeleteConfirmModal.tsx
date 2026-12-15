'use client';

import { VaulSheet } from '@/components/ui/VaulSheet';
import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';

type Props = {
  open: boolean;
  loading?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: () => void;
};

/** Mirrors SignOutConfirmModal layout and footer actions. */
export function GistDeleteConfirmModal({
  open,
  loading = false,
  errorMessage = null,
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
        aria-labelledby="delete-gist-title"
        aria-describedby="delete-gist-description"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-danger-soft">
          <IonIcon icon={ionIcons['trash-outline']} size={22} color={colors.danger} />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 id="delete-gist-title" className="text-lg font-bold text-ink">
            Delete gist?
          </h2>
          <p id="delete-gist-description" className="mt-1 text-sm leading-5 text-muted">
            This will permanently remove your gist, its reactions, and all comments. This can&apos;t be
            undone.
          </p>
          {errorMessage ? (
            <p className="mt-2 text-sm text-danger" role="alert">
              {errorMessage}
            </p>
          ) : null}
        </div>
      </div>
    </VaulSheet>
  );
}