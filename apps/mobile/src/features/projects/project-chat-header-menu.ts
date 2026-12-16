import type { RequestChatHeaderMenuAction } from '@/features/requests/request-chat-header-menu';

export function projectChatHeaderMenuActions(input: {
  onGoToProject: () => void;
}): RequestChatHeaderMenuAction[] {
  return [
    {
      label: 'Go to project',
      onPress: input.onGoToProject,
    },
  ];
}