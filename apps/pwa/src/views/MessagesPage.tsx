'use client';

import { useMemo, useRef, useState, type UIEvent } from 'react';

import {
  MessageInboxListItem,
  MessageInboxListItemSkeleton,
} from '@/components/messages/MessageInboxListItem';
import { Screen } from '@/components/ui/Screen';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { readAppTabBarInset } from '@/components/ui/tab-bar-insets';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import {
  useConversationInbox,
  useConversationInboxUnreadCount,
} from '@/features/requests/conversation-inbox-api';
import { nextHomeHeaderCollapsed } from '@/features/home/home-feed-scroll-chrome';
import { useElementScrollRestoration } from '@/lib/navigation/use-element-scroll-restoration';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';
import { useColors } from '@/theme/ThemeProvider';

let keptMessageSearchQuery = '';

export function MessagesPage() {
  const inbox = useConversationInbox();
  const unread = useConversationInboxUnreadCount();
  const colors = useColors();
  const [query, setQueryState] = useState(keptMessageSearchQuery);
  const [searchCollapsed, setSearchCollapsed] = useState(false);
  const lastScrollTopRef = useRef(0);
  const previousMaxScrollTopRef = useRef(0);
  const lastDownwardAtRef = useRef(0);
  const revealConfirmationRef = useRef(0);
  const inboxSkeleton = showQuerySkeleton(inbox);
  const paddingBottom = readAppTabBarInset(24);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollReady = inbox.isSuccess || inbox.isError;
  const onPersistScroll = useElementScrollRestoration('screen:messages', scrollRef, scrollReady);

  const setQuery = (next: string) => {
    keptMessageSearchQuery = next;
    setQueryState(next);
  };

  const onListScroll = (event: UIEvent<HTMLDivElement>) => {
    onPersistScroll(event);
    const list = event.currentTarget;
    const scrollTop = list.scrollTop;
    const maxScrollTop = Math.max(0, list.scrollHeight - list.clientHeight);
    const previousTop = lastScrollTopRef.current;
    const previousMax = previousMaxScrollTopRef.current;
    const atEnd = maxScrollTop > 0 && scrollTop >= maxScrollTop - 2;
    if (scrollTop - previousTop > 6 || atEnd) lastDownwardAtRef.current = performance.now();
    const sameDownwardGesture = performance.now() - lastDownwardAtRef.current < 150;

    setSearchCollapsed((current) => {
      const next = nextHomeHeaderCollapsed(
        scrollTop,
        previousTop,
        current,
        maxScrollTop,
        previousMax,
      );
      if (current && !next && sameDownwardGesture) {
        const confirmation = ++revealConfirmationRef.current;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (revealConfirmationRef.current !== confirmation) return;
            const el = scrollRef.current;
            if (!el) return;
            const top = el.scrollTop;
            const max = Math.max(0, el.scrollHeight - el.clientHeight);
            if (top > 0 && max > 0 && top >= max - 2) return;
            setSearchCollapsed(false);
          });
        });
        return true;
      }
      if (next) revealConfirmationRef.current += 1;
      return next;
    });

    lastScrollTopRef.current = scrollTop;
    previousMaxScrollTopRef.current = maxScrollTop;
  };
  const normalizedQuery = query.trim().toLowerCase();
  const visibleRows = useMemo(() => {
    const rows = inbox.data ?? [];
    if (!normalizedQuery) return rows;
    return rows.filter((row) => row.title.toLowerCase().includes(normalizedQuery));
  }, [inbox.data, normalizedQuery]);

  const unreadCount = unread.data ?? 0;
  const unreadLabel = useMemo(() => {
    if (unreadCount === 0) return 'No unread messages';
    if (unreadCount === 1) return '1 unread message';
    return `${unreadCount} unread messages`;
  }, [unreadCount]);

  const inboxEmpty = (inbox.isSuccess || inbox.isError) && (inbox.data?.length ?? 0) === 0;
  const searchEmpty = !inboxEmpty && visibleRows.length === 0;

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
        <div className="flex shrink-0 flex-row items-center justify-between gap-3 px-5 pb-3 pt-2">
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
          className="shrink-0 overflow-hidden"
          style={{
            display: 'grid',
            gridTemplateRows: searchCollapsed ? '0fr' : '1fr',
            transition: 'grid-template-rows 300ms ease-out',
          }}
          aria-hidden={searchCollapsed ? true : undefined}
        >
          <div className="min-h-0 overflow-hidden" inert={searchCollapsed ? true : undefined}>
            <div className="px-5 pb-3">
              <label className="flex w-full items-center gap-2 rounded-full bg-surface px-4 py-2">
                <IonIcon
                  icon={ionIcons['search-outline']}
                  size={18}
                  color={colors.muted}
                  className="shrink-0"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search"
                  aria-label="Search chats"
                  autoComplete="off"
                  autoCorrect="off"
                  enterKeyHint="search"
                  className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-subtle"
                />
                {query.length > 0 ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setQuery('')}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full active:opacity-70"
                  >
                    <IonIcon icon={ionIcons.close} size={16} color={colors.muted} />
                  </button>
                ) : null}
              </label>
            </div>
          </div>
        </div>

        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-y-auto pt-1"
          style={{ paddingBottom }}
          onScroll={onListScroll}
        >
          {inboxSkeleton ? (
            <div className="flex min-h-full flex-col">
              {Array.from({ length: 10 }, (_, index) => (
                <MessageInboxListItemSkeleton key={index} showTopDivider={index > 0} />
              ))}
            </div>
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
          ) : searchEmpty ? (
            <div className="flex min-h-full flex-col justify-center px-5">
              <EmptyState
                layout="list"
                icon="search-outline"
                title="No chats found"
                message="No conversations match that title."
                messageClassName="max-w-52 text-center text-sm"
              />
            </div>
          ) : (
            <>
              {visibleRows.map((row, index) => (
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
