'use client';

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { isConversationUploadCancelledError } from '@/features/requests/conversation-attachment-upload-state';
import { ConversationComposerAttachmentPreview } from '@/components/conversation/ConversationComposerAttachmentPreview';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { useColors } from '@/theme/ThemeProvider';
import { CONVERSATION_ATTACHMENTS } from '@/config/index';
import { prepareConversationAttachment } from '@/features/requests/conversation-attachment-upload';
import type { PreparedConversationAttachment } from '@/features/requests/conversation-attachment-upload';
import type { ConversationAttachmentUploadState } from '@/features/requests/conversation-attachment-upload-state';
import { mapConversationAttachmentError } from '@/features/requests/conversation-attachment-policy';
import {
  CHAT_PROFILE_PHOTO_REQUIRED_USER_MESSAGE,
  isChatSendBlockedByProfilePhoto,
} from '@/features/requests/chat-send-eligibility';
import {
  browseConversationAttachments,
  resolveConversationAttachmentKindFromPick,
  type ConversationAttachmentKind,
  type ConversationPickedAttachment,
} from '@/features/requests/conversation-media';
import { cn } from '@/lib/cn';
import type { RequestMessage } from '@/features/requests/conversation-message-model';
import { toast } from 'sonner';

const MAX_LENGTH = 2000;

export function composerPendingFromOutgoingMessage(message: RequestMessage): ComposerPendingAttachment[] {
  return message.attachments.map((attachment) => {
    const localUri = attachment.localPreviewUri;
    if (!localUri) {
      throw new Error('Could not retry this attachment.');
    }

    const kindHint = attachment.attachmentType;
    const source = kindHint === 'file' ? 'file' : kindHint === 'video' ? 'video' : 'photo';

    return {
      id: attachment.id,
      attachment: {
        uri: localUri,
        mimeType: attachment.mimeType,
        name: attachment.fileName ?? 'attachment',
        fileSize: attachment.fileSize ?? 0,
      },
      kindHint,
      source,
      prepared: {
        fileName: attachment.fileName ?? 'attachment',
        mimeType: attachment.mimeType,
        fileSize: attachment.fileSize ?? 0,
        attachmentType: attachment.attachmentType,
        localUri,
      },
    };
  });
}

export type ComposerPendingAttachment = {
  id: string;
  attachment: ConversationPickedAttachment;
  kindHint: ConversationAttachmentKind;
  source: 'photo' | 'photos' | 'video' | 'file';
  prepared?: PreparedConversationAttachment;
};

function createPendingAttachmentId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export type ComposerReplyTarget = {
  messageId: string;
  authorLabel: string;
  excerpt: string;
};

export type ConversationComposerHandle = {
  restoreDraft: (body: string, pending: ComposerPendingAttachment[]) => void;
};

export const ConversationComposer = forwardRef<
  ConversationComposerHandle,
  {
    onSend: (body: string, pendingAttachments: ComposerPendingAttachment[]) => void | Promise<void>;
    onShareCurrentLocation?: () => void | Promise<void>;
    sending: boolean;
    sharingLocation?: boolean;
    disabled?: boolean;
    disabledHint?: string;
    uploadStateById?: Record<string, ConversationAttachmentUploadState>;
    uploadActive?: boolean;
    onCancelUpload?: () => void;
    onClearUploadState?: (attachmentId: string) => void;
    replyTarget?: ComposerReplyTarget | null;
    onClearReply?: () => void;
    profilePhotoRequired?: boolean;
    onProfilePhotoRequired?: () => void;
  }
>(function ConversationComposer(
  {
  onSend,
  onShareCurrentLocation,
  sending,
  sharingLocation = false,
  disabled = false,
  disabledHint,
  uploadStateById,
  uploadActive = false,
  onCancelUpload,
  onClearUploadState,
  replyTarget,
  onClearReply,
    profilePhotoRequired = true,
    onProfilePhotoRequired,
  },
  ref,
) {
  const colors = useColors();
  const [text, setText] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ComposerPendingAttachment[]>([]);
  const [locationConfirmOpen, setLocationConfirmOpen] = useState(false);
  const submitLockRef = useRef(false);
  const wasSharingLocation = useRef(false);

  useImperativeHandle(
    ref,
    () => ({
      restoreDraft: (body, pending) => {
        setText(body);
        setPendingAttachments(pending);
      },
    }),
    [],
  );

  useEffect(() => {
    if (sharingLocation) {
      wasSharingLocation.current = true;
      return;
    }
    if (!wasSharingLocation.current) return;
    wasSharingLocation.current = false;
    setLocationConfirmOpen(false);
  }, [sharingLocation]);

  const notifyMessagingDisabled = useCallback(() => {
    toast.info(disabledHint ?? 'Messaging is read-only for this conversation.');
  }, [disabledHint]);

  const trimmed = text.trim();
  const hasAttachments = pendingAttachments.length > 0;
  const attachmentsPrepared = pendingAttachments.every((item) => Boolean(item.prepared));
  const canSend =
    (trimmed.length > 0 || hasAttachments) &&
    attachmentsPrepared &&
    !sending &&
    !disabled &&
    !uploadActive;
  const canAttach = !disabled && !uploadActive && pendingAttachments.length < CONVERSATION_ATTACHMENTS.maxPerMessage;
  const canShareLocation =
    !disabled && !sending && !sharingLocation && !uploadActive && Boolean(onShareCurrentLocation);

  const removePending = useCallback(
    (id: string) => {
      setPendingAttachments((current) => current.filter((item) => item.id !== id));
      onClearUploadState?.(id);
    },
    [onClearUploadState],
  );

  const submit = useCallback(async () => {
    if (submitLockRef.current) return;

    if (disabled) {
      if (trimmed.length > 0 || pendingAttachments.length > 0) {
        notifyMessagingDisabled();
      }
      return;
    }

    if (!canSend) return;

    submitLockRef.current = true;
    const snapshot = { text: trimmed, pending: pendingAttachments };
    setText('');
    setPendingAttachments([]);

    try {
      await onSend(snapshot.text, snapshot.pending);
    } catch (error) {
      if (isConversationUploadCancelledError(error)) {
        return;
      }
      setText(snapshot.text);
      if (profilePhotoRequired && isChatSendBlockedByProfilePhoto(error)) {
        setPendingAttachments(snapshot.pending);
        toast.error(CHAT_PROFILE_PHOTO_REQUIRED_USER_MESSAGE, {
          action: onProfilePhotoRequired
            ? {
                label: 'Add photo',
                onClick: () => onProfilePhotoRequired(),
              }
            : undefined,
        });
        return;
      }
      if (snapshot.pending.length > 0) {
        setPendingAttachments(snapshot.pending);
      }
      toast.error(
        error instanceof Error ? error.message : 'Could not send your message. Try again.',
      );
    } finally {
      submitLockRef.current = false;
    }
  }, [
    canSend,
    disabled,
    notifyMessagingDisabled,
    onProfilePhotoRequired,
    onSend,
    pendingAttachments,
    profilePhotoRequired,
    trimmed,
  ]);

  const pickBrowseAttachment = useCallback(async () => {
      if (disabled) {
        notifyMessagingDisabled();
        return;
      }
      if (uploadActive) return;

      if (pendingAttachments.length >= CONVERSATION_ATTACHMENTS.maxPerMessage) {
        toast.warning(`You can attach up to ${CONVERSATION_ATTACHMENTS.maxPerMessage} files.`);
        return;
      }

      const finishPrepare = async (
        pendingId: string,
        attachment: ConversationPickedAttachment,
        kindHint: ConversationAttachmentKind,
      ) => {
        try {
          const prepared = await prepareConversationAttachment(attachment, kindHint);
          const stagedAttachment: ConversationPickedAttachment = {
            ...attachment,
            uri: prepared.localUri,
            mimeType: prepared.mimeType,
            fileSize: prepared.fileSize,
            name: prepared.fileName,
          };

          setPendingAttachments((current) =>
            current.map((item) =>
              item.id === pendingId
                ? { ...item, attachment: stagedAttachment, prepared }
                : item,
            ),
          );
        } catch (error) {
          setPendingAttachments((current) => current.filter((item) => item.id !== pendingId));
          toast.error(mapConversationAttachmentError(error));
        }
      };

      const queueAttachment = (
        attachment: ConversationPickedAttachment,
        kindHint: ConversationAttachmentKind,
        source: ComposerPendingAttachment['source'],
      ) => {
        const pendingId = createPendingAttachmentId();
        setPendingAttachments((current) => [
          ...current,
          { id: pendingId, attachment, kindHint, source },
        ]);
        void finishPrepare(pendingId, attachment, kindHint);
      };

      try {
        const slotsLeft = CONVERSATION_ATTACHMENTS.maxPerMessage - pendingAttachments.length;
        const picks = await browseConversationAttachments(slotsLeft);
        if (picks.length === 0) return;

        const source: ComposerPendingAttachment['source'] = 'file';
        for (const attachment of picks) {
          const kindHint = resolveConversationAttachmentKindFromPick(attachment, source);
          queueAttachment(attachment, kindHint, source);
        }
      } catch (error) {
        toast.error(mapConversationAttachmentError(error));
      }
    }, [disabled, notifyMessagingDisabled, pendingAttachments.length, uploadActive]);

  return (
    <>
      {replyTarget ? (
        <div className="mx-4 mb-2 flex items-center gap-2 rounded-xl border border-hairline bg-elevated px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-ink">{replyTarget.authorLabel}</p>
            <p className="truncate text-sm text-muted">{replyTarget.excerpt}</p>
          </div>
          <IconButton
            icon="close"
            accessibilityLabel="Cancel reply"
            variant="ghost"
            size={36}
            onClick={() => onClearReply?.()}
          />
        </div>
      ) : null}
      <ConversationComposerAttachmentPreview
        items={pendingAttachments}
        uploadStateById={uploadStateById}
        uploadActive={uploadActive}
        onRemove={removePending}
        onRetry={() => void submit()}
        onCancelUpload={onCancelUpload}
      />
      <div className="px-4 py-3">
        {disabled && disabledHint ? (
          <p className="mb-2 px-1 text-center text-sm text-muted" role="status">
            {disabledHint}
          </p>
        ) : null}
        <div
          className={cn(
            'flex w-full flex-row items-end gap-0.5 rounded-[1.75rem] border border-hairline bg-elevated py-1.5 pl-0.5 pr-1.5',
            (disabled || sending || uploadActive) && 'opacity-60',
          )}
        >
          <span className={cn('shrink-0 self-end', canAttach ? '' : 'opacity-35')}>
            <IconButton
              icon="attach-outline"
              accessibilityLabel="Add photo, video, or file"
              variant="ghost"
              size={44}
              iconSize={32}
              iconClassName="rotate-45"
              onClick={() => {
                if (disabled) {
                  notifyMessagingDisabled();
                  return;
                }
                if (!canAttach) return;
                void pickBrowseAttachment();
              }}
            />
          </span>

          <textarea
            aria-label="Message"
            placeholder={disabled ? (disabledHint ?? 'Read-only') : 'Say something...'}
            maxLength={MAX_LENGTH}
            disabled={disabled || sending || uploadActive}
            value={text}
            rows={1}
            onChange={(event) => setText(event.target.value)}
            className="max-h-32 min-h-[2.25rem] min-w-0 flex-1 resize-none border-0 bg-transparent px-1 py-2 text-base leading-6 text-ink outline-none placeholder:text-subtle"
          />

          <span className="flex shrink-0 flex-row items-center gap-0.5 self-center">
            <span className={cn('px-2', canShareLocation ? '' : 'opacity-35')}>
              <IconButton
                icon="location-outline"
                accessibilityLabel="Share current location"
                variant="ghost"
                size={40}
                iconSize={24}
                onClick={() => {
                  if (disabled) {
                    notifyMessagingDisabled();
                    return;
                  }
                  if (!canShareLocation) return;
                  setLocationConfirmOpen(true);
                }}
              />
            </span>
            <span className={cn(canSend ? '' : 'opacity-35')}>
              <IconButton
                icon="send"
                accessibilityLabel="Send message"
                variant="brand"
                size={36}
                onClick={() => void submit()}
              />
            </span>
          </span>
        </div>
      </div>
      <VaulSheet
        open={locationConfirmOpen}
        onClose={() => {
          if (sharingLocation) return;
          setLocationConfirmOpen(false);
        }}
        dismissible={!sharingLocation}
        elevated
        className="mx-0 max-w-none rounded-t-3xl"
        footer={
          <div className="flex flex-row gap-2">
            <Button
              label="Cancel"
              variant="ghost"
              className="flex-1"
              disabled={sharingLocation}
              onClick={() => setLocationConfirmOpen(false)}
            />
            <Button
              label="Send location"
              variant="active"
              className="flex-1"
              loading={sharingLocation}
              onClick={() => void onShareCurrentLocation?.()}
            />
          </div>
        }
      >
        <div
          className="flex flex-row items-start gap-3"
          role="alertdialog"
          aria-labelledby="share-location-title"
          aria-describedby="share-location-description"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-active-soft">
            <IonIcon icon={ionIcons['location-outline']} size={22} color={colors.active} />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 id="share-location-title" className="text-lg font-bold text-ink">
              Send your current location?
            </h2>
            <p id="share-location-description" className="mt-1 text-sm leading-5 text-muted">
              Let them know where you are right now
            </p>
          </div>
        </div>
      </VaulSheet>
    </>
  );
});
