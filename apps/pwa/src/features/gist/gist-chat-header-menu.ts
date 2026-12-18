import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';

export function gistChatGoToGistsMenuAction(onGoToGists: () => void): OverflowMenuAction {
  return {
    label: 'Go to Gist',
    icon: 'open-outline',
    onPress: onGoToGists,
  };
}