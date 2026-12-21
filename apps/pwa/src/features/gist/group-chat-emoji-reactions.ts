import type {
  GistMessageReactionRow,
  RequestMessage,
} from '@/features/requests/conversation-message-model';

export const GROUP_CHAT_QUICK_REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '👎'] as const;

export type GroupChatQuickReactionEmoji = (typeof GROUP_CHAT_QUICK_REACTION_EMOJIS)[number];

export function groupChatReactionRowEmoji(reaction: string): string {
  if (reaction === 'like') return '👍';
  if (reaction === 'dislike') return '👎';
  return reaction;
}

export type GroupChatReactionChip = { emoji: string; count: number; viewerReacted: boolean };

function groupChatMessageReactionsOnePerUser(
  reactions: GistMessageReactionRow[] | undefined,
): GistMessageReactionRow[] {
  const byUserId = new Map<string, GistMessageReactionRow>();
  for (const row of reactions ?? []) {
    // Reactions are ordered by created_at; last row per user is the current reaction.
    byUserId.set(row.user_id, row);
  }
  return [...byUserId.values()];
}

export function groupChatViewerReactionEmoji(
  message: Pick<RequestMessage, 'reactions'>,
  viewerUserId: string | null | undefined,
): string | null {
  if (!viewerUserId) return null;
  for (const row of groupChatMessageReactionsOnePerUser(message.reactions)) {
    if (row.user_id === viewerUserId) {
      return groupChatReactionRowEmoji(row.reaction);
    }
  }
  return null;
}

/** Apply a Realtime reaction row (insert/update/delete) onto cached message reactions. */
export function groupChatMessageReactionsAfterServerEmojiRow(
  reactions: GistMessageReactionRow[] | undefined,
  userId: string,
  emoji: string | null,
): GistMessageReactionRow[] {
  const withoutViewer = groupChatMessageReactionsOnePerUser(reactions).filter(
    (row) => row.user_id !== userId,
  );
  if (emoji === null || emoji === '') {
    return withoutViewer;
  }
  return [...withoutViewer, { user_id: userId, reaction: groupChatReactionRowEmoji(emoji) }];
}

/** Server/cache already matches the queued target viewer emoji — safe to drop replay. */
export function gistEmojiReactionQueueIntentSatisfied(
  message: Pick<RequestMessage, 'reactions'>,
  viewerUserId: string,
  targetViewerEmoji: string | null,
): boolean {
  return groupChatViewerReactionEmoji(message, viewerUserId) === targetViewerEmoji;
}

/** Toggle/replace: same emoji removes; different emoji replaces the viewer's prior reaction. */
export function groupChatMessageReactionsAfterEmojiToggle(
  reactions: GistMessageReactionRow[] | undefined,
  viewerUserId: string,
  emoji: string,
): GistMessageReactionRow[] {
  const normalizedEmoji = groupChatReactionRowEmoji(emoji.trim());
  const currentViewerEmoji = groupChatViewerReactionEmoji({ reactions }, viewerUserId);
  const withoutViewer = groupChatMessageReactionsOnePerUser(reactions).filter(
    (row) => row.user_id !== viewerUserId,
  );
  if (currentViewerEmoji !== null && currentViewerEmoji === normalizedEmoji) {
    return withoutViewer;
  }
  return [...withoutViewer, { user_id: viewerUserId, reaction: normalizedEmoji }];
}

export type GroupChatQuickReactionStripItem = {
  emoji: GroupChatQuickReactionEmoji;
  count: number;
  viewerReacted: boolean;
};

export function groupChatQuickReactionStrip(
  message: RequestMessage,
  viewerUserId?: string | null,
): GroupChatQuickReactionStripItem[] {
  const chips = groupChatMessageReactionChips(message, viewerUserId);
  const byEmoji = new Map(chips.map((chip) => [chip.emoji, chip]));
  return GROUP_CHAT_QUICK_REACTION_EMOJIS.map((emoji) => {
    const chip = byEmoji.get(emoji);
    return {
      emoji,
      count: chip?.count ?? 0,
      viewerReacted: chip?.viewerReacted ?? false,
    };
  });
}

export function groupChatMessageReactionChips(
  message: RequestMessage,
  viewerUserId?: string | null,
): GroupChatReactionChip[] {
  const counts = new Map<string, number>();
  let viewerEmoji: string | null = null;

  for (const row of groupChatMessageReactionsOnePerUser(message.reactions)) {
    const emoji = groupChatReactionRowEmoji(row.reaction);
    counts.set(emoji, (counts.get(emoji) ?? 0) + 1);
    if (viewerUserId && row.user_id === viewerUserId) {
      viewerEmoji = emoji;
    }
  }

  return [...counts.entries()]
    .filter(([, count]) => count > 0)
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .map(([emoji, count]) => ({
      emoji,
      count,
      viewerReacted: viewerEmoji === emoji,
    }));
}

export type GroupChatMessageReactorRow = {
  userId: string;
  displayName: string;
  avatarPath: string | null;
  emoji: string;
  isViewer: boolean;
};

export function groupChatMessageReactorRows(
  message: RequestMessage,
  viewerUserId: string | null | undefined,
  displayNameByUserId: ReadonlyMap<string, string>,
  avatarPathByUserId: ReadonlyMap<string, string | null>,
): GroupChatMessageReactorRow[] {
  const rows: GroupChatMessageReactorRow[] = [];
  for (const reaction of groupChatMessageReactionsOnePerUser(message.reactions)) {
    const isViewer = Boolean(viewerUserId && reaction.user_id === viewerUserId);
    const displayName = isViewer
      ? 'You'
      : displayNameByUserId.get(reaction.user_id)?.trim() || 'Member';
    rows.push({
      userId: reaction.user_id,
      displayName,
      avatarPath: avatarPathByUserId.get(reaction.user_id) ?? null,
      emoji: groupChatReactionRowEmoji(reaction.reaction),
      isViewer,
    });
  }
  return rows;
}