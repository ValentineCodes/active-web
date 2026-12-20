import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';

import { PreHandshakeDiscussButton } from '@/components/PreHandshakeDiscussButton';
import { PersonRow } from '@/components/ui/PersonRow';
import { useTheme } from '@/theme';

export function RequestPersonCard({
  avatarPath,
  name,
  ratingAverage,
  ratingCount,
  completionPercent,
  identityVerified = false,
  onPress,
  onDiscussPress,
  discussLoading,
  discussUnreadCount,
  avatarSize = 'md',
}: {
  avatarPath: string | null | undefined;
  name: string | null;
  avatarSize?: 'sm' | 'md';
  ratingAverage?: number | null;
  ratingCount?: number | null;
  completionPercent?: number | null;
  identityVerified?: boolean;
  onPress?: () => void;
  onDiscussPress?: () => void;
  discussLoading?: boolean;
  discussUnreadCount?: number;
}) {
  const { colors, shadow } = useTheme();
  const inlineStat = completionPercent != null ? `${completionPercent}% completion` : undefined;

  return (
    <View
      style={shadow.card}
      className="overflow-hidden rounded-2xl border border-hairline bg-elevated p-4"
    >
      <PersonRow
        avatarPath={avatarPath}
        name={name}
        ratingAverage={ratingAverage}
        ratingCount={ratingCount}
        inlineStat={inlineStat}
        identityVerified={identityVerified}
        size={avatarSize}
        onPress={onPress}
        trailing={
          <>
            {onDiscussPress ? (
              <PreHandshakeDiscussButton
                compact
                onPress={onDiscussPress}
                loading={discussLoading}
                unreadCount={discussUnreadCount}
              />
            ) : null}
            <Ionicons name="chevron-forward" size={18} color={colors.subtle} />
          </>
        }
      />
    </View>
  );
}