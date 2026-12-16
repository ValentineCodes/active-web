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
export function GistChatCloseConfirmModal({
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
            label="Close chat"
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
        aria-labelledby="gist-chat-close-title"
        aria-describedby="gist-chat-close-description"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-danger-soft">
          <IonIcon icon={ionIcons['lock-closed-outline']} size={22} color={colors.danger} />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 id="gist-chat-close-title" className="text-lg font-bold text-ink">
            Close chat?
          </h2>
          <p id="gist-chat-close-description" className="mt-1 text-sm leading-5 text-muted">
            Members can still read messages, but no one will be able to send new ones until you reopen the chat.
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