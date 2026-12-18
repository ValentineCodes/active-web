import type { Database } from '@/lib/supabase/database.types';
import {
  overflowMenuIcons,
  type OverflowMenuAction,
} from '@/features/social/overflow-menu-actions';

export type RequestChatAccessMode = Database['public']['Enums']['gist_chat_access_mode'];

export const REQUEST_CHAT_MEMBER_DELETE_LABEL = 'Delete';

export function requestChatHeaderMenuActions(input: {
  viewerIsOwner: boolean;
  chatAccessMode: RequestChatAccessMode | null | undefined;
  onGoToRequest: () => void;
  onRequestCloseChat: () => void;
  onReopenChat: () => void;
  onRequestDelete: () => void;
}): OverflowMenuAction[] {
  const actions: OverflowMenuAction[] = [
    {
      label: 'Go to request',
      icon: 'open-outline',
      onPress: input.onGoToRequest,
    },
  ];

  if (input.viewerIsOwner) {
    if (input.chatAccessMode === 'closed') {
      actions.push({
        label: 'Reopen chat',
        icon: 'chatbubbles-outline',
        onPress: input.onReopenChat,
      });
    } else {
      actions.push({
        label: 'Close chat',
        icon: 'lock-closed-outline',
        onPress: input.onRequestCloseChat,
        destructive: true,
      });
    }
  }

  actions.push({
    label: REQUEST_CHAT_MEMBER_DELETE_LABEL,
    icon: overflowMenuIcons.delete,
    onPress: input.onRequestDelete,
    destructive: true,
  });

  return actions;
}