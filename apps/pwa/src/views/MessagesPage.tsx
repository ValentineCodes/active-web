'use client';

import { useMemo, useRef } from 'react';

import {
  MessageInboxListItem,
  MessageInboxListItemSkeleton,
} from '@/components/messages/MessageInboxListItem';
import { Screen } from '@/components/ui/Screen';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { readAppTabBarInset } from '@/components/ui/tab-bar-insets';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import {
  useConversationInbox,
  useConversationInboxUnreadCount,
} from '@/features/requests/conversation-inbox-api';
import { useElementScrollRestoration } from '@/lib/navigation/use-element-scroll-restoration';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';

export function MessagesPage() {
  const inbox = useConversationInbox();
  const unread = useConversationInboxUnreadCount();
  const inboxSkeleton = showQuerySkeleton(inbox);
  const paddingBottom = readAppTabBarInset(24);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollReady = inbox.isSuccess || inbox.isError;
  const onPersistScroll = useElementScrollRestoration('screen:messages', scrollRef, scrollReady);

  const unreadCount = unread.data ?? 0;
  const unreadLabel = useMemo(() => {
    if (unreadCount === 0) return 'No unread messages';
    if (unreadCount === 1) return '1 unread message';
    return `${unreadCount} unread messages`;
  }, [unreadCount]);

  const inboxEmpty = (inbox.isSuccess || inbox.isError) && (inbox.data?.length ?? 0) === 0;

  if (inbox.isError) {
    return (
      <Screen className="px-5 pt-4">
        <InlineError error={inbox.error} />
      </Screen>
    );
  }

  return (
    <Screen className="h-full min-h-0 overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-row items-center justify-between gap-3 px-5 pb-3 pt-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h1 className="text-2xl font-bold text-ink">Messages</h1>
            {inboxSkeleton ? (
              <SkeletonBlock className="mt-1 h-3 w-28 rounded-md" />
            ) : (
              <p className="text-xs text-muted">{unreadLabel}</p>
            )}
          </div>
        </div>

        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-y-auto pt-1"
          style={{ paddingBottom }}
          onScroll={onPersistScroll}
        >
          {inboxSkeleton ? (
            <>
              {Array.from({ length: 6 }, (_, index) => (
                <MessageInboxListItemSkeleton key={index} showTopDivider={index > 0} />
              ))}
            </>
          ) : inboxEmpty ? (
            <div className="flex min-h-full flex-col justify-center px-5">
              <EmptyState
                layout="list"
                icon="chatbubbles-outline"
                title="No conversations"
                message="Join a gist chat or connect on a request to start messaging."
                messageClassName="max-w-52 text-center text-sm"
              />
            </div>
          ) : (
            <>
              {inbox.data?.map((row, index) => (
                <MessageInboxListItem
                  key={row.conversationId}
                  row={row}
                  showTopDivider={index > 0}
                />
              ))}
            </>
          )}
        </div>
      </div>
    </Screen>
  );
}