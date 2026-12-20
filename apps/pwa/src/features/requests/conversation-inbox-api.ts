'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useHasSession } from '@/features/auth/use-user-id';
import {
  clearConversationInboxUnreadLocally,
  persistConversationRead,
} from '@/features/requests/conversation-api';
import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';

import type { Database } from '@/lib/supabase/database.types';

type GistPostFeel = Database['public']['Enums']['gist_post_feel'];

export type MessageConversationKind = Database['public']['Enums']['message_conversation_kind'];

export type ConversationInboxItem = {
  conversationId: string;
  kind: MessageConversationKind;
  contextId: string;
  title: string;
  thumbnailPath: string | null;
  counterpartyDisplayName: string | null;
  counterpartyAvatarPath: string | null;
  counterpartyAvatarCapturedInApp: boolean;
  counterpartyIdentityVerified: boolean;
  latestMessageBody: string | null;
  latestMessageAt: string | null;
  latestMessageSenderId: string | null;
  latestMessageSenderDisplayName: string | null;
  unreadCount: number;
  messagingEnabled: boolean;
  updatedAt: string;
  gistFeel: GistPostFeel | null;
  viewerGistChatBlocked: boolean;
};

async function fetchConversationInbox(): Promise<ConversationInboxItem[]> {
  const { data, error } = await supabase.rpc('list_my_message_conversations');
  if (error) throw error;

  type InboxRow = NonNullable<typeof data>[number];
  return (data ?? []).map((row: InboxRow) => ({
    conversationId: row.conversation_id,
    kind: row.conversation_kind,
    contextId: row.context_id,
    title: row.title,
    thumbnailPath: row.thumbnail_path,
    counterpartyDisplayName: row.counterparty_display_name,
    counterpartyAvatarPath: row.counterparty_avatar_path,
    counterpartyAvatarCapturedInApp: row.counterparty_avatar_captured_in_app,
    counterpartyIdentityVerified: row.counterparty_identity_verified,
    latestMessageBody: row.latest_message_body,
    latestMessageAt: row.latest_message_at,
    latestMessageSenderId: row.latest_message_sender_id,
    latestMessageSenderDisplayName: row.latest_message_sender_display_name,
    unreadCount: row.unread_count,
    messagingEnabled: row.messaging_enabled,
    updatedAt: row.updated_at,
    gistFeel: row.gist_feel ?? null,
    viewerGistChatBlocked: row.viewer_gist_chat_blocked ?? false,
  }));
}

export function useConversationInbox() {
  return useQuery({
    queryKey: queryKeys.conversationInbox,
    queryFn: fetchConversationInbox,
    refetchOnMount: 'always',
  });
}

export function useConversationInboxUnreadCount() {
  const enabled = useHasSession();
  return useQuery({
    queryKey: queryKeys.conversationInboxUnreadCount,
    enabled,
    queryFn: async () => {
      const rows = await fetchConversationInbox();
      return rows.reduce((total, row) => total + row.unreadCount, 0);
    },
    refetchOnMount: 'always',
  });
}

/** Unread count for one thread (e.g. request pre-handshake / engagement chat FAB). */
export function useConversationUnreadCount(conversationId: string | null | undefined) {
  const enabled = useHasSession();
  const inbox = useConversationInbox();
  return useMemo(() => {
    if (!enabled || !conversationId) return 0;
    const row = inbox.data?.find((item) => item.conversationId === conversationId);
    return row?.unreadCount ?? 0;
  }, [conversationId, enabled, inbox.data]);
}

export function useConversationUnreadByIdMap() {
  const inbox = useConversationInbox();
  return useMemo(() => {
    const map = new Map<string, number>();
    for (const row of inbox.data ?? []) {
      map.set(row.conversationId, row.unreadCount);
    }
    return map;
  }, [inbox.data]);
}

export function conversationUnreadFromMap(
  map: Map<string, number>,
  conversationId: string | null | undefined,
): number {
  if (!conversationId) return 0;
  return map.get(conversationId) ?? 0;
}

export async function markRequestConversationRead(conversationId: string): Promise<void> {
  const { error } = await supabase.rpc('mark_request_conversation_read', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
}

export function useMarkConversationReadWhenVisible(
  conversationId: string | undefined,
  userId: string | undefined,
  visible: boolean,
) {
  const queryClient = useQueryClient();
  const markedRef = useRef(false);

  useEffect(() => {
    markedRef.current = false;
  }, [conversationId]);

  useEffect(() => {
    if (!visible || !conversationId || !userId || markedRef.current) return;

    markedRef.current = true;
    clearConversationInboxUnreadLocally(queryClient, conversationId);
    void persistConversationRead(queryClient, conversationId, userId);
  }, [visible, conversationId, userId, queryClient]);
}