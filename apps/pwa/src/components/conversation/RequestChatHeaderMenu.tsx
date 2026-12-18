'use client';

import { useMemo } from 'react';

import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import { requestChatHeaderMenuActions } from '@/features/requests/request-chat-header-menu';

export function RequestChatHeaderMenu({
  viewerIsOwner,
  chatAccessMode,
  onGoToRequest,
  onRequestCloseChat,
  onReopenChat,
  onRequestDelete,
}: {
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
      menuActions={menuActions}
      accessibilityLabel="Request chat options"
    />
  );
}