'use client';

import { useLayoutEffect, useRef, useState } from 'react';

import { MessageBubbleTimestamp } from '@/components/conversation/MessageBubbleTimestamp';
import { SharedLocationMessageBubble } from '@/components/conversation/SharedLocationMessageBubble';
import type { RequestMessage } from '@/features/requests/conversation-message-model';
import { parseSharedLocationMessageBody } from '@/features/requests/conversation-shared-location';
import { GroupChatBubbleBottomReactionRow } from '@/components/conversation/GroupChatMessageReactionChips';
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
  onGistReactionChipPress,
  italicBody,
}: {
  body: string;
  createdAt: string;
  isOutgoing: boolean;
  isGroupChat: boolean;
  gistReactionChips?: GroupChatReactionChip[];
  onGistReactionChipPress?: (emoji: string) => void;
  italicBody?: boolean;
}) {
  const showGistChips = isGroupChat && (gistReactionChips?.length ?? 0) > 0;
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
            onToggleEmoji={onGistReactionChipPress}
            timestamp={
              <MessageBubbleTimestamp
                createdAt={createdAt}
                isOutgoing={isOutgoing}
                layout={showGistChips ? 'embedded' : 'below'}
              />
            }
          />
        </>
      ) : (
        <>
          <span className={cn('inline-block', CONVERSATION_BUBBLE_WRAP, bodyTypography)}>
            <span className="whitespace-pre-wrap break-words">{body}</span>
            {!showGistChips ? (
              <>
                {'\u00a0'}
                <MessageBubbleTimestamp
                  createdAt={createdAt}
                  isOutgoing={isOutgoing}
                  layout="embedded"
                />
              </>
            ) : null}
          </span>
          {showGistChips ? (
            <GroupChatBubbleBottomReactionRow
              chips={gistReactionChips}
              isGroupChat={isGroupChat}
              onToggleEmoji={onGistReactionChipPress}
              timestamp={
                <MessageBubbleTimestamp
                  createdAt={createdAt}
                  isOutgoing={isOutgoing}
                  layout="embedded"
                />
              }
            />
          ) : null}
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
  onGistReactionChipPress,
  blockedSenderPlaceholder = false,
}: {
  message: Pick<RequestMessage, 'body'>;
  isOutgoing: boolean;
  createdAt?: string | null;
  isGroupChat?: boolean;
  isLastInSenderCluster?: boolean;
  gistReactionChips?: GroupChatReactionChip[];
  onGistReactionChipPress?: (emoji: string) => void;
  blockedSenderPlaceholder?: boolean;
}) {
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
        onGistReactionChipPress={onGistReactionChipPress}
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
            onGistReactionChipPress={onGistReactionChipPress}
            italicBody={blockedSenderPlaceholder}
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
    </div>
  );
}