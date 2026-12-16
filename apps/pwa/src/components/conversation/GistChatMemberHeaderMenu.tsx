'use client';

import { useMemo } from 'react';

import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import { gistChatMemberHeaderMenuActions } from '@/features/gist/gist-chat-member-header-menu';

export function GistChatMemberHeaderMenu({
  onRequestDelete,
}: {
  onRequestDelete: () => void;
}) {
  const menuActions = useMemo(
    () => gistChatMemberHeaderMenuActions({ onRequestDelete }),
    [onRequestDelete],
  );

  return (
    <PostOverflowMenuButton
      crossAlign="center"
      menuActions={menuActions}
      accessibilityLabel="Gist chat options"
    />
  );
}