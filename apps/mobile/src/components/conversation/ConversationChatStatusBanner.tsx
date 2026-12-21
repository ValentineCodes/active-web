import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';

import {
  GIST_GROUP_CHAT_CLOSED_MESSAGE,
  GIST_GROUP_CHAT_VIEWER_REMOVED_MESSAGE,
} from '@/lib/conversation-messages';
import { useColors } from '@/theme/ThemeProvider';

export type ConversationChatStatusBannerVariant = 'closed' | 'blocked';

const labelByVariant: Record<ConversationChatStatusBannerVariant, string> = {
  closed: GIST_GROUP_CHAT_CLOSED_MESSAGE,
  blocked: GIST_GROUP_CHAT_VIEWER_REMOVED_MESSAGE,
};

const iconByVariant: Record<ConversationChatStatusBannerVariant, keyof typeof Ionicons.glyphMap> = {
  closed: 'lock-closed-outline',
  blocked: 'ban-outline',
};

export function ConversationChatStatusBanner({
  variant,
  label,
}: {
  variant: ConversationChatStatusBannerVariant;
  label?: string;
}) {
  const colors = useColors();
  const text = label ?? labelByVariant[variant];

  return (
    <View className="w-full items-center px-4 pb-2" accessibilityRole="text">
      <View className="flex-row items-center gap-2 rounded-full border border-hairline bg-elevated px-4 py-2 shadow-lg">
        <Ionicons name={iconByVariant[variant]} size={20} color={colors.muted} />
        <Text className="text-sm font-medium leading-5 text-ink">{text}</Text>
      </View>
    </View>
  );
}