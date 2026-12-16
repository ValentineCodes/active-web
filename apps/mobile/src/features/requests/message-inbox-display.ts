import type {
  ConversationInboxItem,
  MessageConversationKind,
} from '@/features/requests/conversation-inbox-api';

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
  const readOnlyPrefix = !row.messagingEnabled ? 'Read-only · ' : '';
  const trimmedBody = row.latestMessageBody?.trim();
  const body = trimmedBody
    ? trimmedBody
    : inboxHasLatestMessage(row)
      ? INBOX_ATTACHMENT_ONLY_PREVIEW
      : null;
  if (!body) {
    return readOnlyPrefix ? `${readOnlyPrefix}No messages yet` : 'No messages yet';
  }
  const sender = messageInboxSenderLabel(row, viewerUserId);
  const text = sender ? `${sender}: ${body}` : body;
  return readOnlyPrefix ? `${readOnlyPrefix}${text}` : text;
}