import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { cn } from '@/lib/cn';
import { useColors } from '@/theme';

export type OverflowMenuItem = {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  destructive?: boolean;
};

export function OverflowMenuItems({
  actions,
  onAction,
  comfortable,
}: {
  actions: OverflowMenuItem[];
  onAction: (action: OverflowMenuItem) => void;
  /** Roomier padding for profile and similar header menus. */
  comfortable?: boolean;
}) {
  const colors = useColors();

  return (
    <View
      accessibilityRole="menu"
      className={cn(
        'min-w-[200px] overflow-hidden rounded-xl border border-hairline bg-elevated',
        comfortable ? 'py-2' : 'py-0.5',
      )}
      style={{
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.12,
        shadowRadius: 12,
        elevation: 6,
      }}
    >
      {actions.map((action) => {
        const iconColor = action.destructive ? colors.danger : colors.ink;
        return (
          <Pressable
            key={action.label}
            accessibilityRole="menuitem"
            onPress={() => onAction(action)}
            className={cn(
              'flex-row items-center active:bg-surface',
              comfortable ? 'gap-3 px-4 py-3.5' : 'gap-2.5 px-3 py-2',
            )}
          >
            <Ionicons name={action.icon} size={20} color={iconColor} />
            <Text
              className={cn(
                'text-sm font-medium',
                action.destructive ? 'text-danger' : 'text-ink',
              )}
            >
              {action.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}