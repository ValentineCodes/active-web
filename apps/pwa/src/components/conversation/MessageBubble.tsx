'use client';

import { useLayoutEffect, useRef, useState } from 'react';

import { MessageBubbleDeliveryStatus } from '@/components/conversation/MessageBubbleDeliveryStatus';
import { SharedLocationMessageBubble } from '@/components/conversation/SharedLocationMessageBubble';
import type {
  OutboundMessageDeliveryState,
  RequestMessage,
} from '@/features/requests/conversation-message-model';
import { parseSharedLocationMessageBody } from '@/features/requests/conversation-shared-location';
import {
  GroupChatBubbleBottomReactionRow,
  GroupChatBubbleReactionOverlay,
  groupChatReactionBubbleDataAttribute,
  groupChatShortTextMaxVisibleReactionChips,
} from '@/components/conversation/GroupChatMessageReactionChips';
import type { GroupChatReactionChip } from '@/features/gist/group-chat-emoji-reactions';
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
  isGroupChat,
  gistReactionChips,
  onGistReactionOpen,
  italicBody,
  outboundDeliveryState,
}: {
  body: string;
  createdAt: string;
  isOutgoing: boolean;
  isGroupChat: boolean;
  gistReactionChips?: GroupChatReactionChip[];
  onGistReactionOpen?: () => void;
  italicBody?: boolean;
  outboundDeliveryState?: OutboundMessageDeliveryState;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const [timeInCorner, setTimeInCorner] = useState(false);
  const tone = messageTextTone(isOutgoing);
  const bodyTypography = cn(TEXT_CLASS, tone, italicBody && 'italic');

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
          <span className={cn(bodyTypography, 'whitespace-pre-wrap break-words')}>{body}</span>
          <GroupChatBubbleBottomReactionRow
            chips={gistReactionChips}
            isGroupChat={isGroupChat}
            timestamp={
              <MessageBubbleDeliveryStatus
                createdAt={createdAt}
                isOutgoing={isOutgoing}
                outboundDeliveryState={outboundDeliveryState}
                layout="below"
              />
            }
          />
        </>
      ) : (
        <>
          <span className={cn('inline-block', CONVERSATION_BUBBLE_WRAP, bodyTypography)}>
            <span className="whitespace-pre-wrap break-words">{body}</span>
            {'\u00a0'}
            <MessageBubbleDeliveryStatus
              createdAt={createdAt}
              isOutgoing={isOutgoing}
              outboundDeliveryState={outboundDeliveryState}
              layout="embedded"
            />
          </span>
        </>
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
  gistReactionChips,
  onGistReactionOpen,
  blockedSenderPlaceholder = false,
  outboundDeliveryState,
}: {
  message: Pick<RequestMessage, 'body'>;
  isOutgoing: boolean;
  createdAt?: string | null;
  isGroupChat?: boolean;
  isLastInSenderCluster?: boolean;
  gistReactionChips?: GroupChatReactionChip[];
  onGistReactionOpen?: () => void;
  blockedSenderPlaceholder?: boolean;
  outboundDeliveryState?: OutboundMessageDeliveryState;
}) {
  const showGistChips = isGroupChat && (gistReactionChips?.length ?? 0) > 0;
  const maxVisibleReactionChips = groupChatShortTextMaxVisibleReactionChips(message.body);
  const sharedLocation = blockedSenderPlaceholder
    ? null
    : parseSharedLocationMessageBody(message.body);
  if (sharedLocation) {
    return (
      <SharedLocationMessageBubble
        position={sharedLocation}
        isOutgoing={isOutgoing}
        createdAt={createdAt}
        isGroupChat={isGroupChat}
        isLastInSenderCluster={isLastInSenderCluster}
        gistReactionChips={gistReactionChips}
        onGistReactionOpen={onGistReactionOpen}
        outboundDeliveryState={outboundDeliveryState}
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
        'relative',
        groupChatReactionBubbleDataAttribute(),
      )}
    >
      {message.body ? (
        createdAt ? (
          <MessageBubbleBodyWithTime
            body={message.body}
            createdAt={createdAt}
            isOutgoing={isOutgoing}
            isGroupChat={isGroupChat}
            gistReactionChips={gistReactionChips}
            onGistReactionOpen={onGistReactionOpen}
            italicBody={blockedSenderPlaceholder}
            outboundDeliveryState={outboundDeliveryState}
          />
        ) : (
          <span
            className={cn(
              TEXT_CLASS,
              messageTextTone(isOutgoing),
              blockedSenderPlaceholder && 'italic',
            )}
          >
            {message.body}
          </span>
        )
      ) : null}
      {showGistChips ? (
        <GroupChatBubbleReactionOverlay
          chips={gistReactionChips}
          isGroupChat={isGroupChat}
          onOpenReactions={onGistReactionOpen}
          maxVisibleChips={maxVisibleReactionChips}
        />
      ) : null}
    </div>
  );
}