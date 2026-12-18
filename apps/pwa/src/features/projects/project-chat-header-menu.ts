import {
  overflowMenuIcons,
  type OverflowMenuAction,
} from '@/features/social/overflow-menu-actions';

export const PROJECT_CHAT_DELETE_LABEL = 'Delete';

export function projectChatHeaderMenuActions(input: {
  onGoToProject: () => void;
  onRequestDelete: () => void;
}): OverflowMenuAction[] {
  return [
    {
      label: 'Go to project',
      icon: 'briefcase-outline',
      onPress: input.onGoToProject,
    },
    {
      label: PROJECT_CHAT_DELETE_LABEL,
      icon: overflowMenuIcons.delete,
      onPress: input.onRequestDelete,
      destructive: true,
    },
  ];
}