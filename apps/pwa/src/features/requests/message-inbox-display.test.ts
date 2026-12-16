import { describe, expect, it } from 'vitest';

import type { ConversationInboxItem } from '@/features/requests/conversation-inbox-api';
import { messageInboxPreviewLine } from '@/features/requests/message-inbox-display';

const baseRow: ConversationInboxItem = {
  conversationId: '00000000-0000-4000-8000-000000000001',
  kind: 'gist_group',
  contextId: '00000000-0000-4000-8000-000000000002',
  title: 'Gist chat',
  thumbnailPath: null,
  counterpartyDisplayName: 'Gist chat',
  counterpartyAvatarPath: null,
  counterpartyAvatarCapturedInApp: false,
  counterpartyIdentityVerified: false,
  latestMessageBody: null,
  latestMessageAt: null,
  latestMessageSenderId: null,
  latestMessageSenderDisplayName: null,
  unreadCount: 0,
  messagingEnabled: true,
  updatedAt: '2026-01-01T00:00:00.000Z',
  gistFeel: 'info',
  viewerGistChatBlocked: false,
};

describe('messageInboxPreviewLine', () => {
  it('shows empty state when there is no latest message activity', () => {
    expect(messageInboxPreviewLine(baseRow, 'viewer-id')).toBe('No messages yet');
  });

  it('shows attachment placeholder when the latest message has no body text', () => {
    const row: ConversationInboxItem = {
      ...baseRow,
      latestMessageBody: '',
      latestMessageAt: '2026-01-02T00:00:00.000Z',
      latestMessageSenderId: 'viewer-id',
      latestMessageSenderDisplayName: 'You',
    };
    expect(messageInboxPreviewLine(row, 'viewer-id')).toBe('You: Sent an attachment');
  });

  it('prefixes group chats with the sender name', () => {
    const row: ConversationInboxItem = {
      ...baseRow,
      messagingEnabled: false,
      latestMessageBody: 'Hello',
      latestMessageAt: '2026-01-02T00:00:00.000Z',
      latestMessageSenderId: 'other-id',
      latestMessageSenderDisplayName: 'Ada',
    };
    expect(messageInboxPreviewLine(row, 'viewer-id')).toBe('Ada: Hello');
  });

  it('omits sender prefix for direct request and pre-handshake chats', () => {
    const row: ConversationInboxItem = {
      ...baseRow,
      kind: 'request',
      title: 'Fix my sink',
      latestMessageBody: 'On my way',
      latestMessageAt: '2026-01-02T00:00:00.000Z',
      latestMessageSenderId: 'other-id',
      latestMessageSenderDisplayName: 'Ada',
    };
    expect(messageInboxPreviewLine(row, 'viewer-id')).toBe('On my way');
  });
});