import { describe, expect, it } from 'vitest';

import type { RequestMessageAttachment } from '@/features/requests/conversation-message-model';
import {
  hasOutgoingAttachmentSessionPreview,
  rememberOutgoingAttachmentLocalPreview,
  resolveAttachmentLocalPreviewUri,
} from '@/features/requests/conversation-outgoing-attachment-local-preview';

describe('outgoing attachment local preview', () => {
  const serverBacked: RequestMessageAttachment = {
    id: 'att-1',
    storagePath: 'user/chat/conv/msg/att-1-photo.jpg',
    fileName: 'photo.jpg',
    mimeType: 'image/jpeg',
    fileSize: 100,
    attachmentType: 'image',
    createdAt: '2026-01-01T00:00:00.000Z',
    localPreviewUri: 'blob:https://app.example/stale-composer-preview',
  };

  it('does not treat stale attachment.localPreviewUri as session preview when storagePath is set', () => {
    expect(resolveAttachmentLocalPreviewUri(serverBacked)).toBeUndefined();
    expect(hasOutgoingAttachmentSessionPreview(serverBacked)).toBe(false);
  });

  it('uses session map for server-backed paths after rememberOutgoingAttachmentLocalPreview', () => {
    const live = 'blob:https://app.example/live';
    rememberOutgoingAttachmentLocalPreview(serverBacked, live);
    expect(resolveAttachmentLocalPreviewUri(serverBacked)).toBe(live);
    expect(hasOutgoingAttachmentSessionPreview(serverBacked)).toBe(true);
  });
});