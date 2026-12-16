import type { Database } from '@/lib/supabase/database.types';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';

export type RequestChatAccessMode = Database['public']['Enums']['gist_chat_access_mode'];

export function requestChatHeaderMenuActions(input: {
  viewerIsOwner: boolean;
  chatAccessMode: RequestChatAccessMode | null | undefined;
  onGoToRequest: () => void;
  onRequestCloseChat: () => void;
  onReopenChat: () => void;
}): OverflowMenuAction[] {
  const actions: OverflowMenuAction[] = [
    {
      label: 'Go to request',
      icon: 'open-outline',
      onPress: input.onGoToRequest,
    },
  ];

  if (!input.viewerIsOwner) {
    return actions;
  }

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