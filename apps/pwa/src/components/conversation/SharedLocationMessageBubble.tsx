'use client';

import {
  GroupChatBubbleBottomReactionRow,
  GroupChatBubbleReactionOverlay,
  groupChatReactionBubbleDataAttribute,
} from '@/components/conversation/GroupChatMessageReactionChips';
import { MessageBubbleDeliveryStatus } from '@/components/conversation/MessageBubbleDeliveryStatus';
import type { GroupChatReactionChip } from '@/features/gist/group-chat-emoji-reactions';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import {
  sharedLocationMapsUrl,
  SHARED_LOCATION_MESSAGE_LABEL,
} from '@/features/requests/conversation-shared-location';
import type { OutboundMessageDeliveryState } from '@/features/requests/conversation-message-model';
import type { Position } from '@/lib/geolocation';
import {
  CONVERSATION_BUBBLE_WRAP,
  CONVERSATION_BUBBLE_X,
  CONVERSATION_BUBBLE_Y,
  messageBubbleShellClassName,
} from '@/components/conversation/conversation-bubble-layout';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

export function SharedLocationMessageBubble({
  position,
  isOutgoing,
  createdAt,
  isGroupChat = false,
  isLastInSenderCluster = true,
  gistReactionChips,
  onGistReactionOpen,
  outboundDeliveryState,
}: {
  position: Position;
  isOutgoing: boolean;
  createdAt?: string | null;
  isGroupChat?: boolean;
  isLastInSenderCluster?: boolean;
  gistReactionChips?: GroupChatReactionChip[];
  onGistReactionOpen?: () => void;
  outboundDeliveryState?: OutboundMessageDeliveryState;
}) {
  const colors = useColors();
  const mapsUrl = sharedLocationMapsUrl(position);
  const showGistChips = isGroupChat && (gistReactionChips?.length ?? 0) > 0;

  return (
    <div className={cn(CONVERSATION_BUBBLE_WRAP, 'relative')}>
      <a
        href={mapsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          'relative flex flex-col active:opacity-90',
          messageBubbleShellClassName({ isOutgoing, isGroupChat, isLastInSenderCluster }),
          isOutgoing ? 'text-on-brand' : undefined,
          CONVERSATION_BUBBLE_X,
          createdAt ? cn(CONVERSATION_BUBBLE_Y, 'pb-1') : CONVERSATION_BUBBLE_Y,
          groupChatReactionBubbleDataAttribute(),
        )}
      >
        <span className="flex flex-row items-center gap-3">
          <span
            className={cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
              isOutgoing ? 'bg-on-brand/15' : 'bg-active-soft',
            )}
          >
            <IonIcon
              icon={ionIcons['location-outline']}
              size={22}
              color={isOutgoing ? colors.onBrand : colors.active}
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className={cn('block text-base font-semibold leading-5', isOutgoing ? 'text-on-brand' : 'text-ink')}>
              {SHARED_LOCATION_MESSAGE_LABEL.replace('📍 ', '')}
            </span>
            <span className={cn('block text-sm leading-5', isOutgoing ? 'text-on-brand/85' : 'text-muted')}>
              Open in Maps
            </span>
          </span>
          <IonIcon
            icon={ionIcons['navigate-outline']}
            size={20}
            color={isOutgoing ? colors.onBrand : colors.active}
          />
        </span>
        {createdAt || showGistChips ? (
          <GroupChatBubbleBottomReactionRow
            chips={gistReactionChips}
            isGroupChat={isGroupChat}
            timestamp={
              createdAt ? (
                <MessageBubbleDeliveryStatus
                  createdAt={createdAt}
                  isOutgoing={isOutgoing}
                  outboundDeliveryState={outboundDeliveryState}
                />
              ) : null
            }
          />
        ) : null}
        {showGistChips ? (
          <GroupChatBubbleReactionOverlay
            chips={gistReactionChips}
            isGroupChat={isGroupChat}
            onOpenReactions={onGistReactionOpen}
          />
        ) : null}
      </a>
    </div>
  );
}