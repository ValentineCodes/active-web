import type { CSSProperties } from 'react';

import { cn } from '@/lib/cn';

export function SkeletonBlock({
  className,
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={cn('animate-pulse rounded-lg bg-surface', className)} style={style} aria-hidden />
  );
}
