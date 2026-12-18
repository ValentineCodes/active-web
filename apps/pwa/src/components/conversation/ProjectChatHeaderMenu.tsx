'use client';

import { useMemo } from 'react';

import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import { projectChatHeaderMenuActions } from '@/features/projects/project-chat-header-menu';

export function ProjectChatHeaderMenu({
  onGoToProject,
  onRequestDelete,
}: {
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
      menuActions={menuActions}
      accessibilityLabel="Project chat options"
    />
  );
}