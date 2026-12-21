'use client';

import { ActiveBarButton } from '@/components/ui/ActiveBarButton';
import { ButtonSpinner } from '@/components/ui/ButtonSpinner';
import { ShadcnButton, buttonVariants } from '@/components/ui/primitives/button';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons, type IonIconName } from '@/components/ui/ion-icons';
import { useColors } from '@/theme/ThemeProvider';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'active' | 'secondary' | 'ghost' | 'danger';

const variantMap: Record<Variant, NonNullable<Parameters<typeof buttonVariants>[0]>['variant']> = {
  primary: 'default',
  active: 'active',
  secondary: 'secondary',
  ghost: 'ghost',
  danger: 'destructive',
};

const cornerClasses = {
  full: 'rounded-full',
  '2xl': '!rounded-2xl',
} as const;

type Props = {
  label: string;
  type?: 'button' | 'submit';
  onClick?: () => void;
  variant?: Variant;
  icon?: IonIconName;
  size?: 'md' | 'lg';
  corner?: keyof typeof cornerClasses;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
};

export function Button({
  label,
  type = 'button',
  onClick,
  variant = 'primary',
  icon,
  size = 'md',
  corner = 'full',
  loading = false,
  disabled = false,
  className,
}: Props) {
  const colors = useColors();
  const inert = disabled || loading;
  const compact = Boolean(className?.includes('!w-auto') || className?.includes('w-auto'));
  const inButtonRow = Boolean(className?.includes('flex-1'));

  if ((variant === 'primary' || variant === 'active') && !compact && !inButtonRow) {
    return (
      <ActiveBarButton
        type={type}
        label={label}
        onClick={onClick}
        disabled={disabled}
        loading={loading}
        icon={icon}
        className={cn(cornerClasses[corner], className)}
      />
    );
  }

  const shadcnVariant = variantMap[variant];
  const foregrounds: Record<Variant, string> = {
    primary: '#FFFFFF',
    active: '#FFFFFF',
    secondary: colors.ink,
    ghost: colors.brand,
    danger: colors.danger,
  };
  const loadingSpinnerColors: Record<Variant, string> = {
    primary: '#FFFFFF',
    active: '#FFFFFF',
    secondary: colors.ink,
    ghost: colors.brand,
    danger: colors.onBrand,
  };

  return (
    <ShadcnButton
      type={type}
      disabled={inert}
      aria-busy={loading}
      variant={shadcnVariant}
      size={size === 'lg' ? 'lg' : 'default'}
      onClick={onClick}
      className={cn(
        compact ? '' : inButtonRow ? 'flex w-full min-w-0' : 'w-full',
        size === 'lg' && 'text-lg font-semibold',
        cornerClasses[corner],
        className,
      )}
    >
      {loading ? (
        <ButtonSpinner
          color={loadingSpinnerColors[variant]}
          size={size === 'lg' ? 'md' : 'sm'}
        />
      ) : (
        <>
          {icon ? (
            <IonIcon icon={ionIcons[icon]} size={size === 'lg' ? 20 : 18} color={foregrounds[variant]} />
          ) : null}
          {label}
        </>
      )}
    </ShadcnButton>
  );
}
