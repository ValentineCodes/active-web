import { describe, expect, it } from 'vitest';

import { assertConversationAttachmentMime } from '@/features/requests/conversation-attachment-policy';
import { resolveConversationAttachmentKindFromPick } from '@/features/requests/conversation-media';

describe('conversation attachment kind from pick', () => {
  it('infers image/video from browse picks instead of treating them as documents', () => {
    expect(
      resolveConversationAttachmentKindFromPick(
        { uri: 'blob:x', mimeType: 'image/heic', name: 'photo.heic', fileSize: 1 },
        'file',
      ),
    ).toBe('image');
    expect(
      resolveConversationAttachmentKindFromPick(
        { uri: 'blob:x', mimeType: 'video/quicktime', name: 'clip.mov', fileSize: 1 },
        'file',
      ),
    ).toBe('video');
  });

  it('allows MIME whitelist kind when kindHint is file (browse picker)', () => {
    expect(assertConversationAttachmentMime('image/jpeg', 'file')).toBe('image');
    expect(assertConversationAttachmentMime('video/mp4', 'file')).toBe('video');
  });
});