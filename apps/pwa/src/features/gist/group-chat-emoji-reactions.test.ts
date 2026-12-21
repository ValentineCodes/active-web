import { describe, expect, it } from 'vitest';

import {
  gistEmojiReactionQueueIntentSatisfied,
  groupChatMessageReactionChips,
  groupChatMessageReactionsAfterEmojiToggle,
  groupChatQuickReactionStrip,
  groupChatViewerReactionEmoji,
} from '@/features/gist/group-chat-emoji-reactions';
import type { RequestMessage } from '@/features/requests/conversation-message-model';

const viewerId = 'viewer-1';

function message(reactions: RequestMessage['reactions']): RequestMessage {
  return {
    id: 'm1',
    senderId: 'other',
    messageType: 'text',
    body: 'hello',
    metadata: null,
    attachments: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    readAt: null,
    reactions,
  };
}

describe('group chat message emoji reactions', () => {
  it('overwrites a legacy like reaction with a different emoji', () => {
    const next = groupChatMessageReactionsAfterEmojiToggle(
      [{ user_id: viewerId, reaction: 'like' }],
      viewerId,
      '❤️',
    );
    expect(next).toEqual([{ user_id: viewerId, reaction: '❤️' }]);
    expect(groupChatViewerReactionEmoji(message(next), viewerId)).toBe('❤️');
  });

  it('removes a legacy like reaction when toggling thumbs up', () => {
    const next = groupChatMessageReactionsAfterEmojiToggle(
      [{ user_id: viewerId, reaction: 'like' }],
      viewerId,
      '👍',
    );
    expect(next).toEqual([]);
  });

  it('replaces the viewer reaction when toggling a different emoji', () => {
    const next = groupChatMessageReactionsAfterEmojiToggle(
      [
        { user_id: viewerId, reaction: '👍' },
        { user_id: 'other', reaction: '❤️' },
      ],
      viewerId,
      '😂',
    );
    expect(next).toEqual([
      { user_id: 'other', reaction: '❤️' },
      { user_id: viewerId, reaction: '😂' },
    ]);
  });

  it('removes the viewer reaction when toggling the same emoji', () => {
    const next = groupChatMessageReactionsAfterEmojiToggle(
      [{ user_id: viewerId, reaction: '👍' }],
      viewerId,
      '👍',
    );
    expect(next).toEqual([]);
  });

  it('counts at most one reaction row per user in chips', () => {
    const chips = groupChatMessageReactionChips(
      message([
        { user_id: viewerId, reaction: '👍' },
        { user_id: viewerId, reaction: '❤️' },
        { user_id: 'other', reaction: '❤️' },
      ]),
      viewerId,
    );
    expect(chips).toEqual([
      { emoji: '❤️', count: 2, viewerReacted: true },
    ]);
    expect(groupChatViewerReactionEmoji(message([]), viewerId)).toBeNull();
    expect(
      groupChatViewerReactionEmoji(
        message([
          { user_id: viewerId, reaction: '👍' },
          { user_id: viewerId, reaction: '❤️' },
        ]),
        viewerId,
      ),
    ).toBe('❤️');
  });

  it('lists all quick emojis with counts only when someone reacted', () => {
    const strip = groupChatQuickReactionStrip(
      message([
        { user_id: viewerId, reaction: '👍' },
        { user_id: 'other', reaction: '❤️' },
      ]),
      viewerId,
    );
    expect(strip).toHaveLength(6);
    const thumbsUp = strip.find((row) => row.emoji === '👍');
    const heart = strip.find((row) => row.emoji === '❤️');
    const laugh = strip.find((row) => row.emoji === '😂');
    expect(thumbsUp).toEqual({ emoji: '👍', count: 1, viewerReacted: true });
    expect(heart).toEqual({ emoji: '❤️', count: 1, viewerReacted: false });
    expect(laugh).toEqual({ emoji: '😂', count: 0, viewerReacted: false });
  });

  it('detects when server reactions already match the queued target emoji', () => {
    const reactions = [{ user_id: viewerId, reaction: '❤️' }];
    expect(gistEmojiReactionQueueIntentSatisfied(message(reactions), viewerId, '❤️')).toBe(
      true,
    );
    expect(gistEmojiReactionQueueIntentSatisfied(message(reactions), viewerId, null)).toBe(
      false,
    );
    expect(gistEmojiReactionQueueIntentSatisfied(message([]), viewerId, null)).toBe(true);
  });
});