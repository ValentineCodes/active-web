'use client';

import type { ReactNode } from 'react';

import { GistGroupMessageAvatar } from '@/components/conversation/GistGroupMessageAvatar';
import { AvatarWithViewer } from '@/components/profile/AvatarWithViewer';
import { IconButton } from '@/components/ui/IconButton';
import type { GistPostFeel } from '@/features/gist/gist-post-feel';
import { isProjectGroupConversation } from '@/features/projects/project-group-chat-display';

export function ConversationHeader({
  counterpartyName,
  counterpartyAvatarPath,
  requestTitle,
  groupMemberSubtitle,
  isGistGroupChat = false,
  gistFeel,
  statusLabel,
  onBack,
  actions,
}: {
  counterpartyName: string | null;
  counterpartyAvatarPath: string | null;
  requestTitle: string;
  /** Comma-separated member names for project / gist group chats. */
  groupMemberSubtitle?: string | null;
  isGistGroupChat?: boolean;
  gistFeel?: GistPostFeel | null;
  statusLabel?: string | null;
  onBack: () => void;
  actions?: ReactNode;
}) {
  const isProjectGroup = isProjectGroupConversation(counterpartyName);
  const isGroupStyleHeader = isProjectGroup || isGistGroupChat;
  const headline = isGroupStyleHeader
    ? requestTitle
    : (counterpartyName?.trim().split(/\s+/)[0] ?? 'Chat');
  const subtitle = isGroupStyleHeader
    ? groupMemberSubtitle?.trim() || undefined
    : requestTitle;

  return (
    <header className="shrink-0 border-b border-hairline bg-canvas px-2 pb-3 pt-1">
      <div className="flex min-h-12 flex-row items-center gap-1">
        <div className="shrink-0 self-center">
          <IconButton icon="chevron-back" accessibilityLabel="Go back" onClick={onBack} />
        </div>
        <div className="flex min-w-0 flex-1 flex-row items-center gap-3">
          {isGistGroupChat ? (
            <div className="shrink-0 self-center">
              <GistGroupMessageAvatar feel={gistFeel} />
            </div>
          ) : !isProjectGroup ? (
            <div className="shrink-0 self-center">
              <AvatarWithViewer path={counterpartyAvatarPath} name={counterpartyName} size="sm" />
            </div>
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
            <p className="truncate text-base font-bold leading-5 text-ink">{headline}</p>
            {subtitle ? (
              <p className="truncate text-sm leading-5 text-muted">{subtitle}</p>
            ) : null}
            {statusLabel ? (
              <p className="truncate text-xs leading-4 text-muted">{statusLabel}</p>
            ) : null}
          </div>
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-row items-center self-center">{actions}</div>
        ) : null}
      </div>
    </header>
  );
}