'use client';

import type { ReactNode } from 'react';

import { useGroupChatMessageLongPress } from '@/components/conversation/use-group-chat-message-long-press';
import { Avatar } from '@/components/ui/Avatar';

const INCOMING_AVATAR_COLUMN_CLASS = 'w-10 shrink-0';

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
        className={`${INCOMING_AVATAR_COLUMN_CLASS} flex flex-col justify-end`}
        aria-hidden={!showSenderAvatar}
      >
        {showSenderAvatar ? (
          <button
            type="button"
            onClick={openProfile}
            className="block leading-none active:opacity-80"
            aria-label={`View ${label}'s profile`}
          >
            <Avatar path={senderAvatarPath} name={senderDisplayName ?? label} size="sm" />
          </button>
        ) : null}
      </div>
      <div className="flex min-w-0 max-w-[calc(100%-3rem)] flex-col items-start gap-0.5">
        {showSenderName ? (
          <button
            type="button"
            onClick={openProfile}
            className="px-1 text-left text-xs font-semibold text-brand active:opacity-80"
          >
            {label}
          </button>
        ) : null}
        {bubble}
      </div>
    </div>
  );
}