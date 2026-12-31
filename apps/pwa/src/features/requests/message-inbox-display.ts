import type {
  ConversationInboxItem,
  MessageConversationKind,
} from '@/features/requests/conversation-inbox-api';
import { viewerFacingSystemMessageBody } from '@/features/requests/conversation-system-message-display';

export function messageInboxKindLabel(kind: MessageConversationKind): string {
  switch (kind) {
    case 'gist_group':
      return 'Gist';
    case 'project_group':
    case 'project_prehandshake':
      return 'Project';
    case 'request':
      return 'Request';
    default:
      return 'Chat';
  }
}

const INBOX_ATTACHMENT_ONLY_PREVIEW = 'Sent an attachment';

function isGroupInboxConversation(kind: MessageConversationKind): boolean {
  return kind === 'gist_group' || kind === 'project_group';
}

function inboxHasLatestMessage(row: ConversationInboxItem): boolean {
  return row.latestMessageAt != null || row.latestMessageSenderId != null;
}

function messageInboxSenderLabel(
  row: ConversationInboxItem,
  viewerUserId: string | null | undefined,
): string | null {
  if (!row.latestMessageSenderId) return null;
  if (viewerUserId && row.latestMessageSenderId === viewerUserId) return 'You';
  const name = row.latestMessageSenderDisplayName?.trim();
  if (name) return name;
  const isDirect = row.kind === 'request' || row.kind === 'project_prehandshake';
  if (isDirect && row.counterpartyDisplayName?.trim()) {
    return row.counterpartyDisplayName.trim();
  }
  return null;
}

export function messageInboxPreviewLine(
  row: ConversationInboxItem,
  viewerUserId: string | null | undefined,
): string {
  const trimmedBody = row.latestMessageBody?.trim();
  const rawBody = trimmedBody
    ? trimmedBody
    : inboxHasLatestMessage(row)
      ? INBOX_ATTACHMENT_ONLY_PREVIEW
      : null;
  if (!rawBody) {
    return 'No messages yet';
  }
  const body =
    row.kind === 'request'
      ? viewerFacingSystemMessageBody(
          { body: rawBody, metadata: null, senderId: row.latestMessageSenderId ?? '' },
          viewerUserId,
        )
      : rawBody;
  const sender = isGroupInboxConversation(row.kind)
    ? messageInboxSenderLabel(row, viewerUserId)
    : null;
  return sender ? `${sender}: ${body}` : body;
}