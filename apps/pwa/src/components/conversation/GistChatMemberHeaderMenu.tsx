'use client';

import { useMemo } from 'react';

import { withMuteAction } from '@/features/requests/conversation-mute-api';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';
import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import { gistChatGoToGistsMenuAction } from '@/features/gist/gist-chat-header-menu';
import { gistChatMemberHeaderMenuActions } from '@/features/gist/gist-chat-member-header-menu';

export function GistChatMemberHeaderMenu({
  muteAction,
  onGoToGists,
  onRequestDelete,
}: {
  muteAction?: OverflowMenuAction | null;
  onGoToGists: () => void;
  onRequestDelete?: () => void;
}) {
  const menuActions = useMemo(
    () =>
      onRequestDelete
        ? gistChatMemberHeaderMenuActions({ onGoToGists, onRequestDelete })
        : [gistChatGoToGistsMenuAction(onGoToGists)],
    [onGoToGists, onRequestDelete],
  );

  return (
    <PostOverflowMenuButton
      crossAlign="center"
      menuActions={withMuteAction(menuActions, muteAction)}
      accessibilityLabel="Gist chat options"
    />
  );
}