import { gistQuoteExcerpt } from '@/features/gist/gist-group-chat-api';
import {
  messageHasAttachments,
  type RequestMessage,
} from '@/features/requests/conversation-message-model';
import {
  formatSharedLocationMessageBody,
  parseSharedLocationMessageBody,
} from '@/features/requests/conversation-shared-location';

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
  if (body) {
    const position = parseSharedLocationMessageBody(body);
    if (position) return formatSharedLocationMessageBody(position);
    return body;
  }

  const quoteExcerpt = message.quoteSnapshot?.body_excerpt?.trim();
  if (quoteExcerpt) return quoteExcerpt;

  const attachmentLabel = attachmentCopyLabel(message);
  if (attachmentLabel) return attachmentLabel;

  return gistQuoteExcerpt(message);
}