import { describe, expect, it } from 'vitest';

import { conversationMessageCopyText } from '@/features/requests/conversation-message-copy-text';
import type { RequestMessage } from '@/features/requests/conversation-message-model';

function textMessage(body: string, extra: Partial<RequestMessage> = {}): RequestMessage {
  return {
    id: 'm1',
    senderId: 'u1',
    messageType: 'text',
    body,
    metadata: null,
    attachments: [],
    createdAt: '2026-01-01T10:00:00.000Z',
    readAt: null,
    ...extra,
  };
}

describe('conversationMessageCopyText', () => {
  it('returns trimmed body for text messages', () => {
    expect(conversationMessageCopyText(textMessage('  hello  '))).toBe('hello');
  });

  it('returns attachment file name when body is empty', () => {
    expect(
      conversationMessageCopyText(
        textMessage('', {
          attachments: [
            {
              id: 'a1',
              attachmentType: 'image',
              mimeType: 'image/jpeg',
              fileName: 'x.jpg',
              storagePath: 'path/x.jpg',
              fileSize: 1024,
              createdAt: '2026-01-01T10:00:00.000Z',
            },
          ],
        }),
      ),
    ).toBe('x.jpg');
  });

  it('returns quoted excerpt when reply body is empty but snapshot exists', () => {
    expect(
      conversationMessageCopyText(
        textMessage('', {
          replyToMessageId: 'parent',
          quoteSnapshot: { body_excerpt: 'Original note', sender_id: 'u2' },
        }),
      ),
    ).toBe('Original note');
  });
});