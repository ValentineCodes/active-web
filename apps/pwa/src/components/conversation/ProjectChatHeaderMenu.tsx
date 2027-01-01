'use client';

import { useMemo } from 'react';

import { withMuteAction } from '@/features/requests/conversation-mute-api';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';
import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import { projectChatHeaderMenuActions } from '@/features/projects/project-chat-header-menu';

export function ProjectChatHeaderMenu({
  muteAction,
  onGoToProject,
  onRequestDelete,
}: {
  muteAction?: OverflowMenuAction | null;
  onGoToProject: () => void;
  onRequestDelete: () => void;
}) {
  const menuActions = useMemo(
    () => projectChatHeaderMenuActions({ onGoToProject, onRequestDelete }),
    [onGoToProject, onRequestDelete],
  );

  return (
    <PostOverflowMenuButton
      crossAlign="center"
      menuActions={withMuteAction(menuActions, muteAction)}
      accessibilityLabel="Project chat options"
    />
  );
}