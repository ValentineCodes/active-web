'use client';

import type { ReactNode } from 'react';

import type { GroupChatReactionChip } from '@/features/gist/group-chat-emoji-reactions';
import { cn } from '@/lib/cn';

export const GROUP_CHAT_IN_BUBBLE_REACTION_CHIPS_ENABLED = true;

export function GroupChatBubbleEdgeReactionChips(_props: {
  chips?: GroupChatReactionChip[];
  isGroupChat: boolean;
  onToggleEmoji?: (emoji: string) => void;
}) {
  if (!GROUP_CHAT_IN_BUBBLE_REACTION_CHIPS_ENABLED) return null;
  const { chips, isGroupChat, onToggleEmoji } = _props;
  if (!isGroupChat || !chips?.length) return null;

  return <GroupChatMessageReactionChips chips={chips} onToggleEmoji={onToggleEmoji} />;
}

/** Bottom in-bubble row: reaction pills on the left, optional timestamp on the right. */
export function GroupChatBubbleBottomReactionRow({
  chips,
  isGroupChat,
  onToggleEmoji,
  timestamp,
}: {
  chips?: GroupChatReactionChip[];
  isGroupChat: boolean;
  onToggleEmoji?: (emoji: string) => void;
  timestamp?: ReactNode;
}) {
  const showChips = isGroupChat && (chips?.length ?? 0) > 0;
  if (!showChips) return timestamp ?? null;
  if (!timestamp) {
    return (
      <div className="mt-0.5 w-full min-w-0">
        <GroupChatBubbleEdgeReactionChips
          chips={chips}
          isGroupChat={isGroupChat}
          onToggleEmoji={onToggleEmoji}
        />
      </div>
    );
  }

  return (
    <div className="mt-0.5 flex w-full min-w-0 flex-row items-end justify-between gap-1">
      <GroupChatBubbleEdgeReactionChips
        chips={chips}
        isGroupChat={isGroupChat}
        onToggleEmoji={onToggleEmoji}
      />
      <span className="shrink-0">{timestamp}</span>
    </div>
  );
}

export function GroupChatMessageReactionChips({
  chips,
  className,
  onToggleEmoji,
}: {
  chips: GroupChatReactionChip[];
  className?: string;
  onToggleEmoji?: (emoji: string) => void;
}) {
  if (chips.length === 0) return null;

  return (
    <div
      role="group"
      className={cn('flex w-max max-w-full flex-row flex-wrap items-center gap-1', className)}
    >
      {chips.map((chip) => (
        <button
          key={chip.emoji}
          type="button"
          disabled={!onToggleEmoji}
          aria-pressed={chip.viewerReacted}
          aria-label={
            chip.viewerReacted ? `Remove ${chip.emoji} reaction` : `Add ${chip.emoji} reaction`
          }
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onToggleEmoji?.(chip.emoji);
          }}
          className={cn(
            'inline-flex items-center gap-0.5 rounded-full border border-hairline/70 bg-elevated/50 p-1.5 text-xs text-ink shadow-sm backdrop-blur-sm active:opacity-80',
            chip.viewerReacted && 'font-semibold',
          )}
        >
          <span aria-hidden>{chip.emoji}</span>
          {chip.count >= 2 ? (
            <span className="text-[10px] leading-none tabular-nums text-muted">{chip.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}