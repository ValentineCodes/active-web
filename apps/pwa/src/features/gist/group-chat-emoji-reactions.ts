import type { RequestMessage } from '@/features/requests/conversation-message-model';

export const GROUP_CHAT_QUICK_REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '👎'] as const;

export type GroupChatQuickReactionEmoji = (typeof GROUP_CHAT_QUICK_REACTION_EMOJIS)[number];

function reactionRowEmoji(reaction: string): string {
  if (reaction === 'like') return '👍';
  if (reaction === 'dislike') return '👎';
  return reaction;
}

export type GroupChatReactionChip = { emoji: string; count: number; viewerReacted: boolean };

export function groupChatMessageReactionChips(
  message: RequestMessage,
  viewerUserId?: string | null,
): GroupChatReactionChip[] {
  const counts = new Map<string, number>();
  const viewerEmojis = new Set<string>();

  for (const row of message.reactions ?? []) {
    const emoji = reactionRowEmoji(row.reaction);
    counts.set(emoji, (counts.get(emoji) ?? 0) + 1);
    if (viewerUserId && row.user_id === viewerUserId) {
      viewerEmojis.add(emoji);
    }
  }

  return [...counts.entries()]
    .filter(([, count]) => count > 0)
    .map(([emoji, count]) => ({
      emoji,
      count,
      viewerReacted: viewerEmojis.has(emoji),
    }));
}