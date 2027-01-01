'use client';

import { useCallback, useRef, useState } from 'react';

import Link from '@/components/AppLink';

import { GistGroupMessageAvatar } from '@/components/conversation/GistGroupMessageAvatar';
import { useGroupChatMessageLongPress } from '@/components/conversation/use-group-chat-message-long-press';
import { InboxChatActionsSheet } from '@/components/messages/InboxChatActionsSheet';
import { Avatar } from '@/components/ui/Avatar';
import { IonIcon } from '@/components/ui/IonIcon';
import { SkeletonCircle, SkeletonLine } from '@/components/ui/Skeleton';
import { ionIcons } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';
import { useUserId } from '@/features/auth/use-user-id';
import { formatInboxRelativeTime } from '@/features/notifications/presentation';
import {
  messageInboxKindLabel,
  messageInboxPreviewLine,
} from '@/features/requests/message-inbox-display';
import { useMutedConversationIds } from '@/features/requests/conversation-mute-api';
import { conversationHref } from '@/lib/conversation-navigation';
import type { ConversationInboxItem } from '@/features/requests/conversation-inbox-api';
import { cn } from '@/lib/cn';

export function MessageInboxListItem({
  row,
  showTopDivider = false,
}: {
  row: ConversationInboxItem;
  showTopDivider?: boolean;
}) {
  const userId = useUserId();
  const colors = useColors();
  const gistViewerBlocked = row.kind === 'gist_group' && row.viewerGistChatBlocked;
  const unread = !gistViewerBlocked && row.unreadCount > 0;
  const preview = messageInboxPreviewLine(
    gistViewerBlocked ? { ...row, messagingEnabled: true } : row,
    userId,
  );
  const kind = messageInboxKindLabel(row.kind);
  const muted = useMutedConversationIds().has(row.conversationId);
  const [actionsMounted, setActionsMounted] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const longPressedRef = useRef(false);
  const openActions = useCallback(() => {
    longPressedRef.current = true;
    setActionsMounted(true);
    setActionsOpen(true);
  }, []);
  const longPress = useGroupChatMessageLongPress(openActions, true);

  return (
    <>
    <div
      className="touch-pan-y select-none [-webkit-touch-callout:none]"
      {...longPress}
      onPointerDown={(event) => {
        longPressedRef.current = false;
        longPress.onPointerDown(event);
      }}
      // Lifting the finger after a long press must not also open the chat.
      onClickCapture={(event) => {
        if (!longPressedRef.current) return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
    <Link
      href={conversationHref(row.conversationId, '/messages')}
      draggable={false}
      className="flex w-full flex-row gap-3 px-5 active:opacity-80"
    >
      <span className="flex shrink-0 items-center py-3.5">
        {row.kind === 'gist_group' ? (
          <GistGroupMessageAvatar feel={row.gistFeel} />
        ) : (
          <Avatar
            path={row.counterpartyAvatarPath ?? row.thumbnailPath}
            name={row.counterpartyDisplayName ?? row.title}
            size="sm"
          />
        )}
      </span>

      <span
        className={cn(
          'flex min-w-0 flex-1 flex-row gap-2 py-3.5',
          showTopDivider && 'border-t border-hairline',
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-row items-center gap-2">
            <span className="flex min-w-0 flex-1 flex-row items-center gap-1">
              <span
                className={cn(
                  'min-w-0 truncate text-base text-ink',
                  unread ? 'font-bold' : 'font-semibold',
                )}
              >
                {row.title}
              </span>
              {muted ? (
                <span className="flex shrink-0" aria-label="Muted">
                  <IonIcon
                    icon={ionIcons['notifications-off-outline']}
                    size={14}
                    color={colors.muted}
                  />
                </span>
              ) : null}
            </span>
            <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-subtle">
              {kind}
            </span>
          </span>
          <span
            className={cn(
              'mt-0.5 block truncate text-sm text-muted',
              unread ? 'font-semibold text-ink' : 'font-normal',
            )}
          >
            {preview}
          </span>
        </span>

        <span className="flex shrink-0 flex-col items-end gap-1 self-center">
          {row.latestMessageAt ? (
            <span className="text-xs text-subtle">
              {formatInboxRelativeTime(row.latestMessageAt)}
            </span>
          ) : null}
          {gistViewerBlocked ? (
            <span
              className="flex h-6 w-6 items-center justify-center rounded-full bg-danger/15"
              aria-label="You are blocked from this group"
            >
              <IonIcon icon={ionIcons['ban-outline']} size={14} color={colors.danger} />
            </span>
          ) : unread ? (
            <span className="rounded-full bg-danger px-2 py-0.5 text-[10px] font-bold text-white">
              {row.unreadCount}
            </span>
          ) : null}
        </span>
      </span>
    </Link>
    </div>
    {actionsMounted ? (
      <InboxChatActionsSheet row={row} open={actionsOpen} onClose={() => setActionsOpen(false)} />
    ) : null}
    </>
  );
}

export function MessageInboxListItemSkeleton({ showTopDivider = false }: { showTopDivider?: boolean }) {
  return (
    <div className="flex w-full flex-row gap-3 px-5" aria-hidden>
      <div className="flex shrink-0 items-center py-3.5">
        <SkeletonCircle className="h-10 w-10" />
      </div>
      <div
        className={cn(
          'flex min-w-0 flex-1 flex-row gap-2 py-3.5',
          showTopDivider && 'border-t border-hairline',
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
          <div className="flex flex-row items-center gap-2">
            <SkeletonLine className="h-4 min-w-0 flex-1" />
            <SkeletonLine className="h-5 w-14 shrink-0 rounded-full" />
          </div>
          <SkeletonLine className="h-3 w-4/5" />
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <SkeletonLine className="h-3 w-10" />
          <SkeletonCircle className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}