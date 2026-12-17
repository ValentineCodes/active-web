'use client';

import { Avatar } from '@/components/ui/Avatar';
import { VaulSheet } from '@/components/ui/VaulSheet';
import {
  groupChatMessageReactionChips,
  groupChatMessageReactorRows,
  type GroupChatReactionChip,
} from '@/features/gist/group-chat-emoji-reactions';
import type { RequestMessage } from '@/features/requests/conversation-message-model';
import { cn } from '@/lib/cn';

function ReactionSummaryStrip({
  chips,
  onToggleEmoji,
}: {
  chips: GroupChatReactionChip[];
  onToggleEmoji?: (emoji: string) => void;
}) {
  if (chips.length === 0) return null;

  return (
    <div className="mb-4 flex flex-row flex-wrap items-center gap-2">
      {chips.map((chip) => (
        <button
          key={chip.emoji}
          type="button"
          disabled={!onToggleEmoji}
          aria-label={`Toggle ${chip.emoji} reaction`}
          onClick={() => onToggleEmoji?.(chip.emoji)}
          className="inline-flex items-center gap-1 rounded-full border border-hairline/70 bg-surface px-2.5 py-1 text-sm active:opacity-80"
        >
          <span aria-hidden>{chip.emoji}</span>
          {chip.count > 1 ? (
            <span className="text-xs tabular-nums text-muted">{chip.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function GroupChatMessageReactionsSheet({
  open,
  message,
  viewerUserId,
  displayNameByUserId,
  avatarPathByUserId,
  onClose,
  onRemoveViewerReaction,
  onToggleEmojiReaction,
}: {
  open: boolean;
  message: RequestMessage | null;
  viewerUserId?: string | null;
  displayNameByUserId: ReadonlyMap<string, string>;
  avatarPathByUserId: ReadonlyMap<string, string | null>;
  onClose: () => void;
  onRemoveViewerReaction: (emoji: string) => void;
  onToggleEmojiReaction?: (emoji: string) => void;
}) {
  if (!message) return null;

  const total = message.reactions?.length ?? 0;
  const title = total === 1 ? '1 Reaction' : `${total} Reactions`;
  const summaryChips = groupChatMessageReactionChips(message, viewerUserId);
  const reactors = groupChatMessageReactorRows(
    message,
    viewerUserId,
    displayNameByUserId,
    avatarPathByUserId,
  );
  const orderedReactors = [
    ...reactors.filter((row) => row.isViewer),
    ...reactors.filter((row) => !row.isViewer),
  ];

  return (
    <VaulSheet open={open} onClose={onClose} contentClassName="px-5 py-4">
      <h2 className="mb-4 text-base font-semibold text-ink">{title}</h2>
      <ReactionSummaryStrip chips={summaryChips} onToggleEmoji={onToggleEmojiReaction} />
      <ul className="flex flex-col">
        {orderedReactors.map((row) => {
          const rowContent = (
            <>
              <Avatar path={row.avatarPath} name={row.displayName} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-semibold text-ink">{row.displayName}</p>
                {row.isViewer ? (
                  <p className="mt-0.5 text-sm text-muted">Tap to remove</p>
                ) : null}
              </div>
              <span className="shrink-0 text-xl leading-none" aria-hidden>
                {row.emoji}
              </span>
            </>
          );

          return (
            <li key={`${row.userId}-${row.emoji}`}>
              {row.isViewer ? (
                <button
                  type="button"
                  aria-label="Remove your reaction"
                  onClick={() => onRemoveViewerReaction(row.emoji)}
                  className={cn(
                    'flex w-full flex-row items-center gap-3 py-3 text-left active:opacity-80',
                  )}
                >
                  {rowContent}
                </button>
              ) : (
                <div className="flex flex-row items-center gap-3 py-3">{rowContent}</div>
              )}
            </li>
          );
        })}
      </ul>
    </VaulSheet>
  );
}