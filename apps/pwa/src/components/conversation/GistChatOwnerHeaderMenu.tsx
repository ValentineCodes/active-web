'use client';

import { useMemo } from 'react';

import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import {
  gistChatOwnerHeaderMenuActions,
  type GistChatAccessMode,
} from '@/features/gist/gist-chat-owner-header-menu';

export function GistChatOwnerHeaderMenu({
  chatAccessMode,
  onRequestCloseChat,
  onReopenChat,
}: {
  chatAccessMode: GistChatAccessMode | null | undefined;
  onRequestCloseChat: () => void;
  onReopenChat: () => void;
}) {
  const menuActions = useMemo(
    () =>
      gistChatOwnerHeaderMenuActions({
        chatAccessMode,
        onRequestCloseChat,
        onReopenChat,
      }),
    [chatAccessMode, onRequestCloseChat, onReopenChat],
  );

  return (
    <PostOverflowMenuButton
      crossAlign="center"
      menuActions={menuActions}
      accessibilityLabel="Gist chat options"
    />
  );
}