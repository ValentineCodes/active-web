'use client';

import { useCallback, useState, type ReactNode } from 'react';

import {
  AttachmentDownloadMetadataOverlay,
  attachmentDownloadMetadata,
} from '@/components/conversation/AttachmentDownloadMetadataOverlay';
import {
  AttachmentDownloadOverlay,
  AttachmentDownloadPrompt,
} from '@/components/conversation/AttachmentDownloadControl';
import { ConversationAttachmentUploadOverlay } from '@/components/conversation/ConversationComposerAttachmentPreview';
import { ConversationImageCountBadge } from '@/components/conversation/ConversationImageCountBadge';
import { FileAttachmentRow } from '@/components/conversation/FileAttachmentRow';
import {
  ConversationAttachmentViewer,
  ConversationFileViewer,
  ConversationImageGalleryViewer,
} from '@/components/conversation/ConversationMediaViewer';
import { attachmentToMediaItem } from '@/components/media/media-viewer-types';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import type {
  RequestMessage,
  RequestMessageAttachment,
} from '@/features/requests/conversation-message-model';
import { resolveAttachmentLocalPreviewUri } from '@/features/requests/conversation-outgoing-attachment-local-preview';
import type { ConversationAttachmentUploadState } from '@/features/requests/conversation-attachment-upload-state';
import { useConversationAttachmentUrl } from '@/features/requests/conversation-attachment-url';
import {
  useConversationAttachmentAccess,
  useConversationAttachmentsBatchAccess,
} from '@/features/requests/use-conversation-attachment-access';
import {
  CONVERSATION_BUBBLE_WRAP,
  CONVERSATION_BUBBLE_X,
  CONVERSATION_BUBBLE_Y,
  messageBubbleShellClassName,
} from '@/components/conversation/conversation-bubble-layout';
import {
  GroupChatBubbleBottomReactionRow,
  GroupChatBubbleReactionOverlay,
  groupChatReactionBubbleDataAttribute,
} from '@/components/conversation/GroupChatMessageReactionChips';
import { MessageBubbleDeliveryStatus } from '@/components/conversation/MessageBubbleDeliveryStatus';
import type { GroupChatReactionChip } from '@/features/gist/group-chat-emoji-reactions';
import { cn } from '@/lib/cn';
import { videoFirstFrameSrc } from '@/lib/video-first-frame';
import { toast } from 'sonner';

const THUMB_WIDTH = 224;
const THUMB_HEIGHT = 168;

function partitionMessageAttachments(attachments: RequestMessageAttachment[]) {
  const images: RequestMessageAttachment[] = [];
  const rest: RequestMessageAttachment[] = [];
  for (const attachment of attachments) {
    if (attachment.attachmentType === 'image') {
      images.push(attachment);
    } else {
      rest.push(attachment);
    }
  }
  return { images, rest };
}

function galleryUploadState(
  images: RequestMessageAttachment[],
  uploadStateByAttachmentId?: Record<string, ConversationAttachmentUploadState>,
): ConversationAttachmentUploadState | undefined {
  for (const attachment of images) {
    const state = uploadStateByAttachmentId?.[attachment.id];
    if (state && state.phase !== 'idle' && state.phase !== 'uploaded') {
      return state;
    }
  }
  return undefined;
}

/** Server paths mean upload finished; ignore stale failed/cancelled composer overlay state. */
function shouldShowAttachmentUploadOverlay(
  attachment: RequestMessageAttachment,
  upload?: ConversationAttachmentUploadState,
): boolean {
  if (!upload || upload.phase === 'idle' || upload.phase === 'uploaded') return false;
  if (
    attachment.storagePath.length > 0 &&
    (upload.phase === 'failed' || upload.phase === 'cancelled')
  ) {
    return false;
  }
  return true;
}

function AttachmentLoadingTile() {
  return (
    <div
      className="flex items-center justify-center bg-surface"
      style={{ width: THUMB_WIDTH, height: THUMB_HEIGHT }}
    >
      <span
        className="h-6 w-6 animate-spin rounded-full border-2 border-subtle border-t-transparent"
        aria-label="Loading attachment"
      />
    </div>
  );
}

function AttachmentErrorTile() {
  return (
    <div
      className="flex items-center justify-center bg-surface px-3 text-center text-sm text-muted"
      style={{ width: THUMB_WIDTH, minHeight: 72 }}
    >
      Could not load this attachment.
    </div>
  );
}

function ManualDownloadTile({
  label,
  onDownload,
  progress,
  failed,
  onCancel,
  onRetry,
  metadataAttachments,
  children,
}: {
  label: string;
  onDownload: () => void;
  progress: number | null;
  failed: boolean;
  onCancel: () => void;
  onRetry: () => void;
  metadataAttachments?: RequestMessageAttachment[];
  children?: ReactNode;
}) {
  const downloading = progress !== null || failed;
  const downloadMetadata = metadataAttachments
    ? attachmentDownloadMetadata(metadataAttachments)
    : null;
  return (
    <div
      className="relative overflow-hidden bg-surface"
      style={{ width: THUMB_WIDTH, height: THUMB_HEIGHT }}
    >
      {children}
      {!downloading ? (
        <>
          {downloadMetadata ? <AttachmentDownloadMetadataOverlay metadata={downloadMetadata} /> : null}
          <AttachmentDownloadPrompt
            label={label}
            onDownload={onDownload}
            className="absolute inset-0 z-0 h-full w-full"
          />
        </>
      ) : (
        <AttachmentDownloadOverlay
          progress={progress}
          failed={failed}
          onCancel={onCancel}
          onRetry={onRetry}
        />
      )}
    </div>
  );
}

function attachmentAccessibilityLabel(attachment: RequestMessageAttachment): string {
  if (attachment.fileName) return attachment.fileName;
  if (attachment.attachmentType === 'image') return 'Image attachment';
  if (attachment.attachmentType === 'video') return 'Video attachment';
  return 'File attachment';
}

function ImageGalleryStack({
  images,
  upload,
  onRetry,
  onCancel,
}: {
  images: RequestMessageAttachment[];
  upload?: ConversationAttachmentUploadState;
  onRetry?: () => void;
  onCancel?: () => void;
}) {
  const [viewerOpen, setViewerOpen] = useState(false);
  const lead = images[0];
  const batch = useConversationAttachmentsBatchAccess(images);
  const hasStorage = Boolean(lead && lead.storagePath.length > 0);
  const localPreviewUri = lead ? resolveAttachmentLocalPreviewUri(lead) : undefined;
  const signedUrl = useConversationAttachmentUrl(
    !batch.manualRequired && hasStorage && lead && !localPreviewUri ? lead.storagePath : null,
  );

  const autoThumbUri = localPreviewUri ?? signedUrl.data ?? null;

  const resolvedThumbUri = batch.manualRequired ? batch.leadUri : autoThumbUri;

  const openGallery = useCallback(() => {
    if (batch.manualRequired && batch.accessPhase !== 'ready') return;
    if (!resolvedThumbUri) return;
    setViewerOpen(true);
  }, [batch.accessPhase, batch.manualRequired, resolvedThumbUri]);

  if (!lead) return null;

  const countLabel = String(images.length);
  const showUploadOverlay = shouldShowAttachmentUploadOverlay(lead, upload);
  const downloadLabel = `Download ${countLabel} photos`;

  if (batch.manualRequired) {
    if (batch.accessPhase === 'prompt') {
      return (
        <ManualDownloadTile
          label={downloadLabel}
          onDownload={batch.startDownload}
          progress={null}
          failed={false}
          onCancel={batch.cancelDownload}
          onRetry={batch.retryDownload}
          metadataAttachments={images}
        />
      );
    }
    if (batch.accessPhase === 'downloading' || batch.accessPhase === 'failed') {
      return (
        <ManualDownloadTile
          label={downloadLabel}
          onDownload={batch.startDownload}
          progress={batch.progress}
          failed={batch.accessPhase === 'failed'}
          onCancel={batch.cancelDownload}
          onRetry={batch.retryDownload}
          metadataAttachments={images}
        />
      );
    }
  }

  if (!resolvedThumbUri) {
    if (!batch.manualRequired && signedUrl.isPending) return <AttachmentLoadingTile />;
    return <AttachmentErrorTile />;
  }

  const galleryItems = images.map((attachment) => ({
    ...attachmentToMediaItem(attachment),
    uri: batch.urisById[attachment.id] ?? resolveAttachmentLocalPreviewUri(attachment),
  }));

  return (
    <>
      <button
        type="button"
        aria-label={`View ${countLabel} photos`}
        onClick={openGallery}
        className="relative overflow-hidden bg-surface active:opacity-95"
        style={{ width: THUMB_WIDTH, height: THUMB_HEIGHT }}
      >
        <img
          src={resolvedThumbUri}
          alt=""
          className="h-full w-full object-cover"
          width={THUMB_WIDTH}
          height={THUMB_HEIGHT}
        />
        <ConversationImageCountBadge count={images.length} className="absolute bottom-2 right-2" />
        {showUploadOverlay ? (
          <ConversationAttachmentUploadOverlay
            upload={upload}
            onRetry={upload?.phase === 'failed' ? onRetry : undefined}
            onCancel={
              upload &&
              (upload.phase === 'preparing' ||
                upload.phase === 'uploading' ||
                upload.phase === 'retrying')
                ? onCancel
                : undefined
            }
          />
        ) : null}
      </button>
      {viewerOpen ? (
        <ConversationImageGalleryViewer
          attachments={images}
          resolvedItems={galleryItems}
          initialIndex={0}
          onClose={() => setViewerOpen(false)}
        />
      ) : null}
    </>
  );
}

function AttachmentTile({
  attachment,
  isOutgoing,
  upload,
  onRetry,
  onCancel,
}: {
  attachment: RequestMessageAttachment;
  isOutgoing: boolean;
  upload?: ConversationAttachmentUploadState;
  onRetry?: () => void;
  onCancel?: () => void;
}) {
  const access = useConversationAttachmentAccess(attachment);
  const label = attachmentAccessibilityLabel(attachment);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [fileViewerOpen, setFileViewerOpen] = useState(false);
  const showUploadOverlay = shouldShowAttachmentUploadOverlay(attachment, upload);
  const downloadLabel = `Download ${label}`;
  const filePreviewable =
    attachment.mimeType === 'application/pdf' || attachment.mimeType.startsWith('text/');

  const uploadOverlay = showUploadOverlay ? (
    <ConversationAttachmentUploadOverlay
      upload={upload}
      onRetry={upload?.phase === 'failed' ? onRetry : undefined}
      onCancel={
        upload &&
        (upload.phase === 'preparing' || upload.phase === 'uploading' || upload.phase === 'retrying')
          ? onCancel
          : undefined
      }
    />
  ) : null;

  const openFile = useCallback(() => {
    if (!access.openUri) return;
    /** `window.open` is unreliable for installed iOS PWAs. Previewable files (PDF, text) open
     * in an in-app viewer instead of navigating away; other types fall back to a direct download,
     * same as a desktop browser would do for a file it can't render inline. */
    if (filePreviewable) {
      setFileViewerOpen(true);
      return;
    }
    try {
      const link = document.createElement('a');
      link.href = access.openUri;
      link.download = attachment.fileName ?? '';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      toast.error('Could not open this file.');
    }
  }, [access.openUri, attachment.fileName, filePreviewable]);

  // Documents wait for download as a file row; the square tiles below are for photos and video.
  if (
    attachment.attachmentType === 'file' &&
    (access.accessPhase === 'prompt' ||
      access.accessPhase === 'downloading' ||
      access.accessPhase === 'failed' ||
      access.accessPhase === 'auto_loading') &&
    attachment.storagePath.length > 0
  ) {
    return (
      <div className="relative w-full self-stretch">
        <FileAttachmentRow
          fileName={attachment.fileName ?? 'File'}
          fileSize={attachment.fileSize}
          onOpen={access.startDownload}
          minWidth={THUMB_WIDTH}
          download={{
            progress: access.progress,
            busy: access.accessPhase === 'downloading' || access.accessPhase === 'auto_loading',
            failed: access.accessPhase === 'failed',
            onCancel: access.cancelDownload,
            onRetry: access.retryDownload,
          }}
        />
      </div>
    );
  }

  if (access.accessPhase === 'prompt') {
    return (
      <ManualDownloadTile
        label={downloadLabel}
        onDownload={access.startDownload}
        progress={null}
        failed={false}
        onCancel={access.cancelDownload}
        onRetry={access.retryDownload}
        metadataAttachments={[attachment]}
      />
    );
  }

  if (access.accessPhase === 'downloading' || access.accessPhase === 'failed') {
    return (
      <ManualDownloadTile
        label={downloadLabel}
        onDownload={access.startDownload}
        progress={access.progress}
        failed={access.accessPhase === 'failed'}
        onCancel={access.cancelDownload}
        onRetry={access.retryDownload}
        metadataAttachments={[attachment]}
      />
    );
  }

  if (access.accessPhase === 'auto_loading') {
    return <AttachmentLoadingTile />;
  }

  if (access.accessPhase === 'auto_error' || !access.displayUri) {
    return <AttachmentErrorTile />;
  }

  const displayUri = access.displayUri;
  const viewerUri = access.openUri ?? displayUri;

  if (attachment.attachmentType === 'file') {
    if (attachment.storagePath.length === 0 && attachment.localPreviewUri) {
      return (
        <div className="relative w-full self-stretch">
          <FileAttachmentRow
            fileName={attachment.fileName ?? 'File'}
            fileSize={attachment.fileSize}
            onOpen={() => {}}
            disabled
            minWidth={THUMB_WIDTH}
          />
          {uploadOverlay}
        </div>
      );
    }

    return (
      <div className="relative w-full self-stretch">
        <FileAttachmentRow
          fileName={attachment.fileName ?? 'File'}
          fileSize={attachment.fileSize}
          onOpen={openFile}
          minWidth={THUMB_WIDTH}
        />
        {uploadOverlay}
        {fileViewerOpen ? (
          <ConversationFileViewer
            visible
            fileUri={viewerUri}
            downloadUri={access.openUri}
            fileName={attachment.fileName ?? 'File'}
            onClose={() => setFileViewerOpen(false)}
          />
        ) : null}
      </div>
    );
  }

  if (attachment.attachmentType === 'image') {
    return (
      <>
        <button
          type="button"
          aria-label={`View ${label}`}
          onClick={() => setViewerOpen(true)}
          className="relative overflow-hidden bg-surface active:opacity-95"
          style={{ width: THUMB_WIDTH, height: THUMB_HEIGHT }}
        >
          <img src={displayUri} alt="" className="h-full w-full object-cover" />
          {uploadOverlay}
        </button>
        {viewerOpen ? (
          <ConversationAttachmentViewer
            visible
            kind="image"
            signedUrl={viewerUri}
            accessibilityLabel={label}
            onClose={() => setViewerOpen(false)}
          />
        ) : null}
      </>
    );
  }

  if (attachment.attachmentType === 'video') {
    return (
      <>
        <button
          type="button"
          aria-label={`Play ${label}`}
          onClick={() => setViewerOpen(true)}
          className="relative overflow-hidden bg-surface active:opacity-95"
          style={{ width: THUMB_WIDTH, height: THUMB_HEIGHT }}
        >
          <video src={videoFirstFrameSrc(displayUri)} muted playsInline className="h-full w-full object-cover" preload="metadata" />
          <span className="absolute inset-0 flex items-center justify-center bg-black/25">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/50 pl-0.5">
              <IonIcon icon={ionIcons.play} size={26} color="#ffffff" />
            </span>
          </span>
          {uploadOverlay}
        </button>
        {viewerOpen ? (
          <ConversationAttachmentViewer
            visible
            kind="video"
            signedUrl={viewerUri}
            accessibilityLabel={label}
            onClose={() => setViewerOpen(false)}
          />
        ) : null}
      </>
    );
  }

  return null;
}

export function AttachmentMessageBubble({
  message,
  isOutgoing,
  uploadStateByAttachmentId,
  createdAt,
  isGroupChat = false,
  isLastInSenderCluster = true,
  gistReactionChips,
  onGistReactionOpen,
  onRetry,
  onCancel,
  outboundDeliveryState,
}: {
  message: RequestMessage;
  isOutgoing: boolean;
  uploadStateByAttachmentId?: Record<string, ConversationAttachmentUploadState>;
  createdAt?: string | null;
  isGroupChat?: boolean;
  isLastInSenderCluster?: boolean;
  gistReactionChips?: GroupChatReactionChip[];
  onGistReactionOpen?: () => void;
  onRetry?: () => void;
  onCancel?: () => void;
  outboundDeliveryState?: RequestMessage['outboundDeliveryState'];
}) {
  const attachments = message.attachments;
  const { images, rest } = partitionMessageAttachments(attachments);
  const useImageGallery = images.length > 1;
  const body = message.body.trim();
  const hasBody = body.length > 0;
  const hasThumbnail = attachments.some(
    (attachment) => attachment.attachmentType === 'image' || attachment.attachmentType === 'video',
  );

  if (attachments.length === 0 && !hasBody) {
    return null;
  }

  const showGistChips = isGroupChat && (gistReactionChips?.length ?? 0) > 0;

  return (
    <div
      className={cn(CONVERSATION_BUBBLE_WRAP, 'relative')}
      {...groupChatReactionBubbleDataAttribute()}
    >
      <div
        className={cn(
          'relative overflow-hidden',
          messageBubbleShellClassName({ isOutgoing, isGroupChat, isLastInSenderCluster }),
          CONVERSATION_BUBBLE_WRAP,
        )}
      >
        {attachments.length > 0 ? (
          <div className="flex flex-col gap-0.5">
            {useImageGallery ? (
              <ImageGalleryStack
                images={images}
                upload={galleryUploadState(images, uploadStateByAttachmentId)}
                onRetry={onRetry}
                onCancel={onCancel}
              />
            ) : (
              images.map((attachment) => (
                <AttachmentTile
                  key={attachment.id}
                  attachment={attachment}
                  isOutgoing={isOutgoing}
                  upload={uploadStateByAttachmentId?.[attachment.id]}
                  onRetry={onRetry}
                  onCancel={onCancel}
                />
              ))
            )}
            {rest.map((attachment) => (
              <AttachmentTile
                key={attachment.id}
                attachment={attachment}
                isOutgoing={isOutgoing}
                upload={uploadStateByAttachmentId?.[attachment.id]}
                onRetry={onRetry}
                onCancel={onCancel}
              />
            ))}
          </div>
        ) : null}
        {hasBody ? (
          <p
            className={cn(
              CONVERSATION_BUBBLE_X,
              CONVERSATION_BUBBLE_Y,
              'break-words text-base leading-6',
              // Under a picture the caption wraps to its width instead of widening the bubble.
              hasThumbnail && 'w-0 min-w-full',
              isOutgoing ? 'text-on-brand' : 'text-ink',
            )}
          >
            {body}
          </p>
        ) : null}
        {createdAt || showGistChips ? (
          <div
            className={cn(
              CONVERSATION_BUBBLE_X,
              hasBody || attachments.length > 0 ? 'pb-1 pt-0' : CONVERSATION_BUBBLE_Y,
            )}
          >
            <GroupChatBubbleBottomReactionRow
              chips={gistReactionChips}
              isGroupChat={isGroupChat}
              timestamp={
                createdAt ? (
                  <MessageBubbleDeliveryStatus
                    createdAt={createdAt}
                    isOutgoing={isOutgoing}
                    outboundDeliveryState={outboundDeliveryState}
                  />
                ) : null
              }
            />
          </div>
        ) : null}
      </div>
      {showGistChips ? (
        <GroupChatBubbleReactionOverlay
          chips={gistReactionChips}
          isGroupChat={isGroupChat}
          onOpenReactions={onGistReactionOpen}
        />
      ) : null}
    </div>
  );
}