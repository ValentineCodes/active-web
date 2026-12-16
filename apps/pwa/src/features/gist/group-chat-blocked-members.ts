/** Owner-removed members: hides their messages in this thread for all viewers (client + remove_gist_chat_member). */
const storageKey = (conversationId: string) => `group-chat-blocked-members:${conversationId}`;

export const GROUP_CHAT_BLOCKED_MEMBER_MESSAGE_PLACEHOLDER = 'This user has been blocked';

export function isGistGroupChatBlockedSender(
  senderId: string | null | undefined,
  blockedMemberIds: ReadonlySet<string>,
): boolean {
  return Boolean(senderId && blockedMemberIds.has(senderId));
}

export function readGroupChatBlockedMemberIds(conversationId: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(storageKey(conversationId));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

export function blockGroupChatMemberLocally(conversationId: string, memberUserId: string): Set<string> {
  const next = readGroupChatBlockedMemberIds(conversationId);
  next.add(memberUserId);
  window.localStorage.setItem(storageKey(conversationId), JSON.stringify([...next]));
  return next;
}

export function unblockGroupChatMemberLocally(
  conversationId: string,
  memberUserId: string,
): Set<string> {
  const next = readGroupChatBlockedMemberIds(conversationId);
  next.delete(memberUserId);
  window.localStorage.setItem(storageKey(conversationId), JSON.stringify([...next]));
  return next;
}