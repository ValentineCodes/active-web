'use client';

import { useMemo } from 'react';

import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import { projectChatHeaderMenuActions } from '@/features/projects/project-chat-header-menu';

export function ProjectChatHeaderMenu({ onGoToProject }: { onGoToProject: () => void }) {
  const menuActions = useMemo(
    () => projectChatHeaderMenuActions({ onGoToProject }),
    [onGoToProject],
  );

  return (
    <PostOverflowMenuButton
      crossAlign="center"
      menuActions={menuActions}
      accessibilityLabel="Project chat options"
    />
  );
}