'use client';

import { cn } from '@/lib/cn';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons, type IonIconName } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';

const containers = {
  ghost: 'bg-transparent',
  surface: 'bg-surface',
  brand: 'bg-brand-soft',
} as const;

type Variant = keyof typeof containers;

export function IconButton({
  icon,
  onClick,
  accessibilityLabel,
  variant = 'ghost',
  size = 40,
  iconSize,
  iconClassName,
  disabled = false,
  preventFocusOnPointerDown = false,
}: {
  icon: IonIconName;
  onClick: () => void;
  accessibilityLabel: string;
  variant?: Variant;
  size?: number;
  iconSize?: number;
  iconClassName?: string;
  disabled?: boolean;
  /** Keeps the prior focused element (e.g. Tiptap) when tapping the control. */
  preventFocusOnPointerDown?: boolean;
}) {
  const colors = useColors();
  const glyph = ionIcons[icon];
  const foregrounds: Record<Variant, string> = {
    ghost: colors.ink,
    surface: colors.ink,
    brand: colors.brand,
  };

  return (
    <button
      type="button"
      aria-label={accessibilityLabel}
      disabled={disabled}
      onPointerDown={preventFocusOnPointerDown ? (event) => event.preventDefault() : undefined}
      onClick={onClick}
      style={{ width: size, height: size, borderRadius: size / 2 }}
      className={cn(
        'inline-flex items-center justify-center active:opacity-70 disabled:opacity-40',
        containers[variant],
      )}
    >
      <IonIcon
        icon={glyph}
        size={iconSize ?? Math.round(size * 0.55)}
        color={foregrounds[variant]}
        className={iconClassName}
      />
    </button>
  );
}
