'use client';

import { cn } from '@/lib/cn';

export function ConversationQuoteBlock({
  excerpt,
  isOutgoing,
  onPress,
}: {
  excerpt: string;
  isOutgoing: boolean;
  onPress?: () => void;
}) {
  const inner = (
  <p
    className={cn(
      'border-l-2 pl-2 text-xs leading-snug',
      isOutgoing ? 'border-on-brand/70 text-on-brand/90' : 'border-brand text-muted',
    )}
  >
    <span className="line-clamp-2">{excerpt}</span>
  </p>
  );

  if (onPress) {
    return (
      <button type="button" onClick={onPress} className="mb-1 w-full text-left active:opacity-80">
        {inner}
      </button>
    );
  }

  return <div className="mb-1 w-full">{inner}</div>;
}