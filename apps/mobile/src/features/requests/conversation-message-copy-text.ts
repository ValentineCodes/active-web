import { conversationQuoteExcerpt } from '@/features/requests/conversation-quote-excerpt';
import {
  messageHasAttachments,
  type RequestMessage,
} from '@/features/requests/conversation-message-model';

function attachmentCopyLabel(message: RequestMessage): string | null {
  if (!messageHasAttachments(message)) return null;
  for (const attachment of message.attachments) {
    const name = attachment.fileName?.trim();
    if (name) return name;
  }
  return 'Attachment';
}

export function conversationMessageCopyText(message: RequestMessage): string {
  const body = message.body.trim();
  if (body) return body;

  const quoteExcerpt = message.quoteSnapshot?.body_excerpt?.trim();
  if (quoteExcerpt) return quoteExcerpt;

  const attachmentLabel = attachmentCopyLabel(message);
  if (attachmentLabel) return attachmentLabel;

  return conversationQuoteExcerpt(message);
}