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

function messageInboxSenderLabel(
  row: ConversationInboxItem,
  viewerUserId: string | null | undefined,
): string | null {
  if (!row.latestMessageSenderId || !row.latestMessageBody?.trim()) return null;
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
  const body = row.latestMessageBody?.trim();
  if (!body) {
    return readOnlyPrefix ? `${readOnlyPrefix}No messages yet` : 'No messages yet';
  }
  const sender = messageInboxSenderLabel(row, viewerUserId);
  const text = sender ? `${sender}: ${body}` : body;
  return readOnlyPrefix ? `${readOnlyPrefix}${text}` : text;
}