'use client';

import { useMemo } from 'react';

import { withMuteAction } from '@/features/requests/conversation-mute-api';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';
import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import { requestChatHeaderMenuActions } from '@/features/requests/request-chat-header-menu';

export function RequestChatHeaderMenu({
  muteAction,
  viewerIsOwner,
  chatAccessMode,
  onGoToRequest,
  onRequestCloseChat,
  onReopenChat,
  onRequestDelete,
}: {
  muteAction?: OverflowMenuAction | null;
  viewerIsOwner: boolean;
  chatAccessMode: Parameters<typeof requestChatHeaderMenuActions>[0]['chatAccessMode'];
  onGoToRequest: () => void;
  onRequestCloseChat: () => void;
  onReopenChat: () => void;
  onRequestDelete: () => void;
}) {
  const menuActions = useMemo(
    () =>
      requestChatHeaderMenuActions({
        viewerIsOwner,
        chatAccessMode,
        onGoToRequest,
        onRequestCloseChat,
        onReopenChat,
        onRequestDelete,
      }),
    [chatAccessMode, onGoToRequest, onReopenChat, onRequestCloseChat, onRequestDelete, viewerIsOwner],
  );

  return (
    <PostOverflowMenuButton
      crossAlign="center"
      menuActions={withMuteAction(menuActions, muteAction)}
      accessibilityLabel="Request chat options"
    />
  );
}