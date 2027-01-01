'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { useHasSession } from '@/features/auth/use-user-id';
import type { OverflowMenuAction } from '@/features/social/overflow-menu-actions';
import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';

export function useMutedConversationIds(): ReadonlySet<string> {
  const enabled = useHasSession();
  const query = useQuery({
    queryKey: queryKeys.conversationMutes,
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('conversation_mutes').select('conversation_id');
      if (error) throw error;
      return data.map((row) => row.conversation_id);
    },
  });
  return new Set(query.data ?? []);
}

export function useSetConversationMuted() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { conversationId: string; muted: boolean }) => {
      const { error } = await supabase.rpc('set_conversation_muted', {
        p_conversation_id: input.conversationId,
        p_muted: input.muted,
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.conversationMutes }),
    onError: (_error, input) => {
      toast.error(input.muted ? 'Could not mute chat.' : 'Could not unmute chat.');
    },
  });
}

/** Unmute is always offered; mute only while the chat is open. */
export function conversationMuteMenuAction(input: {
  muted: boolean;
  chatOpen: boolean;
  onMute: () => void;
  onUnmute: () => void;
}): OverflowMenuAction | null {
  if (input.muted) {
    return { label: 'Unmute chat', icon: 'notifications-outline', onPress: input.onUnmute };
  }
  if (!input.chatOpen) return null;
  return { label: 'Mute chat', icon: 'notifications-off-outline', onPress: input.onMute };
}

/** Sits right after the "Go to …" action, ahead of the destructive ones. */
export function withMuteAction(
  actions: OverflowMenuAction[],
  mute: OverflowMenuAction | null | undefined,
): OverflowMenuAction[] {
  if (!mute) return actions;
  return [...actions.slice(0, 1), mute, ...actions.slice(1)];
}
