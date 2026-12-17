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
  const longPress = useGroupChatMessageLongPress(onOpenActions, true);

  return (
    <div
      className="min-w-0 w-fit max-w-full touch-pan-y select-text"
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
  reserveIncomingAvatarGutter = false,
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
  /** Keeps bubble horizontal alignment in multi-message clusters when the avatar is only on the last row. */
  reserveIncomingAvatarGutter?: boolean;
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

  const incomingAvatarColumn = showSenderAvatar || reserveIncomingAvatarGutter;

  return (
    <div className={cn('flex w-full max-w-full items-stretch', incomingAvatarColumn && 'gap-2')}>
      {showSenderAvatar ? (
        <div
          className="flex shrink-0 flex-col justify-end"
          style={{ width: INCOMING_CLUSTER_AVATAR_PX }}
        >
          <button
            type="button"
            onClick={openProfile}
            className="block leading-none active:opacity-80"
            aria-label={`View ${label}'s profile`}
          >
            <Avatar path={senderAvatarPath} name={senderDisplayName ?? label} size="xxs" />
          </button>
        </div>
      ) : reserveIncomingAvatarGutter ? (
        <div aria-hidden className="shrink-0" style={{ width: INCOMING_CLUSTER_AVATAR_PX }} />
      ) : null}
      <div
        className={cn(
          'flex min-w-0 flex-col items-start gap-0.5',
          incomingAvatarColumn ? 'max-w-[calc(100%-30px-0.5rem)]' : 'max-w-full',
        )}
      >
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