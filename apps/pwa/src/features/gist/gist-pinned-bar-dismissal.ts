const STORAGE_PREFIX = 'gist-chat:pinned-bar-dismissed';

function storageKey(userId: string, conversationId: string) {
  return `${STORAGE_PREFIX}:${userId}:${conversationId}`;
}

export function readDismissedPinnedMessageId(
  userId: string,
  conversationId: string,
): string | null {
  return window.localStorage.getItem(storageKey(userId, conversationId));
}

export function dismissPinnedMessageBar(
  userId: string,
  conversationId: string,
  pinnedMessageId: string,
) {
  window.localStorage.setItem(storageKey(userId, conversationId), pinnedMessageId);
}