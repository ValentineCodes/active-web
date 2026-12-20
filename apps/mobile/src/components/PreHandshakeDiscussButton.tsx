import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';

import { cn } from '@/lib/cn';
import { useColors } from '@/theme';

function unreadBadgeLabel(count: number): string {
  if (count > 99) return '99+';
  return String(count);
}

export function PreHandshakeDiscussButton({
  onPress,
  loading = false,
  compact = false,
  unreadCount = 0,
}: {
  onPress: () => void;
  loading?: boolean;
  compact?: boolean;
  unreadCount?: number;
}) {
  const colors = useColors();
  const inert = loading;
  const size = compact ? 40 : 56;
  const iconSize = compact ? 20 : 24;
  const unread = unreadCount > 0 ? unreadCount : 0;
  const label =
    unread > 0
      ? `Discuss, ${unread === 1 ? '1 unread message' : `${unread} unread messages`}`
      : 'Discuss';

  return (
    <View className="relative">
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inert, busy: loading }}
      disabled={inert}
      hitSlop={8}
      onPress={(event) => {
        event.stopPropagation();
        Haptics.selectionAsync();
        onPress();
      }}
      style={{ height: size, width: size, borderRadius: size / 2 }}
      className={cn(
        'items-center justify-center border border-hairline bg-active-soft active:opacity-80',
        inert && 'opacity-60',
      )}
    >
      {loading ? (
        <ActivityIndicator color={colors.active} />
      ) : (
        <Ionicons name="chatbubble-outline" size={iconSize} color={colors.active} />
      )}
    </Pressable>
    {unread > 0 ? (
      <View
        aria-hidden
        className="absolute -right-1 -top-1 min-h-5 min-w-5 items-center justify-center rounded-full border-2 border-canvas bg-danger px-1"
      >
        <Text className="text-[10px] font-bold leading-none text-white">
          {unreadBadgeLabel(unread)}
        </Text>
      </View>
    ) : null}
    </View>
  );
}
