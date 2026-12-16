import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';

export function projectChatHeaderMenuActions(input: {
  onGoToProject: () => void;
}): OverflowMenuAction[] {
  return [
    {
      label: 'Go to project',
      icon: 'briefcase-outline',
      onPress: input.onGoToProject,
    },
  ];
}