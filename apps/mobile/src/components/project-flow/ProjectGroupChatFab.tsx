import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/theme';

function fabUnreadBadgeLabel(count: number): string {
  if (count > 99) return '99+';
  return String(count);
}

export function ProjectGroupChatFab({
  onPress,
  unreadCount = 0,
  accessibilityLabel = 'Open project team chat',
}: {
  onPress: () => void;
  unreadCount?: number;
  accessibilityLabel?: string;
}) {
  const insets = useSafeAreaInsets();
  const { colors, shadow } = useTheme();
  const bottom = Math.max(20, insets.bottom + 16);
  const unread = unreadCount > 0 ? unreadCount : 0;
  const label =
    unread > 0
      ? `${accessibilityLabel}, ${unread === 1 ? '1 unread message' : `${unread} unread messages`}`
      : accessibilityLabel;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[{ position: 'absolute', right: 20, bottom }, shadow.raised]}
      className="z-40 h-14 w-14 items-center justify-center rounded-full border border-hairline bg-active active:opacity-90"
    >
      <Ionicons name="chatbubble-outline" size={26} color={colors.onBrand} />
      {unread > 0 ? (
        <View
          aria-hidden
          className="absolute -right-1 -top-1 min-h-5 min-w-5 items-center justify-center rounded-full border-2 border-canvas bg-danger px-1"
        >
          <Text className="text-[10px] font-bold leading-none text-white">
            {fabUnreadBadgeLabel(unread)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}