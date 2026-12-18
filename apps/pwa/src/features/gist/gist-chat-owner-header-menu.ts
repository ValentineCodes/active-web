import { gistChatGoToGistsMenuAction } from '@/features/gist/gist-chat-header-menu';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';
import type { Database } from '@/lib/supabase/database.types';

export type GistChatAccessMode = Database['public']['Enums']['gist_chat_access_mode'];

export function gistChatOwnerHeaderMenuActions(input: {
  onGoToGists: () => void;
  chatAccessMode: GistChatAccessMode | null | undefined;
  onRequestCloseChat: () => void;
  onReopenChat: () => void;
}): OverflowMenuAction[] {
  const actions: OverflowMenuAction[] = [gistChatGoToGistsMenuAction(input.onGoToGists)];

  if (input.chatAccessMode === 'closed') {
    actions.push({
      label: 'Reopen chat',
      icon: 'chatbubbles-outline',
      onPress: input.onReopenChat,
    });
    return actions;
  }

  actions.push({
    label: 'Close chat',
    icon: 'lock-closed-outline',
    onPress: input.onRequestCloseChat,
    destructive: true,
  });

  return actions;
}