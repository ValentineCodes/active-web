'use client';

import { useMemo } from 'react';

import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import {
  gistChatOwnerHeaderMenuActions,
  type GistChatAccessMode,
} from '@/features/gist/gist-chat-owner-header-menu';

export function GistChatOwnerHeaderMenu({
  chatAccessMode,
  onCloseChat,
  onReopenChat,
}: {
  chatAccessMode: GistChatAccessMode | null | undefined;
  onCloseChat: () => void;
  onReopenChat: () => void;
}) {
  const menuActions = useMemo(
    () =>
      gistChatOwnerHeaderMenuActions({
        chatAccessMode,
        onCloseChat,
        onReopenChat,
      }),
    [chatAccessMode, onCloseChat, onReopenChat],
  );

  return (
    <PostOverflowMenuButton
      menuActions={menuActions}
      accessibilityLabel="Gist chat options"
    />
  );
}