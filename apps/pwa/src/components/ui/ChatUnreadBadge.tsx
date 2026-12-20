'use client';

import { cn } from '@/lib/cn';

export function chatUnreadBadgeLabel(count: number): string {
  if (count > 99) return '99+';
  return String(count);
}

export function ChatUnreadBadge({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  if (count <= 0) return null;

  return (
    <span
      aria-hidden
      className={cn(
        'absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full border-2 border-canvas bg-danger px-1 text-[10px] font-bold leading-none text-white shadow-sm',
        className,
      )}
    >
      {chatUnreadBadgeLabel(count)}
    </span>
  );
}