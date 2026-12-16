'use client';

import { IonIcon } from '@/components/ui/IonIcon';
import { OcticonIcon } from '@/components/ui/OcticonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

export function ConversationPinnedBar({
  excerpt,
  onPress,
  onClose,
  closeAccessibilityLabel,
  className,
}: {
  excerpt: string;
  onPress: () => void;
  onClose: () => void;
  closeAccessibilityLabel: string;
  className?: string;
}) {
  const colors = useColors();

  return (
    <div
      className={cn(
        'flex w-full items-center gap-2 border-b border-hairline bg-canvas/95 px-4 py-2 text-sm',
        className,
      )}
    >
      <OcticonIcon name="pin" size={18} color={colors.muted} className="self-center" />
      <button
        type="button"
        onClick={onPress}
        className="inline-flex min-w-0 flex-1 items-center self-center truncate text-left leading-5 text-ink active:opacity-90"
      >
        {excerpt}
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label={closeAccessibilityLabel}
        className="-mr-1 inline-flex shrink-0 items-center justify-center self-center rounded-full p-1 active:opacity-90"
      >
        <IonIcon icon={ionIcons.close} size={20} color={colors.muted} />
      </button>
    </div>
  );
}