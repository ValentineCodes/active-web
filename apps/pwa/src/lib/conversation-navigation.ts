/** Safe in-app return target from `?returnTo=` on conversation routes. */
export function parseConversationReturnTo(value: string | null): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return null;
  return value;
}

/** Opening a thread from request/project detail should restore inbox visibility. */
export function returnToRestoresMessageConversationInbox(returnTo: string | null): boolean {
  if (!returnTo) return false;
  return returnTo.startsWith('/request/') || returnTo.startsWith('/project/');
}

export function parseGistMemberBlockedNavigation(value: string | null): boolean {
  return value === '1' || value === 'true';
}

export const GIST_GROUP_CHAT_VIEWER_REMOVED_MESSAGE = "you've been blocked";

export const GIST_GROUP_CHAT_CLOSED_MESSAGE = 'this chat is closed';

/** Same closed copy as gist group chats (request pre-handshake close). */
export const REQUEST_CHAT_CLOSED_MESSAGE = GIST_GROUP_CHAT_CLOSED_MESSAGE;

export function messageThreadHref(
  conversationId: string,
  returnTo: string,
  /** Open the thread scrolled to this message. */
  messageId?: string,
): string {
  const params = new URLSearchParams({ returnTo });
  if (messageId) params.set('message', messageId);
  return `/messages/${conversationId}?${params.toString()}`;
}

/** @deprecated Prefer `messageThreadHref`. */
export const conversationHref = messageThreadHref;

/** Pop the thread without stacking duplicate history entries (avoids back loops). */
export function leaveMessageThread(
  router: { replace: (href: string) => void; back: () => void },
  returnTo: string | null,
) {
  if (returnTo) {
    router.replace(returnTo);
    return;
  }
  router.back();
}