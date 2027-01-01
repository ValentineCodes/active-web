'use client';

import { Button } from '@/components/ui/Button';
import { IonIcon } from '@/components/ui/IonIcon';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { ionIcons } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';

export function ConversationMuteConfirmSheet({
  open,
  loading,
  onClose,
  onConfirm,
}: {
  open: boolean;
  loading: boolean;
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
          <Button label="Mute" className="flex-1" loading={loading} onClick={onConfirm} />
        </div>
      }
    >
      <div
        className="flex flex-row items-start gap-3"
        role="alertdialog"
        aria-labelledby="mute-chat-title"
        aria-describedby="mute-chat-description"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface">
          <IonIcon icon={ionIcons['notifications-off-outline']} size={22} color={colors.ink} />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 id="mute-chat-title" className="text-lg font-bold text-ink">
            Mute chat?
          </h2>
          <p id="mute-chat-description" className="mt-1 text-sm leading-5 text-muted">
            You won&apos;t receive notifications from this chat.
          </p>
        </div>
      </div>
    </VaulSheet>
  );
}
