import { type CSSProperties, type ReactNode, type Ref } from 'react';

import { cn } from '@/lib/cn';
import { useIsOffline } from '@/lib/use-is-offline';

export function Screen({
  children,
  className,
  style,
  ref,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  ref?: Ref<HTMLDivElement>;
}) {
  const isOffline = useIsOffline();

  return (
    <div ref={ref} style={style} className={cn('flex min-h-0 flex-1 flex-col bg-canvas', className)}>
      {isOffline ? (
        <p className="border-b border-hairline bg-warning-soft py-2 text-center text-sm font-medium text-warning">
          You&apos;re offline.
        </p>
      ) : null}
      {children}
    </div>
  );
}
