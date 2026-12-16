'use client';

import { formatChatBubbleTime } from '@/lib/format';
import { cn } from '@/lib/cn';

export function MessageBubbleTimestamp({
  createdAt,
  isOutgoing,
  layout = 'below',
}: {
  createdAt: string;
  isOutgoing: boolean;
  layout?: 'below' | 'embedded';
}) {
  return (
    <time
      dateTime={createdAt}
      className={cn(
        'text-[11px] leading-none tabular-nums',
        layout === 'embedded'
          ? 'inline whitespace-nowrap align-bottom'
          : 'mt-0.5 block w-full text-right',
        isOutgoing ? 'text-on-brand/70' : 'text-muted',
      )}
    >
      {formatChatBubbleTime(createdAt)}
    </time>
  );
}