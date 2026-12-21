import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/lib/cn';

/**
 * The one top bar shape used by every pushed and modal screen. Flat — no dividing
 * hairline — so it reads as part of the page rather than chrome bolted on top of it.
 */
export function Header({
  title,
  onBack,
  onClose,
  right,
  className,
}: {
  title: string;
  onBack?: () => void;
  onClose?: () => void;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <View className={cn('flex-row items-center gap-2 px-4 py-3', className)}>
      {onBack ? (
        <IconButton icon="chevron-back" accessibilityLabel="Go back" onPress={onBack} />
      ) : null}
      <Text
        className="flex-1 text-xl font-bold text-ink"
        numberOfLines={1}
        style={!onBack ? { marginLeft: 4 } : undefined}
      >
        {title}
      </Text>
      {right ? <View className="h-10 justify-center">{right}</View> : null}
      {onClose ? <IconButton icon="close" accessibilityLabel="Close" onPress={onClose} /> : null}
    </View>
  );
}
