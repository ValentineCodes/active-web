import { conversationQuoteExcerpt } from '@/features/requests/conversation-quote-excerpt';
import type { RequestMessage } from '@/features/requests/conversation-message-model';

export function quoteSnapshotForReplyParent(
  parent: RequestMessage | undefined | null,
): RequestMessage['quoteSnapshot'] {
  if (!parent) return null;
  return {
    sender_id: parent.senderId,
    body_excerpt: conversationQuoteExcerpt(parent).slice(0, 160),
    message_type: parent.messageType,
  };
}