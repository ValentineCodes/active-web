import { gistQuoteExcerpt } from '@/features/gist/gist-group-chat-api';
import type { RequestMessage } from '@/features/requests/conversation-message-model';

export function quoteSnapshotForReplyParent(
  parent: RequestMessage | undefined | null,
): RequestMessage['quoteSnapshot'] {
  if (!parent) return null;
  return {
    sender_id: parent.senderId,
    body_excerpt: gistQuoteExcerpt(parent).slice(0, 160),
    message_type: parent.messageType,
  };
}