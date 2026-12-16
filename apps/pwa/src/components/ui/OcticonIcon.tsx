'use client';

import octicons from '@primer/octicons';

import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

export type OcticonName = 'thumbsup' | 'thumbsdown' | 'pin' | 'pin-slash';

const octiconButtonContainers = {
  ghost: 'bg-transparent',
  surface: 'bg-surface',
  brand: 'bg-brand-soft',
} as const;

type IconButtonVariant = keyof typeof octiconButtonContainers;

function octiconSvgMarkup(name: OcticonName, size: number, color: string) {
  const raw = octicons[name]!.toSVG({ width: size, height: size });
  const painted = raw.replace(/<path /g, `<path fill="${color}" `);
  return painted.replace('<svg ', '<svg style="display:block" ');
}

export function OcticonIcon({
  name,
  size,
  color,
  className,
}: {
  name: OcticonName;
  size: number;
  color: string;
  className?: string;
}) {
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center', className)}
      aria-hidden
      dangerouslySetInnerHTML={{ __html: octiconSvgMarkup(name, size, color) }}
    />
  );
}

export function OcticonIconButton({
  name,
  onClick,
  accessibilityLabel,
  variant = 'ghost',
  size = 40,
  iconSize,
  iconColor,
  disabled = false,
}: {
  name: OcticonName;
  onClick: () => void;
  accessibilityLabel: string;
  variant?: IconButtonVariant;
  size?: number;
  iconSize?: number;
  iconColor?: string;
  disabled?: boolean;
}) {
  const colors = useColors();
  const foregrounds: Record<IconButtonVariant, string> = {
    ghost: colors.ink,
    surface: colors.ink,
    brand: colors.brand,
  };
  const glyphColor = iconColor ?? foregrounds[variant];

  return (
    <button
      type="button"
      aria-label={accessibilityLabel}
      disabled={disabled}
      onClick={onClick}
      style={{ width: size, height: size, borderRadius: size / 2 }}
      className={cn(
        'inline-flex items-center justify-center active:opacity-70 disabled:opacity-40',
        octiconButtonContainers[variant],
      )}
    >
      <OcticonIcon
        name={name}
        size={iconSize ?? Math.round(size * 0.55)}
        color={glyphColor}
      />
    </button>
  );
}