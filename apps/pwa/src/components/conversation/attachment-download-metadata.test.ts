import { describe, expect, it } from 'vitest';

import { attachmentDownloadMetadata } from '@/components/conversation/AttachmentDownloadMetadataOverlay';
import { formatMediaAttachmentDownloadSize } from '@/lib/format';
import type { RequestMessageAttachment } from '@/features/requests/conversation-message-model';

function mediaRow(
  partial: Pick<RequestMessageAttachment, 'id' | 'attachmentType' | 'fileSize'>,
): RequestMessageAttachment {
  return {
    storagePath: 'user/chat/x',
    fileName: 'file',
    mimeType: 'image/jpeg',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

describe('formatMediaAttachmentDownloadSize', () => {
  it('formats KB and MB labels for download hints', () => {
    expect(formatMediaAttachmentDownloadSize(700 * 1024)).toBe('700 KB');
    expect(formatMediaAttachmentDownloadSize(2.1 * 1024 * 1024)).toBe('2.1 MB');
    expect(formatMediaAttachmentDownloadSize(2 * 1024 * 1024)).toBe('2 MB');
  });
});

describe('attachmentDownloadMetadata', () => {
  it('sums sizes and uses image icon with count for multiple photos', () => {
    const meta = attachmentDownloadMetadata([
      mediaRow({ id: '1', attachmentType: 'image', fileSize: 500_000 }),
      mediaRow({ id: '2', attachmentType: 'image', fileSize: 200_000 }),
    ]);
    expect(meta?.sizeLabel).toBe('684 KB');
    expect(meta?.mediaIcon).toBe('image-outline');
    expect(meta?.fileCount).toBe(2);
  });

  it('uses video icon for a single video', () => {
    const meta = attachmentDownloadMetadata([
      mediaRow({ id: 'v', attachmentType: 'video', fileSize: 1_000_000 }),
    ]);
    expect(meta?.mediaIcon).toBe('videocam-outline');
    expect(meta?.fileCount).toBe(1);
  });
});