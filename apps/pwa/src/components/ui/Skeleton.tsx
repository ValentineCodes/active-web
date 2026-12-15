import type { CSSProperties } from 'react';

import { cn } from '@/lib/cn';

export type SkeletonTone = 'default' | 'inset';
export type SkeletonMotion = 'shimmer' | 'static';

type SkeletonBlockProps = {
  className?: string;
  style?: CSSProperties;
  /** `inset` for placeholders on `bg-elevated` cards; default for canvas/full-bleed loaders. */
  tone?: SkeletonTone;
  /** `static` skips the shimmer (e.g. home feed overlays over one hero wave). */
  motion?: SkeletonMotion;
};

export function SkeletonBlock({
  className,
  style,
  tone = 'default',
  motion = 'shimmer',
}: SkeletonBlockProps) {
  return (
    <div
      className={cn(
        'rounded-lg',
        tone === 'inset' ? 'skeleton-bone-inset' : 'skeleton-bone',
        motion === 'static' && 'skeleton-bone-static',
        className,
      )}
      style={style}
      aria-hidden
    />
  );
}

export function SkeletonCircle({
  className,
  style,
  tone = 'default',
  motion = 'shimmer',
}: SkeletonBlockProps) {
  return (
    <SkeletonBlock
      tone={tone}
      motion={motion}
      className={cn('rounded-full', className)}
      style={style}
    />
  );
}

export function SkeletonLine({
  className,
  style,
  tone = 'default',
  motion = 'shimmer',
}: SkeletonBlockProps) {
  return (
    <SkeletonBlock
      tone={tone}
      motion={motion}
      className={cn('h-4 rounded-md', className)}
      style={style}
    />
  );
}

type SkeletonMediaProps = SkeletonBlockProps & {
  fullBleed?: boolean;
};

export function SkeletonMedia({
  className,
  style,
  tone = 'default',
  motion = 'shimmer',
  fullBleed = false,
}: SkeletonMediaProps) {
  return (
    <SkeletonBlock
      tone={tone}
      motion={motion}
      className={cn(
        'aspect-video w-full',
        fullBleed ? 'rounded-none' : 'rounded-2xl',
        className,
      )}
      style={style}
    />
  );
}