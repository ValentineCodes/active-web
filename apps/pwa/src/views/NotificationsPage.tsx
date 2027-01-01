'use client';

import { useRouter } from '@/lib/navigation';
import { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import {
  NotificationInboxFilter,
  type InboxFilter,
} from '@/components/notifications/NotificationInboxFilter';
import {
  NotificationListItem,
  NotificationListItemSkeleton,
} from '@/components/notifications/NotificationListItem';
import { IconButton } from '@/components/ui/IconButton';
import { Screen } from '@/components/ui/Screen';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { readAppTabBarInset } from '@/components/ui/tab-bar-insets';
import { EmptyState, InlineError } from '@/components/ui/StateView';
import {
  markNotificationInboxItemRead,
  markNotificationInboxRead,
  useNotificationInbox,
  useNotificationUnreadCount,
  useRefreshNotificationInbox,
} from '@/features/notifications/inbox';
import {
  resolveGistGroupChatInboxHref,
  resolveNotificationInboxHref,
} from '@/features/notifications/navigation';
import { notificationNavigationPath } from '@/features/requests/activity-list';
import { queryKeys } from '@/lib/query/keys';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';
import type { InboxNotification } from '@/features/notifications/types';
import { useElementScrollRestoration } from '@/lib/navigation/use-element-scroll-restoration';

export function NotificationsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const inbox = useNotificationInbox();
  const refresh = useRefreshNotificationInbox();
  const unread = useNotificationUnreadCount();
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [markingAll, setMarkingAll] = useState(false);

  // Opened straight from a push notification there is no earlier page to return to.
  const goBack = () => {
    if ((window.history.state?.idx ?? 0) > 0) router.back();
    else router.replace('/home');
  };

  const unreadCount = unread.data ?? 0;
  const filteredItems = useMemo(() => {
    if (!inbox.data) return [];
    if (filter === 'unread') return inbox.data.filter((item) => item.readAt === null);
    return inbox.data;
  }, [filter, inbox.data]);

  const inboxSkeleton = showQuerySkeleton(inbox);
  const inboxEmpty = (inbox.isSuccess || inbox.isError) && filteredItems.length === 0;
  const paddingBottom = readAppTabBarInset(24);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollReady = inbox.isSuccess || inbox.isError;
  const onPersistScroll = useElementScrollRestoration(
    `screen:notifications:${filter}`,
    scrollRef,
    scrollReady,
  );

  const unreadLabel =
    unreadCount === 0
      ? 'No new updates'
      : unreadCount === 1
        ? '1 unread update'
        : `${unreadCount} unread updates`;

  const markAllRead = () => {
    if (unreadCount === 0) return;
    setMarkingAll(true);
    void markNotificationInboxRead()
      .then(refresh)
      .finally(() => setMarkingAll(false));
  };

  const openNotification = (item: InboxNotification) => {
    if (
      item.type === 'withdrawal_submitted' ||
      item.type === 'withdrawal_processing' ||
      item.type === 'withdrawal_successful' ||
      item.type === 'withdrawal_failed'
    ) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.wallet });
      void queryClient.invalidateQueries({ queryKey: queryKeys.walletActivity });
      void queryClient.invalidateQueries({ queryKey: queryKeys.walletWithdrawals });
    }

    if (item.readAt === null) {
      void markNotificationInboxItemRead(item.id).then(refresh);
    }

    const gistGroupChatHref = resolveGistGroupChatInboxHref(item.type, item.metadata);
    if (gistGroupChatHref) {
      router.push(gistGroupChatHref);
      return;
    }

    const stored = item.url?.trim();
    if (stored && (stored === '/wallet' || stored.startsWith('/wallet/'))) {
      router.push(stored);
      return;
    }

    const resolvedProjectHref = resolveNotificationInboxHref(stored, {
      type: item.type,
      metadata: item.metadata,
    });
    if (
      resolvedProjectHref &&
      /^\/project\//.test(resolvedProjectHref.split('?')[0] ?? resolvedProjectHref)
    ) {
      router.push(resolvedProjectHref);
      return;
    }

    if (
      stored &&
      /^\/(request|respond|engagement|messages|rate|project)\//.test(stored.split('?')[0] ?? stored)
    ) {
      router.push(stored.split('?')[0] ?? stored);
      return;
    }

    if (item.type === 'project_contributor_invited') {
      const projectId = item.metadata?.project_id;
      if (typeof projectId === 'string' && projectId.length > 0) {
        router.push(`/project/${projectId}`);
        return;
      }
    }

    if (item.requestId) {
      router.push(
        notificationNavigationPath({
          requestId: item.requestId,
          type: item.type,
          metadata: item.metadata,
        }),
      );
      return;
    }

    if (
      item.type === 'withdrawal_submitted' ||
      item.type === 'withdrawal_processing' ||
      item.type === 'withdrawal_successful' ||
      item.type === 'withdrawal_failed' ||
      item.type === 'payment_received' ||
      item.type === 'payment_released' ||
      item.type === 'payment_secured' ||
      item.type === 'funds_returned'
    ) {
      router.push('/wallet');
    }
  };

  if (inbox.isError) {
    return (
      <Screen className="px-5 pt-4">
        <IconButton icon="chevron-back" accessibilityLabel="Go back" onClick={goBack} />
        <InlineError error={inbox.error} onRetry={refresh} />
      </Screen>
    );
  }

  return (
    <Screen className="h-full min-h-0 overflow-hidden">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-row items-center justify-between gap-3 px-5 pb-3 pt-2">
          <div className="-ml-2 shrink-0">
            <IconButton icon="chevron-back" accessibilityLabel="Go back" onClick={goBack} />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h1 className="text-2xl font-bold text-ink">Notifications</h1>
            {inboxSkeleton ? (
              <SkeletonBlock className="mt-1 h-3 w-28 rounded-md" />
            ) : (
              <p className="text-xs text-muted">{unreadLabel}</p>
            )}
          </div>
          <IconButton
            icon="settings-outline"
            variant="surface"
            size={34}
            accessibilityLabel="Notification settings"
            onClick={() => router.push('/notification-settings')}
          />
        </div>

        <div className="flex flex-row items-center justify-between gap-3 px-5 pb-2">
          <NotificationInboxFilter value={filter} onChange={setFilter} />
          {unreadCount > 0 ? (
            <button
              type="button"
              aria-label="Mark all notifications as read"
              disabled={markingAll}
              onClick={markAllRead}
              className="shrink-0 text-sm font-semibold text-active active:opacity-70 disabled:opacity-60"
            >
              {markingAll ? 'Updating…' : 'Mark all as read'}
            </button>
          ) : (
            <div className="w-28 shrink-0" aria-hidden />
          )}
        </div>

        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-y-auto px-5 pt-1"
          style={{ paddingBottom }}
          onScroll={onPersistScroll}
        >
          {inboxSkeleton ? (
            <InboxSkeletonList />
          ) : inbox.isSuccess || inbox.isError ? (
            <div className={inboxEmpty ? 'flex min-h-full flex-col justify-center' : 'flex flex-col'}>
              {inboxEmpty ? (
                <InboxEmptyState filter={filter} totalCount={inbox.data?.length ?? 0} />
              ) : (
                <div className="divide-y divide-hairline">
                  {filteredItems.map((item) => (
                    <NotificationListItem key={item.id} item={item} onPress={() => openNotification(item)} />
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </Screen>
  );
}

function InboxEmptyState({ filter, totalCount }: { filter: InboxFilter; totalCount: number }) {
  if (filter === 'unread' && totalCount > 0) {
    return (
      <EmptyState
        layout="list"
        icon="checkmark-circle-outline"
        title="You're all caught up"
        message="No unread notifications right now."
        messageClassName="text-center text-sm"
      />
    );
  }

  return (
    <EmptyState
      layout="list"
      icon="notifications-outline"
      title="Nothing yet"
      message="When something needs your attention, it will show up here."
      messageClassName="max-w-52 text-center text-sm"
    />
  );
}

function InboxSkeletonList() {
  return (
    <>
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index}>
          <NotificationListItemSkeleton />
          {index < 5 ? <div className="h-px bg-hairline" /> : null}
        </div>
      ))}
    </>
  );
}