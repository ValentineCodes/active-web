import { gistChatGoToGistsMenuAction } from '@/features/gist/gist-chat-header-menu';
import {
  overflowMenuIcons,
  type OverflowMenuAction,
} from '@/features/social/overflow-menu-actions';

export const GIST_CHAT_MEMBER_DELETE_LABEL = 'Delete';

export function gistChatMemberHeaderMenuActions(input: {
  onGoToGists: () => void;
  onRequestDelete: () => void;
}): OverflowMenuAction[] {
  return [
    gistChatGoToGistsMenuAction(input.onGoToGists),
    {
      label: GIST_CHAT_MEMBER_DELETE_LABEL,
      icon: overflowMenuIcons.delete,
      onPress: input.onRequestDelete,
      destructive: true,
    },
  ];
}