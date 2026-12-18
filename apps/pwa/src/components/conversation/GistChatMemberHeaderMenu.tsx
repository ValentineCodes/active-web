'use client';

import { useMemo } from 'react';

import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import { gistChatMemberHeaderMenuActions } from '@/features/gist/gist-chat-member-header-menu';

export function GistChatMemberHeaderMenu({
  onGoToGists,
  onRequestDelete,
}: {
  onGoToGists: () => void;
  onRequestDelete: () => void;
}) {
  const menuActions = useMemo(
    () => gistChatMemberHeaderMenuActions({ onGoToGists, onRequestDelete }),
    [onGoToGists, onRequestDelete],
  );

  return (
    <PostOverflowMenuButton
      crossAlign="center"
      menuActions={menuActions}
      accessibilityLabel="Gist chat options"
    />
  );
}