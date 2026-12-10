import { Alert, Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useColors } from '@/theme';

type MenuAction = { label: string; onPress: () => void; destructive?: boolean };

type Props = {
  menuActions: MenuAction[];
  accessibilityLabel?: string;
  lightIcon?: boolean;
};

export function PostOverflowMenuButton({
  menuActions,
  accessibilityLabel = 'Post options',
  lightIcon,
}: Props) {
  const colors = useColors();

  if (!menuActions.length) return null;

  const openMenu = () => {
    Alert.alert(
      'Options',
      undefined,
      [
        ...menuActions.map((action) => ({
          text: action.label,
          style: (action.destructive ? 'destructive' : 'default') as 'default' | 'destructive',
          onPress: action.onPress,
        })),
        { text: 'Cancel', style: 'cancel' },
      ],
      { cancelable: true },
    );
  };

  return (
    <View style={{ zIndex: 4 }} className="pointer-events-auto">
      <Pressable
        onPress={(event) => {
          event.stopPropagation?.();
          openMenu();
        }}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        className="h-10 w-10 items-center justify-center rounded-full active:opacity-70"
      >
        <Ionicons
          name="ellipsis-horizontal"
          size={22}
          color={lightIcon ? '#ffffff' : colors.ink}
        />
      </Pressable>
    </View>
  );
}