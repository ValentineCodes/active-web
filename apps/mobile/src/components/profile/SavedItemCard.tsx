import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme';

const actionToneClass = {
  ink: 'text-ink',
  active: 'text-active',
  danger: 'text-danger',
} as const;

/** Profile list card for a saved bank account or place. */
export function SavedItemCard({
  icon,
  title,
  emphasis,
  subtitle,
  isDefault = false,
  note,
  onOpenMap,
  actions = [],
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  emphasis?: string;
  subtitle?: string;
  isDefault?: boolean;
  note?: string;
  /** Opens this place in Maps. Rendered at the far right, as in a shared-location chat message. */
  onOpenMap?: () => void;
  actions?: {
    label: string;
    onPress: () => void;
    tone?: keyof typeof actionToneClass;
    disabled?: boolean;
  }[];
  children?: ReactNode;
}) {
  const colors = useColors();
  const nameOnly = !emphasis && !subtitle && !note;

  return (
    <View className="overflow-hidden rounded-2xl border border-hairline bg-elevated">
      <View className="p-4">
        {children ?? (
          <View className={cn('flex-row gap-3', nameOnly ? 'items-center' : 'items-start')}>
            <View className="h-11 w-11 items-center justify-center rounded-2xl bg-brand-soft">
              <Ionicons name={icon} size={22} color={colors.brand} />
            </View>
            <View className="min-w-0 flex-1 gap-0.5">
              <View className="flex-row items-start justify-between gap-2">
                <Text className="min-w-0 flex-1 text-base font-semibold text-ink">{title}</Text>
                {isDefault ? (
                  <View className="shrink-0">
                    <Badge label="Default" tone="active" dot={false} />
                  </View>
                ) : null}
              </View>
              {emphasis ? (
                <Text className="text-base font-semibold tracking-wide text-ink">{emphasis}</Text>
              ) : null}
              {subtitle ? <Text className="text-sm text-muted">{subtitle}</Text> : null}
              {note ? <Text className="mt-1.5 text-sm leading-5 text-muted">{note}</Text> : null}
            </View>
            {onOpenMap ? (
              <Pressable
                onPress={onOpenMap}
                accessibilityRole="link"
                accessibilityLabel="Open in Maps"
                className="h-10 w-10 items-center justify-center self-center active:opacity-70"
              >
                <Ionicons name="navigate-outline" size={20} color={colors.active} />
              </Pressable>
            ) : null}
          </View>
        )}
      </View>
      {actions.length > 0 ? (
        <View className="flex-row border-t border-hairline">
          {actions.map((action, index) => (
            <View key={action.label} className="min-w-0 flex-1 flex-row">
              {index > 0 ? <View className="w-px self-stretch bg-hairline" /> : null}
              <Pressable
                onPress={action.onPress}
                disabled={action.disabled}
                accessibilityRole="button"
                accessibilityState={{ disabled: action.disabled }}
                className="min-w-0 flex-1 items-center justify-center px-2 py-3 active:bg-surface disabled:opacity-50"
              >
                <Text
                  className={cn(
                    'text-center text-sm font-semibold',
                    actionToneClass[action.tone ?? 'ink'],
                  )}
                >
                  {action.label}
                </Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
