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
}: {
  viewerIsOwner: boolean;
  chatAccessMode: Parameters<typeof requestChatHeaderMenuActions>[0]['chatAccessMode'];
  onGoToRequest: () => void;
  onRequestCloseChat: () => void;
  onReopenChat: () => void;
}) {
  const menuActions = useMemo(
    () =>
      requestChatHeaderMenuActions({
        viewerIsOwner,
        chatAccessMode,
        onGoToRequest,
        onRequestCloseChat,
        onReopenChat,
      }),
    [chatAccessMode, onGoToRequest, onReopenChat, onRequestCloseChat, viewerIsOwner],
  );

  return (
    <PostOverflowMenuButton
      crossAlign="center"
      menuActions={menuActions}
      accessibilityLabel="Request chat options"
    />
  );
}