const storageKey = (userId: string, conversationId: string) =>
  `group-chat-local-hidden:${userId}:${conversationId}`;

function readSet(userId: string, conversationId: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(storageKey(userId, conversationId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

function writeSet(userId: string, conversationId: string, ids: Set<string>) {
  window.localStorage.setItem(storageKey(userId, conversationId), JSON.stringify([...ids]));
}

export function readLocallyHiddenGroupChatMessageIds(
  userId: string,
  conversationId: string,
): Set<string> {
  return readSet(userId, conversationId);
}

export function hideGroupChatMessageLocally(
  userId: string,
  conversationId: string,
  messageId: string,
): Set<string> {
  const next = readSet(userId, conversationId);
  next.add(messageId);
  writeSet(userId, conversationId, next);
  return next;
}