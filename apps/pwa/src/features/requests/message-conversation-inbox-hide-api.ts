import { supabase } from '@/lib/supabase/client';

export async function hideMessageConversationFromInbox(conversationId: string): Promise<void> {
  const { error } = await supabase.rpc('hide_message_conversation_from_inbox', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
}

export async function clearMessageConversationInboxHidden(conversationId: string): Promise<void> {
  const { error } = await supabase.rpc('clear_message_conversation_inbox_hidden', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
}