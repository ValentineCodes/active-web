import { conversationMessageCopyText } from '@/features/requests/conversation-message-copy-text';
import type { RequestMessage } from '@/features/requests/conversation-message-model';
import { copyTextToClipboard } from '@/lib/copy-to-clipboard';

export type CopyConversationMessageResult = 'copied' | 'empty' | 'failed';

export async function copyConversationMessageToClipboard(
  message: RequestMessage,
): Promise<CopyConversationMessageResult> {
  const text = conversationMessageCopyText(message);
  if (!text.trim()) return 'empty';
  // Sync path must run before any await (sheet menu taps); copyTextToClipboard does that.
  const copied = await copyTextToClipboard(text);
  return copied ? 'copied' : 'failed';
}