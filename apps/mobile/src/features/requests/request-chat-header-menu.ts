import type { Database } from '@/lib/supabase/database.types';

export type RequestChatHeaderMenuAction = {
  label: string;
  onPress: () => void;
  destructive?: boolean;
};

export type RequestChatAccessMode = Database['public']['Enums']['gist_chat_access_mode'];

export function requestChatHeaderMenuActions(input: {
  viewerIsOwner: boolean;
  chatAccessMode: RequestChatAccessMode | null | undefined;
  onGoToRequest: () => void;
  onRequestCloseChat: () => void;
  onReopenChat: () => void;
}): RequestChatHeaderMenuAction[] {
  const actions: RequestChatHeaderMenuAction[] = [
    {
      label: 'Go to request',
      onPress: input.onGoToRequest,
    },
  ];

  if (!input.viewerIsOwner) {
    return actions;
  }

  if (input.chatAccessMode === 'closed') {
    actions.push({
      label: 'Reopen chat',
      onPress: input.onReopenChat,
    });
    return actions;
  }

  actions.push({
    label: 'Close chat',
    onPress: input.onRequestCloseChat,
    destructive: true,
  });

  return actions;
}