'use client';

import { cn } from '@/lib/cn';

export function ConversationQuoteBlock({
  authorName,
  excerpt,
  onPress,
}: {
  authorName?: string | null;
  excerpt: string;
  onPress?: () => void;
}) {
  const inner = (
    <div
      className={cn(
        'border-l-2 border-brand pl-2 text-xs leading-snug',
        authorName ? 'flex flex-col gap-0.5' : undefined,
      )}
    >
      {authorName ? (
        <span className="line-clamp-1 font-semibold text-brand">{authorName}</span>
      ) : null}
      <span className="line-clamp-2 text-muted">{excerpt}</span>
    </div>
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