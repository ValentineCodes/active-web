import {
  overflowMenuIcons,
  type OverflowMenuAction,
} from '@/features/social/overflow-menu-actions';
import type { Database } from '@/lib/supabase/database.types';

export type GistChatAccessMode = Database['public']['Enums']['gist_chat_access_mode'];

export function gistChatOwnerHeaderMenuActions(input: {
  chatAccessMode: GistChatAccessMode | null | undefined;
  onRequestCloseChat: () => void;
  onReopenChat: () => void;
}): OverflowMenuAction[] {
  if (input.chatAccessMode === 'closed') {
    return [
      {
        label: 'Reopen chat',
        icon: 'chatbubbles-outline',
        onPress: input.onReopenChat,
      },
    ];
  }

  return [
    {
      label: 'Close chat',
      icon: 'lock-closed-outline',
      onPress: input.onRequestCloseChat,
      destructive: true,
    },
  ];
}