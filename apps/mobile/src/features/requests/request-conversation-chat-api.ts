import type { Database } from '@/lib/supabase/database.types';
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

export async function reportRequestChatMessage(
  messageId: string,
  reason: Database['public']['Enums']['marketplace_content_report_reason'],
  description = '',
): Promise<string> {
  const { data, error } = await supabase.rpc('report_marketplace_content', {
    p_subject_type: 'request_chat_message',
    p_subject_id: messageId,
    p_reason: reason,
    p_description: description,
  });
  if (error) throw error;
  return data as string;
}