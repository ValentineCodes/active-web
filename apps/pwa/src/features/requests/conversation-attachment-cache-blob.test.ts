import { describe, expect, it } from 'vitest';

import {
  attachmentCacheBlobMeetsDeclaredSize,
  attachmentCacheBlobMimeType,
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
});