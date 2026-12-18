'use client';

import type { ComposerPendingAttachment } from '@/components/conversation/ConversationComposer';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { type ConversationAttachmentUploadState } from '@/features/requests/conversation-attachment-upload-state';
import { formatFileSizeBytes } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

const PREVIEW_WIDTH = 112;
const PREVIEW_HEIGHT = 80;

const RING_SIZE = 48;
const RING_STROKE = 3;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function formatDuration(durationMs: number): string {
  const totalSeconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function seekVideoPreviewPoster(video: HTMLVideoElement) {
  const duration = video.duration;
  if (!Number.isFinite(duration) || duration <= 0) {
    video.currentTime = 0;
    return;
  }
  video.currentTime = Math.min(0.1, duration * 0.02);
}

function ComposerAttachmentPrepareOverlay() {
  return (
    <div
      className="absolute inset-0 flex items-center justify-center bg-black/40"
      aria-busy="true"
      aria-live="polite"
    >
      <span
        className="h-7 w-7 animate-spin rounded-full border-2 border-white/30 border-t-white"
        aria-label="Preparing attachment"
      />
    </div>
  );
}

function ConversationComposerMediaPreview({
  uri,
  isVideo,
  label,
  width,
  height,
}: {
  uri: string;
  isVideo: boolean;
  label: string;
  width: number;
  height: number;
}) {
  if (isVideo) {
    return (
      <video
        src={uri}
        muted
        playsInline
        preload="metadata"
        aria-label={label}
        className="h-full w-full object-cover"
        width={width}
        height={height}
        onLoadedMetadata={(event) => seekVideoPreviewPoster(event.currentTarget)}
      />
    );
  }

  return (
    <img
      src={uri}
      alt={label}
      className="h-full w-full object-cover"
      width={width}
      height={height}
    />
  );
}

export function ConversationAttachmentUploadOverlay({
  upload,
  onRetry,
  onCancel,
}: {
  upload?: ConversationAttachmentUploadState;
  onRetry?: () => void;
  onCancel?: () => void;
}) {
  if (!upload || upload.phase === 'idle') return null;

  const busy =
    upload.phase === 'preparing' || upload.phase === 'uploading' || upload.phase === 'retrying';
  const failed = upload.phase === 'failed';
  const showProgress =
    upload.phase === 'uploading' && upload.progress != null && Number.isFinite(upload.progress);
  const progressFraction = showProgress ? Math.min(1, Math.max(0, upload.progress!)) : null;
  const ringOffset =
    progressFraction != null ? RING_CIRCUMFERENCE * (1 - progressFraction) : RING_CIRCUMFERENCE * 0.25;
  const ringSpin = busy && progressFraction == null;

  const centerAction = failed ? onRetry : busy ? onCancel : undefined;
  const centerLabel = failed
    ? 'Retry upload'
    : busy
      ? 'Cancel upload'
      : upload.phase === 'uploaded'
        ? 'Uploaded'
        : upload.phase === 'cancelled'
          ? 'Upload cancelled'
          : undefined;

  if (upload.phase === 'uploaded') {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-black/45">
        <IonIcon icon={ionIcons['checkmark-circle']} size={28} color="#ffffff" aria-hidden />
      </div>
    );
  }

  if (upload.phase === 'cancelled') {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-black/45 px-2">
        <span className="text-center text-xs font-medium text-white">Cancelled</span>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/45">
      <div className="relative flex items-center justify-center" style={{ width: RING_SIZE, height: RING_SIZE }}>
        <svg
          width={RING_SIZE}
          height={RING_SIZE}
          className={cn('absolute inset-0', ringSpin ? 'animate-spin' : undefined)}
          aria-hidden
        >
          <circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={RING_RADIUS}
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth={RING_STROKE}
          />
          <circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={RING_RADIUS}
            fill="none"
            stroke="#ffffff"
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={ringOffset}
            transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
          />
        </svg>
        {centerAction ? (
          <button
            type="button"
            aria-label={centerLabel}
            onClick={(event) => {
              event.stopPropagation();
              centerAction();
            }}
            className="relative flex h-8 w-8 items-center justify-center rounded-full bg-black/55 active:opacity-90"
          >
            <IonIcon
              icon={failed ? ionIcons['arrow-redo-outline'] : ionIcons.close}
              size={failed ? 18 : 20}
              color="#ffffff"
            />
          </button>
        ) : null}
      </div>
    </div>
  );
}

function PendingAttachmentTile({
  item,
  upload,
  onRemove,
  onRetry,
  uploadLocked,
}: {
  item: ComposerPendingAttachment;
  upload?: ConversationAttachmentUploadState;
  onRemove: () => void;
  onRetry?: () => void;
  uploadLocked: boolean;
}) {
  const colors = useColors();
  const { prepared, attachment, kindHint } = item;
  const displayName = prepared?.fileName || attachment.name || 'File';
  const sizeLabel = prepared ? formatFileSizeBytes(prepared.fileSize) : null;
  const failed = upload?.phase === 'failed';
  const stagingPreparing = !prepared;
  const uploadBusy =
    upload?.phase === 'preparing' ||
    upload?.phase === 'uploading' ||
    upload?.phase === 'retrying';
  const busy = stagingPreparing || uploadBusy;
  const canRemove = !uploadLocked || failed || upload?.phase === 'cancelled';
  const isVideo = kindHint === 'video' || prepared?.attachmentType === 'video';
  const previewUri = prepared?.localUri ?? attachment.uri;
  const mediaLabel = isVideo ? 'Video attachment preview' : 'Photo attachment preview';

  return (
    <div className="relative mr-2 w-28 shrink-0">
      <div
        className={cn(
          'overflow-hidden rounded-xl border bg-elevated',
          failed ? 'border-red-500' : 'border-hairline',
        )}
      >
        {kindHint === 'file' ? (
          <div className="relative flex h-20 flex-col items-center justify-center gap-1 px-2">
            <IonIcon icon={ionIcons['document-outline']} size={28} color={colors.active} />
            <span className="w-full truncate text-center text-xs font-medium text-ink">{displayName}</span>
            {sizeLabel ? <span className="text-xs text-muted">{sizeLabel}</span> : null}
            {stagingPreparing ? <ComposerAttachmentPrepareOverlay /> : null}
          </div>
        ) : (
          <div className="relative" style={{ width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT }}>
            <ConversationComposerMediaPreview
              uri={previewUri}
              isVideo={isVideo}
              label={mediaLabel}
              width={PREVIEW_WIDTH}
              height={PREVIEW_HEIGHT}
            />
            {stagingPreparing ? <ComposerAttachmentPrepareOverlay /> : null}
            {isVideo && !busy && !failed ? (
              <span className="absolute bottom-1 left-1 flex flex-row items-center gap-0.5 rounded bg-black/55 px-1.5 py-0.5">
                <IonIcon icon={ionIcons.videocam} size={12} color="#ffffff" />
                {attachment.durationMs != null ? (
                  <span className="text-xs font-medium text-white">{formatDuration(attachment.durationMs)}</span>
                ) : null}
              </span>
            ) : null}
          </div>
        )}
        <ConversationAttachmentUploadOverlay
          upload={upload}
          onRetry={failed ? onRetry : undefined}
          onCancel={uploadBusy ? onRemove : undefined}
        />
      </div>
      {canRemove && !failed && !busy ? (
        <button
          type="button"
          aria-label="Remove attachment"
          onClick={onRemove}
          disabled={busy}
          className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full border border-hairline bg-elevated disabled:opacity-35"
        >
          <IonIcon icon={ionIcons.close} size={14} color={colors.ink} />
        </button>
      ) : null}
    </div>
  );
}

export function ConversationComposerAttachmentPreview({
  items,
  uploadStateById,
  uploadActive,
  onRemove,
  onRetry,
  onCancelUpload,
}: {
  items: ComposerPendingAttachment[];
  uploadStateById?: Record<string, ConversationAttachmentUploadState>;
  uploadActive?: boolean;
  onRemove: (id: string) => void;
  onRetry?: () => void;
  onCancelUpload?: () => void;
}) {
  if (items.length === 0) return null;

  return (
    <div className="bg-canvas/95 px-4 pt-3">
      {uploadActive ? (
        <div className="mb-2 flex flex-row items-center justify-between gap-2">
          <span className="text-sm text-muted">Sending attachments…</span>
          {onCancelUpload ? (
            <button type="button" onClick={onCancelUpload} className="text-sm font-semibold text-active">
              Cancel
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-row gap-0 overflow-x-auto pb-1 pr-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((item) => (
          <PendingAttachmentTile
            key={item.id}
            item={item}
            upload={uploadStateById?.[item.id]}
            uploadLocked={Boolean(uploadActive)}
            onRemove={() => onRemove(item.id)}
            onRetry={onRetry}
          />
        ))}
      </div>
    </div>
  );
}