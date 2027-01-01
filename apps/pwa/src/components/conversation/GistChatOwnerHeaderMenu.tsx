'use client';

import { useMemo } from 'react';

import { withMuteAction } from '@/features/requests/conversation-mute-api';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';
import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import {
  gistChatOwnerHeaderMenuActions,
  type GistChatAccessMode,
} from '@/features/gist/gist-chat-owner-header-menu';

export function GistChatOwnerHeaderMenu({
  muteAction,
  onGoToGists,
  chatAccessMode,
  onRequestCloseChat,
  onReopenChat,
}: {
  muteAction?: OverflowMenuAction | null;
  onGoToGists: () => void;
  chatAccessMode: GistChatAccessMode | null | undefined;
  onRequestCloseChat: () => void;
  onReopenChat: () => void;
}) {
  const menuActions = useMemo(
    () =>
      gistChatOwnerHeaderMenuActions({
        onGoToGists,
        chatAccessMode,
        onRequestCloseChat,
        onReopenChat,
      }),
    [chatAccessMode, onGoToGists, onRequestCloseChat, onReopenChat],
  );

  return (
    <PostOverflowMenuButton
      crossAlign="center"
      menuActions={withMuteAction(menuActions, muteAction)}
      accessibilityLabel="Gist chat options"
    />
  );
}