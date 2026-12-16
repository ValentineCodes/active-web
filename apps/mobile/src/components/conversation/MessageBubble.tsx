import { Text, View } from 'react-native';

import { MessageBubbleTimestamp } from '@/components/conversation/MessageBubbleTimestamp';
import {
  CONVERSATION_BUBBLE_X,
  CONVERSATION_BUBBLE_Y,
  messageBubbleShellClassName,
} from '@/components/conversation/conversation-bubble-layout';
import type { RequestMessage } from '@/features/requests/conversation-message-model';
import { cn } from '@/lib/cn';

export function MessageBubble({
  message,
  isOutgoing,
  createdAt = null,
  isGroupChat = false,
  isLastInSenderCluster = true,
}: {
  message: RequestMessage;
  isOutgoing: boolean;
  createdAt?: string | null;
  isGroupChat?: boolean;
  isLastInSenderCluster?: boolean;
}) {
  const shell = messageBubbleShellClassName({ isOutgoing, isGroupChat, isLastInSenderCluster });

  return (
    <View className={cn('w-fit max-w-full', !isGroupChat && 'max-w-[85%]', isOutgoing && !isGroupChat && 'self-end')}>
      <View className={cn(shell, CONVERSATION_BUBBLE_X, CONVERSATION_BUBBLE_Y)}>
        <Text
          selectable
          className={cn('text-base leading-6', isOutgoing ? 'text-on-brand' : 'text-ink')}
        >
          {message.body}
        </Text>
        {createdAt ? <MessageBubbleTimestamp createdAt={createdAt} isOutgoing={isOutgoing} /> : null}
      </View>
    </View>
  );
}