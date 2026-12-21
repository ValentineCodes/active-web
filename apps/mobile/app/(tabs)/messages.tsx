import { useCallback, useMemo } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';

import { Avatar } from '@/components/ui/Avatar';
import { Screen } from '@/components/ui/Screen';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/StateView';
import { useTabBarScrollPadding } from '@/components/ui/tab-bar-insets';
import { formatInboxRelativeTime } from '@/features/notifications/presentation';
import {
  useConversationInbox,
  useConversationInboxUnreadCount,
  type ConversationInboxItem,
} from '@/features/requests/conversation-inbox-api';
import {
  messageInboxKindLabel,
  messageInboxPreviewLine,
} from '@/features/requests/message-inbox-display';
import { useUserId } from '@/features/auth/session';
import { usePullToRefresh } from '@/lib/query/use-pull-to-refresh';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';

function MessageInboxRowSkeleton({ showTopDivider }: { showTopDivider: boolean }) {
  return (
    <View
      className="flex-row gap-3 px-5"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View className="justify-center py-3.5">
        <SkeletonBlock className="h-10 w-10 rounded-full" />
      </View>
      <View
        className={`min-w-0 flex-1 flex-row gap-2 py-3.5 ${showTopDivider ? 'border-t border-hairline' : ''}`}
      >
        <View className="min-w-0 flex-1 justify-center gap-2">
          <View className="flex-row items-center gap-2">
            <SkeletonBlock className="h-4 min-w-0 flex-1 rounded-md" />
            <SkeletonBlock className="h-5 w-14 rounded-full" />
          </View>
          <SkeletonBlock className="h-3 w-4/5 rounded-md" />
        </View>
        <View className="shrink-0 items-end justify-center gap-1">
          <SkeletonBlock className="h-3 w-10 rounded-md" />
          <SkeletonBlock className="h-5 w-5 rounded-full" />
        </View>
      </View>
    </View>
  );
}

function MessageInboxRow({
  item,
  showTopDivider,
}: {
  item: ConversationInboxItem;
  showTopDivider: boolean;
}) {
  const userId = useUserId();
  const unread = item.unreadCount > 0;
  const preview = messageInboxPreviewLine(item, userId);
  const kind = messageInboxKindLabel(item.kind);

  return (
    <Pressable
      onPress={() => router.push(`/messages/${item.conversationId}`)}
      className="flex-row gap-3 px-5 active:opacity-80"
    >
      <View className="justify-center py-3.5">
        <Avatar
          path={item.counterpartyAvatarPath ?? item.thumbnailPath}
          name={item.counterpartyDisplayName ?? item.title}
          size="md"
        />
      </View>
      <View
        className={`min-w-0 flex-1 flex-row gap-2 py-3.5 ${showTopDivider ? 'border-t border-hairline' : ''}`}
      >
        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-2">
            <Text
              className={`min-w-0 flex-1 text-base text-ink ${unread ? 'font-bold' : 'font-semibold'}`}
              numberOfLines={1}
            >
              {item.title}
            </Text>
            <View className="shrink-0 rounded-full bg-surface px-2 py-0.5">
              <Text className="text-[10px] font-semibold uppercase tracking-wide text-subtle">
                {kind}
              </Text>
            </View>
          </View>
          <Text
            className={`mt-0.5 text-sm ${unread ? 'font-semibold text-ink' : 'font-normal text-muted'}`}
            numberOfLines={1}
          >
            {preview}
          </Text>
        </View>
        <View className="shrink-0 items-end justify-center gap-1">
          {item.latestMessageAt ? (
            <Text className="text-xs text-subtle">
              {formatInboxRelativeTime(item.latestMessageAt)}
            </Text>
          ) : null}
          {unread ? (
            <View className="rounded-full bg-danger px-2 py-0.5">
              <Text className="text-[10px] font-bold text-white">{item.unreadCount}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

export default function MessagesTabScreen() {
  const tabBarScrollPadding = useTabBarScrollPadding();
  const inbox = useConversationInbox();
  const unread = useConversationInboxUnreadCount();
  const refresh = usePullToRefresh(inbox);
  const showSkeleton = showQuerySkeleton(inbox);

  const unreadCount = unread.data ?? 0;
  const unreadLabel = useMemo(() => {
    if (unreadCount === 0) return 'No unread messages';
    if (unreadCount === 1) return '1 unread message';
    return `${unreadCount} unread messages`;
  }, [unreadCount]);

  const renderItem = useCallback(
    ({ item, index }: { item: ConversationInboxItem; index: number }) => (
      <MessageInboxRow item={item} showTopDivider={index > 0} />
    ),
    [],
  );

  const listHeader = (
    <View className="gap-1 px-5 pb-3 pt-2">
      <Text className="text-3xl font-bold text-ink">Messages</Text>
      {showSkeleton ? (
        <SkeletonBlock className="mt-1 h-4 w-32 rounded-md" />
      ) : (
        <Text className="text-sm text-muted">{unreadLabel}</Text>
      )}
    </View>
  );

  if (!showSkeleton && inbox.data?.length === 0) {
    return (
      <Screen className="flex-1 bg-canvas">
        {listHeader}
        <EmptyState
          icon="chatbubbles-outline"
          title="No conversations"
          message="Chats from requests and projects appear here."
        />
      </Screen>
    );
  }

  return (
    <Screen className="flex-1 bg-canvas">
      <FlatList
        data={inbox.data ?? []}
        keyExtractor={(row) => row.conversationId}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        contentContainerStyle={{
          paddingBottom: tabBarScrollPadding,
          flexGrow: showSkeleton ? 1 : undefined,
        }}
        refreshControl={refresh.control}
        ListEmptyComponent={
          showSkeleton ? (
            <View className="min-h-full flex-1">
              {Array.from({ length: 10 }, (_, index) => (
                <MessageInboxRowSkeleton key={index} showTopDivider={index > 0} />
              ))}
            </View>
          ) : undefined
        }
      />
    </Screen>
  );
}