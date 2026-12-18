import { describe, expect, it } from 'vitest';

import {
  attachmentCacheBlobMeetsDeclaredSize,
  attachmentCacheBlobMimeType,
  attachmentVideoCacheBlobIsComplete,
  blobWithAttachmentMime,
  displayableBlobFromCacheBytes,
} from '@/features/requests/conversation-attachment-cache-blob';

describe('conversation-attachment-cache-blob', () => {
  it('rehydrates IndexedDB blobs with attachment mime for Safari img display', async () => {
    const raw = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: '' });
    const displayable = await displayableBlobFromCacheBytes(raw, 'image/jpeg');
    expect(displayable?.type).toBe('image/jpeg');
    expect(displayable?.size).toBe(3);
  });

  it('prefers declared mime when stored blob type is octet-stream', () => {
    const blob = new Blob([new Uint8Array([1])], { type: 'application/octet-stream' });
    expect(attachmentCacheBlobMimeType(blob, 'image/png')).toBe('image/png');
  });

  it('rejects empty or implausibly small cache payloads', () => {
    expect(attachmentCacheBlobMeetsDeclaredSize(0, 10_000)).toBe(false);
    expect(attachmentCacheBlobMeetsDeclaredSize(32, 50_000)).toBe(false);
    expect(attachmentCacheBlobMeetsDeclaredSize(4_000, 50_000)).toBe(true);
  });

  it('re-types octet-stream video blobs for playback without arrayBuffer', async () => {
    const raw = new Blob([new Uint8Array([0, 0, 0, 24])], { type: 'application/octet-stream' });
    const typed = blobWithAttachmentMime(raw, 'video/mp4');
    expect(typed.type).toBe('video/mp4');
    expect(typed.size).toBe(raw.size);

    const fromCache = await displayableBlobFromCacheBytes(raw, 'video/mp4');
    expect(fromCache?.type).toBe('video/mp4');
  });

  it('requires full declared size for cached video playback', () => {
    expect(attachmentVideoCacheBlobIsComplete(50_000, 50_000)).toBe(true);
    expect(attachmentVideoCacheBlobIsComplete(49_999, 50_000)).toBe(false);
    expect(attachmentVideoCacheBlobIsComplete(4_000, 50_000)).toBe(false);
  });
});