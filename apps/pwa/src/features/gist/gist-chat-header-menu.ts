import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';

export function gistChatGoToGistsMenuAction(onGoToGists: () => void): OverflowMenuAction {
  return {
    label: 'Go to Gists',
    icon: 'open-outline',
    onPress: onGoToGists,
  };
}