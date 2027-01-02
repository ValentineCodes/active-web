import type { Database } from '@/lib/supabase/database.types';
import { supabase } from '@/lib/supabase/client';
import type { RequestMessage } from '@/features/requests/conversation-message-model';
import { parseRequestMessageAttachments } from '@/features/requests/conversation-message-model';
import type { Json } from '@/lib/supabase/database.types';

export type GistViewerReaction = Database['public']['Enums']['gist_viewer_reaction'];

type AroundRow =
  Database['public']['Functions']['list_conversation_messages_around']['Returns'][number];

function mapAroundRow(row: AroundRow): RequestMessage {
  return {
    id: row.message_id,
    senderId: row.sender_id,
    senderDisplayName: row.sender_display_name,
    senderAvatarPath: row.sender_avatar_path ?? null,
    messageType: row.message_type,
    body: row.body,
    metadata:
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? (row.metadata as RequestMessage['metadata'])
        : null,
    attachments: parseRequestMessageAttachments(row.attachments),
    createdAt: row.created_at,
    readAt: row.read_at,
    replyToMessageId: row.reply_to_message_id,
    quoteSnapshot:
      row.quote_snapshot && typeof row.quote_snapshot === 'object' && !Array.isArray(row.quote_snapshot)
        ? (row.quote_snapshot as RequestMessage['quoteSnapshot'])
        : null,
    reactions: parseReactions(row.reactions),
  };
}

function parseReactions(value: Json | null | undefined): RequestMessage['reactions'] {
  if (!value || !Array.isArray(value)) return [];
  const rows: NonNullable<RequestMessage['reactions']> = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const record = item as Record<string, Json | undefined>;
    if (typeof record.user_id === 'string' && typeof record.reaction === 'string') {
      rows.push({ user_id: record.user_id, reaction: record.reaction });
    }
  }
  return rows;
}

export async function joinGistChat(gistId: string): Promise<string> {
  const { data, error } = await supabase.rpc('join_gist_chat', { p_gist_id: gistId });
  if (error) throw error;
  return data as string;
}

export async function leaveGistChat(gistId: string): Promise<void> {
  const { error } = await supabase.rpc('leave_gist_chat', { p_gist_id: gistId });
  if (error) throw error;
}

export async function deleteGistGroupMessage(messageId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_gist_group_message', { p_message_id: messageId });
  if (error) throw error;
}

export async function setGistChatAccessMode(
  gistId: string,
  mode: Database['public']['Enums']['gist_chat_access_mode'],
): Promise<void> {
  const { error } = await supabase.rpc('set_gist_chat_access_mode', {
    p_gist_id: gistId,
    p_mode: mode,
  });
  if (error) throw error;
}

export async function reopenGistChat(gistId: string): Promise<void> {
  const { error } = await supabase.rpc('reopen_gist_chat', { p_gist_id: gistId });
  if (error) throw error;
}

export async function setGistChatPinnedMessage(
  gistId: string,
  messageId: string | null,
): Promise<void> {
  const { error } = await supabase.rpc('set_gist_chat_pinned_message', {
    p_gist_id: gistId,
    // Cleared with null per set_gist_chat_pinned_message in the database.
    p_message_id: messageId,
  } as { p_gist_id: string; p_message_id: string });
  if (error) throw error;
}

export async function setGistGroupMessageReaction(
  messageId: string,
  reaction: GistViewerReaction,
): Promise<void> {
  const { error } = await supabase.rpc('set_gist_group_message_reaction', {
    p_message_id: messageId,
    p_reaction: reaction,
  });
  if (error) throw error;
}

export async function setGistGroupMessageEmojiReaction(
  messageId: string,
  emoji: string,
): Promise<void> {
  const { error } = await supabase.rpc('set_gist_group_message_emoji_reaction', {
    p_message_id: messageId,
    p_emoji: emoji,
  });
  if (error) throw error;
}

export async function reportGistGroupChatMessage(
  messageId: string,
  reason: Database['public']['Enums']['marketplace_content_report_reason'],
  description = '',
): Promise<string> {
  const { data, error } = await supabase.rpc('report_marketplace_content', {
    p_subject_type: 'gist_chat_message',
    p_subject_id: messageId,
    p_reason: reason,
    p_description: description,
  });
  if (error) throw error;
  return data as string;
}

/** Owner block/remove; server sends push to the removed member (`remove_gist_chat_member`). */
export async function removeGistChatMember(gistId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_gist_chat_member', {
    p_gist_id: gistId,
    p_user_id: userId,
  });
  if (error) throw error;
}

export async function restoreGistChatMember(gistId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('restore_gist_chat_member', {
    p_gist_id: gistId,
    p_user_id: userId,
  });
  if (error) throw error;
}

export async function fetchConversationMessagesAround(
  conversationId: string,
  messageId: string,
): Promise<RequestMessage[]> {
  const { data, error } = await supabase.rpc('list_conversation_messages_around', {
    p_conversation_id: conversationId,
    p_message_id: messageId,
    p_before: 25,
    p_after: 25,
  });
  if (error) throw error;
  return (data ?? []).map(mapAroundRow);
}

export function gistMessageReactionCounts(
  reactions: RequestMessage['reactions'] | undefined,
  viewerUserId: string | null | undefined,
): { like: number; dislike: number; viewer: GistViewerReaction | null } {
  let like = 0;
  let dislike = 0;
  let viewer: GistViewerReaction | null = null;
  for (const row of reactions ?? []) {
    if (row.reaction === 'like') like += 1;
    if (row.reaction === 'dislike') dislike += 1;
    if (viewerUserId && row.user_id === viewerUserId) {
      viewer = row.reaction as GistViewerReaction;
    }
  }
  return { like, dislike, viewer };
}

export function gistQuoteExcerpt(message: RequestMessage): string {
  const snap = message.quoteSnapshot;
  if (snap?.body_excerpt?.trim()) return snap.body_excerpt.trim();
  if (message.body.trim()) return message.body.trim();
  return message.attachments.length > 0 ? 'Attachment' : 'Message';
}