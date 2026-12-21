'use client';

import { Avatar } from '@/components/ui/Avatar';
import { VaulSheet } from '@/components/ui/VaulSheet';
import {
  groupChatMessageReactorRows,
  groupChatQuickReactionStrip,
} from '@/features/gist/group-chat-emoji-reactions';
import type { RequestMessage } from '@/features/requests/conversation-message-model';
import { cn } from '@/lib/cn';

function ReactionQuickStrip({
  items,
  onToggleEmoji,
}: {
  items: ReturnType<typeof groupChatQuickReactionStrip>;
  onToggleEmoji?: (emoji: string) => void;
}) {
  return (
    <div
      className="mb-4 flex flex-row flex-wrap items-center justify-between gap-1"
      role="group"
      aria-label="React to message"
    >
      {items.map((item) => (
        <button
          key={item.emoji}
          type="button"
          disabled={!onToggleEmoji}
          aria-label={`React with ${item.emoji}`}
          aria-pressed={item.viewerReacted}
          onClick={() => onToggleEmoji?.(item.emoji)}
          className={cn(
            'flex h-11 min-w-11 flex-col items-center justify-center rounded-full px-1 text-2xl active:bg-surface',
            item.viewerReacted && 'bg-surface ring-1 ring-hairline',
          )}
        >
          <span aria-hidden>{item.emoji}</span>
          {item.count > 0 ? (
            <span className="text-xs font-medium tabular-nums leading-none text-muted">{item.count}</span>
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

  const reactors = groupChatMessageReactorRows(
    message,
    viewerUserId,
    displayNameByUserId,
    avatarPathByUserId,
  );
  const total = reactors.length;
  const title =
    total === 0 ? 'Reactions' : total === 1 ? '1 Reaction' : `${total} Reactions`;
  const quickStrip = groupChatQuickReactionStrip(message, viewerUserId);
  const orderedReactors = [
    ...reactors.filter((row) => row.isViewer),
    ...reactors.filter((row) => !row.isViewer),
  ];

  return (
    <VaulSheet open={open} onClose={onClose} contentClassName="px-5 py-4">
      <h2 className="mb-4 text-base font-semibold text-ink">{title}</h2>
      <ReactionQuickStrip items={quickStrip} onToggleEmoji={onToggleEmojiReaction} />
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