'use client';

import { createPortal } from 'react-dom';

import { MediaViewer } from '@/components/media/MediaViewer';
import { attachmentToMediaItem, type MediaViewerItem } from '@/components/media/media-viewer-types';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import type { RequestMessageAttachment } from '@/features/requests/conversation-message-model';
import { zIndex } from '@/design-system/layout';

export function ConversationImageGalleryViewer({
  attachments,
  resolvedItems,
  initialIndex,
  onClose,
}: {
  attachments: RequestMessageAttachment[];
  resolvedItems?: MediaViewerItem[];
  initialIndex: number;
  onClose: () => void;
}) {
  const items = resolvedItems ?? attachments.map(attachmentToMediaItem);
  return <MediaViewer items={items} initialIndex={initialIndex} onClose={onClose} />;
}

export function ConversationAttachmentViewer({
  visible,
  kind,
  signedUrl,
  accessibilityLabel,
  onClose,
}: {
  visible: boolean;
  kind: 'image' | 'video';
  signedUrl: string | null;
  accessibilityLabel: string;
  onClose: () => void;
}) {
  if (!visible || !signedUrl) return null;

  const items: MediaViewerItem[] = [
    {
      id: 'conversation-attachment',
      path: signedUrl,
      uri: signedUrl,
      kind: kind === 'video' ? 'video' : 'photo',
      accessibilityLabel,
    },
  ];

  return <MediaViewer items={items} initialIndex={0} onClose={onClose} />;
}

/** PDFs (and other browser-renderable docs) can't open via `window.open` in an installed
 * iOS PWA, so preview them in-app instead of navigating or triggering a silent download. */
export function ConversationFileViewer({
  visible,
  fileUri,
  downloadUri,
  fileName,
  onClose,
}: {
  visible: boolean;
  fileUri: string | null;
  downloadUri: string | null;
  fileName: string;
  onClose: () => void;
}) {
  if (!visible || !fileUri) return null;

  const handleDownload = () => {
    const link = document.createElement('a');
    link.href = downloadUri ?? fileUri;
    link.download = fileName;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return createPortal(
    <div
      className="fixed inset-0 flex flex-col bg-canvas pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      style={{ zIndex: zIndex.mediaViewer }}
    >
      <div className="flex h-14 shrink-0 items-center justify-between bg-canvas px-4">
        <span className="min-w-0 flex-1 truncate pr-3 text-sm font-medium text-ink">{fileName}</span>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleDownload}
            className="flex size-11 items-center justify-center rounded-full bg-elevated text-ink ring-1 ring-hairline active:opacity-80"
            aria-label={`Download ${fileName}`}
          >
            <IonIcon icon={ionIcons['arrow-down']} size={22} color="currentColor" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 items-center justify-center rounded-full bg-elevated text-ink ring-1 ring-hairline active:opacity-80"
            aria-label="Close"
          >
            <IonIcon icon={ionIcons.close} size={28} color="currentColor" />
          </button>
        </div>
      </div>
      <iframe src={fileUri} title={fileName} className="min-h-0 flex-1 border-0 bg-canvas" />
    </div>,
    document.body,
  );
}