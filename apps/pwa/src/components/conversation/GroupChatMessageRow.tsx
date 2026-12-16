'use client';

import type { ReactNode } from 'react';

import { GroupChatMessageOverflowMenu } from '@/components/conversation/GroupChatMessageOverflowMenu';
import { Avatar } from '@/components/ui/Avatar';
import { cn } from '@/lib/cn';

function BubbleAndMenu({
  messageId,
  isOutgoing,
  menu,
  menuOpen,
  onMenuOpenChange,
  children,
}: {
  messageId: string;
  isOutgoing: boolean;
  menu: React.ComponentProps<typeof GroupChatMessageOverflowMenu>['actions'] | null;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 max-w-full items-end gap-0.5',
        isOutgoing ? 'w-max flex-row-reverse' : 'w-max flex-row',
      )}
    >
      <div className="min-w-0 max-w-full">{children}</div>
      {menu ? (
        <GroupChatMessageOverflowMenu
          messageId={messageId}
          actions={menu}
          align={isOutgoing ? 'end' : 'start'}
          isOpen={menuOpen}
          onOpenChange={onMenuOpenChange}
        />
      ) : null}
    </div>
  );
}

export function GroupChatMessageRow({
  messageId,
  senderId,
  senderDisplayName,
  senderAvatarPath,
  isOutgoing,
  onOpenSenderProfile,
  menu,
  menuOpen,
  onMenuOpenChange,
  children,
}: {
  messageId: string;
  senderId: string;
  senderDisplayName: string | null;
  senderAvatarPath: string | null;
  isOutgoing: boolean;
  onOpenSenderProfile: (senderId: string) => void;
  menu: React.ComponentProps<typeof GroupChatMessageOverflowMenu>['actions'] | null;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const label = senderDisplayName?.trim() || 'Member';

  const openProfile = () => onOpenSenderProfile(senderId);

  if (isOutgoing) {
    return (
      <div className="flex w-full justify-end">
        <BubbleAndMenu
          messageId={messageId}
          isOutgoing
          menu={menu}
          menuOpen={menuOpen}
          onMenuOpenChange={onMenuOpenChange}
        >
          {children}
        </BubbleAndMenu>
      </div>
    );
  }

  return (
    <div className="flex w-full max-w-full gap-2">
      <button
        type="button"
        onClick={openProfile}
        className="mt-5 shrink-0 active:opacity-80"
        aria-label={`View ${label}'s profile`}
      >
        <Avatar path={senderAvatarPath} name={senderDisplayName ?? label} size="sm" />
      </button>

      <div className="flex min-w-0 max-w-[calc(100%-2.5rem)] flex-col items-start gap-0.5">
        <button
          type="button"
          onClick={openProfile}
          className="px-1 text-left text-xs font-semibold text-brand active:opacity-80"
        >
          {label}
        </button>
        <BubbleAndMenu
          messageId={messageId}
          isOutgoing={false}
          menu={menu}
          menuOpen={menuOpen}
          onMenuOpenChange={onMenuOpenChange}
        >
          {children}
        </BubbleAndMenu>
      </div>
    </div>
  );
}