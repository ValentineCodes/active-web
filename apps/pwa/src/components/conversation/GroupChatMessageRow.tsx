'use client';

import type { ReactNode } from 'react';

import { groupChatSenderNameColor } from '@/components/conversation/group-chat-sender-name-color';
import { useGroupChatMessageLongPress } from '@/components/conversation/use-group-chat-message-long-press';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/cn';

/** Incoming group cluster avatar column (matches Avatar `xxs` = 30px). */
const INCOMING_CLUSTER_AVATAR_PX = 30;

function MessageBubbleActionsTarget({
  onOpenActions,
  children,
}: {
  onOpenActions: () => void;
  children: ReactNode;
}) {
  const { pressing, ...longPress } = useGroupChatMessageLongPress(onOpenActions, true);

  return (
    <div
      className={cn(
        'min-w-0 w-fit max-w-full touch-pan-y',
        pressing ? 'select-none [&_*]:active:!opacity-100' : 'select-text',
      )}
      style={{
        WebkitTapHighlightColor: 'transparent',
        WebkitTouchCallout: 'none',
      }}
      {...longPress}
    >
      {children}
    </div>
  );
}

export function GroupChatMessageRow({
  senderId,
  senderDisplayName,
  senderAvatarPath,
  isOutgoing,
  showSenderName = true,
  showSenderAvatar = true,
  onOpenSenderProfile,
  onOpenMessageActions,
  children,
}: {
  senderId: string;
  senderDisplayName: string | null;
  senderAvatarPath: string | null;
  isOutgoing: boolean;
  showSenderName?: boolean;
  showSenderAvatar?: boolean;
  onOpenSenderProfile: (senderId: string) => void | Promise<void>;
  onOpenMessageActions: () => void;
  children: ReactNode;
}) {
  const label = senderDisplayName?.trim() || 'Member';
  const senderNameColor = groupChatSenderNameColor(senderId);

  const openProfile = () => onOpenSenderProfile(senderId);

  const bubble = (
    <MessageBubbleActionsTarget onOpenActions={onOpenMessageActions}>
      {children}
    </MessageBubbleActionsTarget>
  );

  if (isOutgoing) {
    return <div className="flex w-full justify-end">{bubble}</div>;
  }

  return (
    <div className="flex w-full max-w-full items-stretch gap-2">
      <div
        className="flex shrink-0 flex-col justify-end"
        style={{ width: INCOMING_CLUSTER_AVATAR_PX }}
        aria-hidden={!showSenderAvatar}
      >
        {showSenderAvatar ? (
          <button
            type="button"
            onClick={openProfile}
            className="block leading-none active:opacity-80"
            aria-label={`View ${label}'s profile`}
          >
            <Avatar path={senderAvatarPath} name={senderDisplayName ?? label} size="xxs" />
          </button>
        ) : null}
      </div>
      <div className="flex min-w-0 max-w-[calc(100%-30px-0.5rem)] flex-col items-start gap-0.5">
        {showSenderName ? (
          <button
            type="button"
            onClick={openProfile}
            className="px-1 text-left text-xs font-semibold active:opacity-80"
            style={{ color: senderNameColor }}
          >
            {label}
          </button>
        ) : null}
        {bubble}
      </div>
    </div>
  );
}