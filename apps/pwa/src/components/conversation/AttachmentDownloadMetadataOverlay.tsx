'use client';

import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import type { RequestMessageAttachment } from '@/features/requests/conversation-message-model';
import { formatMediaAttachmentDownloadSize } from '@/lib/format';
import { cn } from '@/lib/cn';

export type AttachmentDownloadMetadata = {
  sizeLabel: string | null;
  mediaIcon: keyof typeof ionIcons;
  fileCount: number;
};

export function attachmentDownloadMetadata(
  attachments: RequestMessageAttachment[],
): AttachmentDownloadMetadata | null {
  const media = attachments.filter(
    (row) => row.attachmentType === 'image' || row.attachmentType === 'video',
  );
  if (media.length < 1) return null;

  let knownBytes = 0;
  let hasKnownSize = false;
  for (const row of media) {
    if (row.fileSize != null && row.fileSize > 0) {
      knownBytes += row.fileSize;
      hasKnownSize = true;
    }
  }

  const imageCount = media.filter((row) => row.attachmentType === 'image').length;
  const videoCount = media.filter((row) => row.attachmentType === 'video').length;
  const mixed = imageCount > 0 && videoCount > 0;
  const mediaIcon: keyof typeof ionIcons =
    !mixed && videoCount > imageCount ? 'videocam-outline' : 'image-outline';

  return {
    sizeLabel: hasKnownSize ? formatMediaAttachmentDownloadSize(knownBytes) : null,
    mediaIcon,
    fileCount: media.length,
  };
}

export function AttachmentDownloadMetadataOverlay({
  metadata,
  className,
}: {
  metadata: AttachmentDownloadMetadata;
  className?: string;
}) {
  const showCount = metadata.fileCount > 1;

  return (
    <div
      className={cn('pointer-events-none absolute inset-0 z-10', className)}
      aria-hidden
    >
      {metadata.sizeLabel ? (
        <span
          className={cn(
            'absolute left-2 top-2 max-w-[calc(100%-1rem)] truncate rounded-full',
            'border border-white/25 bg-black/50 px-2 py-1 text-xs font-semibold tabular-nums',
            'leading-none text-white shadow-sm backdrop-blur-md',
          )}
        >
          {metadata.sizeLabel}
        </span>
      ) : null}
      <span
        className={cn(
          'absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full',
          'border border-white/25 bg-black/50 px-2 py-1 shadow-sm backdrop-blur-md',
        )}
      >
        <IonIcon icon={ionIcons[metadata.mediaIcon]} size={13} color="#ffffff" />
        {showCount ? (
          <span className="text-xs font-semibold tabular-nums leading-none text-white">
            {metadata.fileCount}
          </span>
        ) : null}
      </span>
    </div>
  );
}