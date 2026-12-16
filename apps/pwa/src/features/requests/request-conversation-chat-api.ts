import { supabase } from '@/lib/supabase/client';

export async function closeRequestConversation(conversationId: string): Promise<void> {
  const { error } = await supabase.rpc('close_request_conversation', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
}

export async function reopenRequestConversation(conversationId: string): Promise<void> {
  const { error } = await supabase.rpc('reopen_request_conversation', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
}