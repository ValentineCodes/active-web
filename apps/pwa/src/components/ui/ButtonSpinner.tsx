'use client';

import { cn } from '@/lib/cn';

type ButtonSpinnerSize = 'sm' | 'md';

const sizeClasses: Record<ButtonSpinnerSize, string> = {
  sm: 'h-5 w-5',
  md: 'h-6 w-6',
};

export function ButtonSpinner({
  color,
  size = 'sm',
  className,
}: {
  color: string;
  size?: ButtonSpinnerSize;
  className?: string;
}) {
  return (
    <div
      className={cn('animate-spin rounded-full', sizeClasses[size], className)}
      style={{
        borderWidth: 2,
        borderStyle: 'solid',
        borderLeftColor: color,
        borderRightColor: color,
        borderBottomColor: color,
        borderTopColor: 'transparent',
      }}
      aria-hidden
    />
  );
}