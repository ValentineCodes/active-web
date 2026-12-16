'use client';

import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

export function ConversationPinnedBar({
  excerpt,
  onPress,
  className,
}: {
  excerpt: string;
  onPress: () => void;
  className?: string;
}) {
  const colors = useColors();

  return (
    <button
      type="button"
      onClick={onPress}
      className={cn(
        'flex w-full items-center gap-2 border-b border-hairline bg-canvas/95 px-4 py-2 text-left text-sm active:opacity-90',
        className,
      )}
    >
      <IonIcon icon={ionIcons['pin-outline']} size={18} color={colors.muted} />
      <span className="min-w-0 flex-1 truncate text-ink">{excerpt}</span>
    </button>
  );
}