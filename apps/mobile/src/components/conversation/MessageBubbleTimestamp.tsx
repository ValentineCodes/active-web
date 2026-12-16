import { Text } from 'react-native';

import { formatChatBubbleTime } from '@/lib/format';
import { cn } from '@/lib/cn';

export function MessageBubbleTimestamp({
  createdAt,
  isOutgoing,
}: {
  createdAt: string;
  isOutgoing: boolean;
}) {
  return (
    <Text
      className={cn(
        'mt-0.5 text-right text-[11px] leading-none tabular-nums',
        isOutgoing ? 'text-on-brand/70' : 'text-muted',
      )}
    >
      {formatChatBubbleTime(createdAt)}
    </Text>
  );
}