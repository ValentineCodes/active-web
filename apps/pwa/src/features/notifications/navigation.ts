import { messageThreadHref } from '@/lib/conversation-navigation';

const PROJECT_VOTE_LEGACY_PATH =
  /^\/project\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/vote\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/?$/i;

const GIST_GROUP_CHAT_INBOX_TYPES = new Set([
  'gist_chat_member_blocked',
  'gist_chat_member_unblocked',
]);

function projectDecisionsTabHref(projectId: string) {
  return `/project/${projectId}?tab=decisions`;
}

/** Gist group block/unblock notifications: open the thread (metadata from inbox or push). */
export function resolveGistGroupChatInboxHref(
  type: string,
  metadata: Record<string, unknown> | null | undefined,
): string | null {
  const isBlockedNotification =
    type === 'gist_chat_member_blocked' || metadata?.kind === 'gist_chat_blocked';
  const isUnblockNotification =
    type === 'gist_chat_member_unblocked' || metadata?.kind === 'gist_chat_unblocked';

  if (!GIST_GROUP_CHAT_INBOX_TYPES.has(type) && !isBlockedNotification && !isUnblockNotification) {
    return null;
  }

  const conversationId = metadata?.conversation_id;
  if (typeof conversationId !== 'string' || conversationId.length === 0) {
    return null;
  }

  const gistId = metadata?.gist_id;
  const returnTo =
    typeof gistId === 'string' && gistId.length > 0 ? `/gist/${gistId}` : '/messages';
  const href = messageThreadHref(conversationId, returnTo);
  return isBlockedNotification ? `${href}&gistMemberBlocked=1` : href;
}

/** Map inbox / push URLs to in-app routes (legacy vote screen → Decisions tab). */
export function resolveNotificationInboxHref(
  url: string | null | undefined,
  options?: {
    type?: string | null;
    metadata?: Record<string, unknown> | null;
  },
): string | null {
  const trimmed = url?.trim();
  if (trimmed) {
    const pathOnly = trimmed.split('?')[0] ?? trimmed;
    const legacyVote = PROJECT_VOTE_LEGACY_PATH.exec(pathOnly);
    if (legacyVote) {
      return projectDecisionsTabHref(legacyVote[1]!);
    }
    if (pathOnly.startsWith('/project/') && trimmed.includes('tab=decisions')) {
      return trimmed;
    }
    return trimmed;
  }

  const type = options?.type ?? '';
  if (
    type === 'project_vote_requested' ||
    type === 'project_vote_passed' ||
    type === 'project_vote_failed'
  ) {
    const projectId = options?.metadata?.project_id;
    if (typeof projectId === 'string' && projectId.length > 0) {
      return projectDecisionsTabHref(projectId);
    }
  }

  return null;
}