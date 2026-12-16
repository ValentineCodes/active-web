import type { RequestMessage } from '@/features/requests/conversation-message-model';

export function conversationQuoteExcerpt(message: RequestMessage): string {
  const snap = message.quoteSnapshot;
  if (snap?.body_excerpt?.trim()) return snap.body_excerpt.trim();
  if (message.body.trim()) return message.body.trim();
  return 'Message';
}