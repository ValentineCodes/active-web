'use client';

import { useCallback, useRef, useState } from 'react';

import {
  ConversationAttachmentSheet,
  type ConversationAttachmentSheetOption,
} from '@/components/conversation/ConversationAttachmentSheet';
import { ConversationComposerAttachmentPreview } from '@/components/conversation/ConversationComposerAttachmentPreview';
import { IconButton } from '@/components/ui/IconButton';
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
  chooseConversationFile,
  pickConversationPhotosFromLibrary,
  recordConversationVideo,
  takeConversationPhoto,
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
  prepared: PreparedConversationAttachment;
};

export type ComposerReplyTarget = {
  messageId: string;
  authorLabel: string;
  excerpt: string;
};

export function ConversationComposer({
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
}: {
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
}) {
  const [text, setText] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ComposerPendingAttachment[]>([]);
  const [attachOpen, setAttachOpen] = useState(false);
  const submitLockRef = useRef(false);

  const notifyMessagingDisabled = useCallback(() => {
    toast.info(disabledHint ?? 'Messaging is read-only for this conversation.');
  }, [disabledHint]);

  const trimmed = text.trim();
  const hasAttachments = pendingAttachments.length > 0;
  const canSend = (trimmed.length > 0 || hasAttachments) && !sending && !disabled && !uploadActive;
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

  const runAttachmentPick = useCallback(
    async (option: ConversationAttachmentSheetOption) => {
      if (disabled) {
        notifyMessagingDisabled();
        return;
      }
      if (uploadActive) return;

      const slotsLeft = CONVERSATION_ATTACHMENTS.maxPerMessage - pendingAttachments.length;
      if (slotsLeft < 1) {
        toast.warning(`You can attach up to ${CONVERSATION_ATTACHMENTS.maxPerMessage} files.`);
        return;
      }

      const stageAttachment = async (
        attachment: ConversationPickedAttachment,
        kindHint: ConversationAttachmentKind,
        source: ComposerPendingAttachment['source'],
      ) => {
        const prepared = await prepareConversationAttachment(attachment, kindHint);
        const stagedAttachment: ConversationPickedAttachment = {
          ...attachment,
          uri: prepared.localUri,
          mimeType: prepared.mimeType,
          fileSize: prepared.fileSize,
          name: prepared.fileName,
        };

        return {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          attachment: stagedAttachment,
          kindHint,
          source,
          prepared,
        };
      };

      try {
        if (option === 'photos') {
          const picks = await pickConversationPhotosFromLibrary(slotsLeft);
          if (picks.length === 0) return;

          const staged: ComposerPendingAttachment[] = [];
          for (const attachment of picks) {
            if (staged.length >= slotsLeft) break;
            staged.push(await stageAttachment(attachment, 'image', 'photos'));
          }

          setPendingAttachments((current) => [...current, ...staged]);
          return;
        }

        const attachment =
          option === 'photo'
            ? await takeConversationPhoto()
            : option === 'video'
              ? await recordConversationVideo()
              : await chooseConversationFile();
        if (!attachment) return;

        const kindHint: ConversationAttachmentKind =
          option === 'photo' ? 'image' : option === 'video' ? 'video' : 'file';
        const source: ComposerPendingAttachment['source'] = option === 'browse' ? 'file' : option;

        const stagedItem = await stageAttachment(attachment, kindHint, source);
        setPendingAttachments((current) => [...current, stagedItem]);
      } catch (error) {
        toast.error(mapConversationAttachmentError(error));
      }
    },
    [disabled, notifyMessagingDisabled, pendingAttachments.length, uploadActive],
  );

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
              icon="add"
              accessibilityLabel="Add photo, video, or file"
              variant="ghost"
              size={44}
              iconSize={30}
              onClick={() => {
                if (disabled) {
                  notifyMessagingDisabled();
                  return;
                }
                if (!canAttach) return;
                setAttachOpen(true);
              }}
            />
          </span>

          <textarea
            aria-label="Message"
            placeholder={disabled ? (disabledHint ?? 'Read-only') : 'Message'}
            maxLength={MAX_LENGTH}
            disabled={disabled || sending || uploadActive}
            value={text}
            rows={1}
            onChange={(event) => setText(event.target.value)}
            className="max-h-32 min-h-[2.25rem] min-w-0 flex-1 resize-none border-0 bg-transparent px-1 py-2 text-base leading-6 text-ink outline-none placeholder:text-subtle"
          />

          <span className="flex shrink-0 flex-row items-center gap-0.5 self-end">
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
                  void onShareCurrentLocation?.();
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

      <ConversationAttachmentSheet
        open={attachOpen}
        onClose={() => setAttachOpen(false)}
        onSelect={(option) => {
          setAttachOpen(false);
          void runAttachmentPick(option);
        }}
      />
    </>
  );
}