import * as Clipboard from 'expo-clipboard';

import { conversationMessageCopyText } from '@/features/requests/conversation-message-copy-text';
import type { RequestMessage } from '@/features/requests/conversation-message-model';

export type CopyConversationMessageResult = 'copied' | 'empty' | 'failed';

export async function copyConversationMessageToClipboard(
  message: RequestMessage,
): Promise<CopyConversationMessageResult> {
  const text = conversationMessageCopyText(message);
  if (!text.trim()) return 'empty';
  try {
    await Clipboard.setStringAsync(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}