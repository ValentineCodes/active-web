'use client';

import { useLayoutEffect, useRef, useState } from 'react';

import { MessageBubbleTimestamp } from '@/components/conversation/MessageBubbleTimestamp';
import { SharedLocationMessageBubble } from '@/components/conversation/SharedLocationMessageBubble';
import type { RequestMessage } from '@/features/requests/conversation-message-model';
import { parseSharedLocationMessageBody } from '@/features/requests/conversation-shared-location';
import {
  CONVERSATION_BUBBLE_WRAP,
  CONVERSATION_BUBBLE_X,
  CONVERSATION_BUBBLE_Y,
  messageBubbleShellClassName,
} from '@/components/conversation/conversation-bubble-layout';
import { cn } from '@/lib/cn';

const TEXT_CLASS = 'text-base leading-6';

function messageTextTone(isOutgoing: boolean) {
  return isOutgoing ? 'text-on-brand' : 'text-ink';
}

function MessageBubbleBodyWithTime({
  body,
  createdAt,
  isOutgoing,
}: {
  body: string;
  createdAt: string;
  isOutgoing: boolean;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const [timeInCorner, setTimeInCorner] = useState(false);
  const tone = messageTextTone(isOutgoing);

  useLayoutEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const probe = shell.querySelector('[data-line-probe]');
    if (!(probe instanceof HTMLElement)) return;
    const lineHeight = parseFloat(getComputedStyle(probe).lineHeight) || 24;
    setTimeInCorner(probe.scrollHeight > lineHeight + 1);
  }, [body, createdAt]);

  return (
    <div ref={shellRef} className={cn('relative block min-w-0', CONVERSATION_BUBBLE_WRAP)}>
      <span
        data-line-probe
        aria-hidden
        className={cn(
          'pointer-events-none invisible absolute left-0 right-0 top-0 -z-10 block w-full',
          TEXT_CLASS,
          'whitespace-pre-wrap break-words',
        )}
      >
        {body}
      </span>

      {timeInCorner ? (
        <>
          <span className={cn(TEXT_CLASS, tone, 'whitespace-pre-wrap break-words')}>{body}</span>
          <MessageBubbleTimestamp createdAt={createdAt} isOutgoing={isOutgoing} layout="below" />
        </>
      ) : (
        <span className={cn('inline-block', CONVERSATION_BUBBLE_WRAP, TEXT_CLASS, tone)}>
          <span className="whitespace-pre-wrap break-words">{body}</span>
          {'\u00a0'}
          <MessageBubbleTimestamp createdAt={createdAt} isOutgoing={isOutgoing} layout="embedded" />
        </span>
      )}
    </div>
  );
}

export function MessageBubble({
  message,
  isOutgoing,
  createdAt,
  isGroupChat = false,
  isLastInSenderCluster = true,
}: {
  message: Pick<RequestMessage, 'body'>;
  isOutgoing: boolean;
  createdAt?: string | null;
  isGroupChat?: boolean;
  isLastInSenderCluster?: boolean;
}) {
  const sharedLocation = parseSharedLocationMessageBody(message.body);
  if (sharedLocation) {
    return (
      <SharedLocationMessageBubble
        position={sharedLocation}
        isOutgoing={isOutgoing}
        createdAt={createdAt}
        isGroupChat={isGroupChat}
        isLastInSenderCluster={isLastInSenderCluster}
      />
    );
  }

  return (
    <div
      className={cn(
        messageBubbleShellClassName({ isOutgoing, isGroupChat, isLastInSenderCluster }),
        CONVERSATION_BUBBLE_WRAP,
        CONVERSATION_BUBBLE_Y,
        CONVERSATION_BUBBLE_X,
      )}
    >
      {message.body ? (
        createdAt ? (
          <MessageBubbleBodyWithTime
            body={message.body}
            createdAt={createdAt}
            isOutgoing={isOutgoing}
          />
        ) : (
          <span className={cn(TEXT_CLASS, messageTextTone(isOutgoing))}>{message.body}</span>
        )
      ) : null}
    </div>
  );
}