'use client';

import { useEffect, useMemo, useRef } from 'react';
import {
  onlineManager,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import type { RealtimeChannel } from '@supabase/supabase-js';

import { useUserId } from '@/features/auth/use-user-id';
import {
  parseRequestMessageAttachments,
  type RequestMessage,
  type RequestMessageAttachment,
} from '@/features/requests/conversation-message-model';
import { groupChatMessageReactionsAfterEmojiToggle } from '@/features/gist/group-chat-emoji-reactions';
import { quoteSnapshotForReplyParent } from '@/features/requests/conversation-reply-quote';
import { mapConversationAttachmentError } from '@/features/requests/conversation-attachment-policy';
import {
  uploadConversationChatMessage,
  type ConversationUploadItem,
} from '@/features/requests/conversation-attachment-upload';
import {
  isConversationUploadCancelledError,
  type ConversationAttachmentUploadState,
} from '@/features/requests/conversation-attachment-upload-state';
import type { Database, Json } from '@/lib/supabase/database.types';
import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';
import { isChatSendBlockedByProfilePhoto } from '@/features/requests/chat-send-eligibility';
import { incomingMessageToastLine } from '@/features/requests/conversation-message-notify';
import { buildOptimisticOutgoingAttachmentMessage } from '@/features/requests/conversation-message-send';
import { toast } from 'sonner';

export type { RequestMessage } from '@/features/requests/conversation-message-model';

const MESSAGE_PAGE_SIZE = 40;

export type RequestConversation = {
  conversationId: string;
  requestId: string;
  requesterId: string;
  selectedUserId: string;
  responseId: string;
  requestStatus: Database['public']['Enums']['request_status'];
  messagingEnabled: boolean;
  isPreHandshake: boolean;
  requestTitle: string;
  requestDescription: string;
  counterpartyId: string;
  counterpartyDisplayName: string | null;
  counterpartyAvatarPath: string | null;
  counterpartyIdentityVerified: boolean;
  createdAt: string;
  updatedAt: string;
  conversationKind: Database['public']['Enums']['message_conversation_kind'];
  gistId: string | null;
  gistAttachmentPath: string | null;
  gistFeel: Database['public']['Enums']['gist_post_feel'] | null;
  pinnedMessageId: string | null;
  chatAccessMode: Database['public']['Enums']['gist_chat_access_mode'] | null;
  viewerGistChatBlockedAt: string | null;
};

function mapResolvedConversationRow(
  row: Database['public']['Functions']['resolve_request_conversation_for_viewer']['Returns'][number],
): RequestConversation {
  return {
    conversationId: row.conversation_id,
    requestId: row.request_id,
    requesterId: row.requester_id,
    selectedUserId: row.selected_user_id,
    responseId: row.response_id,
    requestStatus: row.request_status,
    messagingEnabled: row.messaging_enabled,
    isPreHandshake: row.is_pre_handshake,
    requestTitle: row.request_title,
    requestDescription: row.request_description ?? '',
    counterpartyId: row.counterparty_id,
    counterpartyDisplayName: row.counterparty_display_name,
    counterpartyAvatarPath: row.counterparty_avatar_path,
    counterpartyIdentityVerified: row.counterparty_identity_verified,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    conversationKind: row.conversation_kind,
    gistId: row.gist_id,
    gistAttachmentPath: row.gist_attachment_path,
    gistFeel: row.gist_feel ?? null,
    pinnedMessageId: row.pinned_message_id,
    chatAccessMode: row.chat_access_mode,
    viewerGistChatBlockedAt: row.viewer_gist_chat_blocked_at,
  };
}

type ConversationMessageType = Database['public']['Enums']['conversation_message_type'];

type MessageRow = {
  message_id: string;
  sender_id: string;
  sender_display_name?: string | null;
  sender_avatar_path?: string | null;
  message_type: ConversationMessageType;
  body: string;
  metadata: Json;
  attachments: Json;
  created_at: string;
  read_at: string | null;
  reply_to_message_id?: string | null;
  quote_snapshot?: Json | null;
  reactions?: Json | null;
};

function mapMessageMetadata(metadata: Json): RequestMessage['metadata'] {
  if (metadata === null || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return null;
  }
  return metadata as RequestMessage['metadata'];
}

type RealtimeMessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  message_type: ConversationMessageType;
  body: string;
  metadata: Json | null;
  created_at: string;
  read_at: string | null;
};

function mapMessage(row: MessageRow): RequestMessage {
  return {
    id: row.message_id,
    senderId: row.sender_id,
    senderDisplayName: row.sender_display_name ?? null,
    senderAvatarPath: row.sender_avatar_path ?? null,
    messageType: row.message_type,
    body: row.body,
    metadata: mapMessageMetadata(row.metadata),
    attachments: parseRequestMessageAttachments(row.attachments),
    createdAt: row.created_at,
    readAt: row.read_at,
    replyToMessageId: row.reply_to_message_id ?? null,
    quoteSnapshot:
      row.quote_snapshot && typeof row.quote_snapshot === 'object' && !Array.isArray(row.quote_snapshot)
        ? (row.quote_snapshot as RequestMessage['quoteSnapshot'])
        : null,
    reactions: parseGistMessageReactions(row.reactions),
  };
}

function parseGistMessageReactions(value: Json | null | undefined): RequestMessage['reactions'] {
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

function mergeMessageAttachments(
  existing: RequestMessageAttachment[],
  incoming: RequestMessageAttachment[],
): RequestMessageAttachment[] {
  if (incoming.length === 0 && existing.length > 0) {
    return existing;
  }
  if (incoming.length === 0) {
    return incoming;
  }

  return incoming.map((attachment, index) => ({
    ...attachment,
    localPreviewUri: attachment.localPreviewUri ?? existing[index]?.localPreviewUri,
  }));
}

function mergeCachedMessages(existing: RequestMessage, incoming: RequestMessage): RequestMessage {
  const attachments = mergeMessageAttachments(existing.attachments, incoming.attachments);

  return {
    ...incoming,
    attachments,
    body: incoming.body || existing.body,
    readAt: incoming.readAt ?? existing.readAt,
    metadata: incoming.metadata ?? existing.metadata,
  };
}

function mapRealtimeMessage(row: RealtimeMessageRow): RequestMessage {
  return {
    id: row.id,
    senderId: row.sender_id,
    messageType: row.message_type,
    body: row.body,
    metadata: mapMessageMetadata(row.metadata),
    attachments: [],
    createdAt: row.created_at,
    readAt: row.read_at,
  };
}

async function fetchRequestMessageForViewer(messageId: string): Promise<RequestMessage | null> {
  const { data, error } = await supabase.rpc('get_request_message_for_viewer', {
    p_message_id: messageId,
  });

  if (error) throw error;
  const row = data?.[0];
  if (!row) return null;

  return mapMessage(row as MessageRow);
}

const pendingGistReactionHydrates = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleGistReactionMessageHydrate(
  queryClient: QueryClient,
  conversationId: string,
  messageId: string,
) {
  const key = `${conversationId}:${messageId}`;
  const pending = pendingGistReactionHydrates.get(key);
  if (pending) clearTimeout(pending);
  pendingGistReactionHydrates.set(
    key,
    setTimeout(() => {
      pendingGistReactionHydrates.delete(key);
      void hydrateRequestMessageInCache(queryClient, conversationId, messageId);
    }, 64),
  );
}

async function hydrateRequestMessageInCache(
  queryClient: QueryClient,
  conversationId: string,
  messageId: string,
) {
  const existing = readCachedMessage(queryClient, conversationId, messageId);
  const hydrated = await fetchRequestMessageForViewer(messageId);
  if (!hydrated) return;

  const merged: RequestMessage = {
    ...hydrated,
    attachments: mergeMessageAttachments(existing?.attachments ?? [], hydrated.attachments),
  };

  upsertMessageInCache(queryClient, conversationId, merged);

  for (const attachment of merged.attachments) {
    if (attachment.storagePath) {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.conversationAttachmentUrl(attachment.storagePath),
      });
    }
  }
}

function readCachedMessage(
  queryClient: QueryClient,
  conversationId: string,
  messageId: string,
): RequestMessage | undefined {
  return readMessagesCache(queryClient, conversationId)
    ?.pages.flat()
    .find((message) => message.id === messageId);
}

function maybeToastIncomingMessage(
  queryClient: QueryClient,
  conversationId: string,
  messageId: string,
  senderId: string,
  options: {
    viewerId: string;
    getSyncReadWhileViewing: () => boolean;
    getIncomingToastLabel: () => string | null;
  },
) {
  if (senderId === options.viewerId || !options.getSyncReadWhileViewing()) return;

  const cached = readCachedMessage(queryClient, conversationId, messageId);
  if (!cached) return;
  if (!cached.body.trim() && cached.attachments.length === 0) return;

  const label = options.getIncomingToastLabel();
  if (!label) return;

  toast.info(incomingMessageToastLine(label, cached));
  void persistConversationRead(queryClient, conversationId, options.viewerId);
}

export function isPendingMessageId(id: string): boolean {
  return id.startsWith('pending:');
}

export function createPendingMessageId(): string {
  return `pending:${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function sortMessagesChronologically(messages: RequestMessage[]): RequestMessage[] {
  return [...messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function dedupeMessagesChronologically(messages: RequestMessage[]): RequestMessage[] {
  const byId = new Map<string, RequestMessage>();
  for (const message of messages) {
    const existing = byId.get(message.id);
    if (!existing) {
      byId.set(message.id, message);
      continue;
    }
    if (isPendingMessageId(existing.id) && !isPendingMessageId(message.id)) {
      byId.set(message.id, message);
      continue;
    }
    byId.set(message.id, mergeCachedMessages(existing, message));
  }
  return sortMessagesChronologically([...byId.values()]);
}

function readMessagesCache(
  queryClient: QueryClient,
  conversationId: string,
): InfiniteData<RequestMessage[]> | undefined {
  return queryClient.getQueryData(queryKeys.requestMessages(conversationId));
}

function writeMessagesCache(
  queryClient: QueryClient,
  conversationId: string,
  data: InfiniteData<RequestMessage[]>,
) {
  queryClient.setQueryData(queryKeys.requestMessages(conversationId), data);
}

export function patchRequestMessageEmojiReactionInCache(
  data: InfiniteData<RequestMessage[]> | undefined,
  messageId: string,
  viewerUserId: string,
  emoji: string,
): InfiniteData<RequestMessage[]> | undefined {
  if (!data) return data;

  return {
    ...data,
    pages: data.pages.map((page) =>
      page.map((message) =>
        message.id !== messageId
          ? message
          : {
              ...message,
              reactions: groupChatMessageReactionsAfterEmojiToggle(
                message.reactions,
                viewerUserId,
                emoji,
              ),
            },
      ),
    ),
  };
}

export function invalidateConversationInboxQueries(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.conversationInbox });
  void queryClient.invalidateQueries({ queryKey: queryKeys.conversationInboxUnreadCount });
}

type ConversationInboxRow = { conversationId: string; unreadCount: number };

/** Optimistic inbox row + tab badge while mark-read RPC runs. */
export function clearConversationInboxUnreadLocally(
  queryClient: QueryClient,
  conversationId: string,
) {
  queryClient.setQueryData<ConversationInboxRow[]>(queryKeys.conversationInbox, (rows) => {
    if (!rows) return rows;
    return rows.map((row) =>
      row.conversationId === conversationId ? { ...row, unreadCount: 0 } : row,
    );
  });

  const rows = queryClient.getQueryData<ConversationInboxRow[]>(queryKeys.conversationInbox);
  const total = rows?.reduce((sum, row) => sum + row.unreadCount, 0) ?? 0;
  queryClient.setQueryData(queryKeys.conversationInboxUnreadCount, total);
}

export function markIncomingMessagesReadInCache(
  queryClient: QueryClient,
  conversationId: string,
  viewerId: string,
  readAt = new Date().toISOString(),
) {
  const current = readMessagesCache(queryClient, conversationId);
  if (!current) return;

  const pages = current.pages.map((page) =>
    page.map((row) =>
      row.senderId !== viewerId && row.readAt === null ? { ...row, readAt } : row,
    ),
  );
  writeMessagesCache(queryClient, conversationId, { ...current, pages });
}

export function patchMessageReadAtInCache(
  queryClient: QueryClient,
  conversationId: string,
  messageId: string,
  readAt: string | null,
) {
  const current = readMessagesCache(queryClient, conversationId);
  if (!current) return;

  const pages = current.pages.map((page) =>
    page.map((row) => (row.id === messageId ? { ...row, readAt } : row)),
  );
  writeMessagesCache(queryClient, conversationId, { ...current, pages });
}

/** Server read state + local cache + inbox/tab badge refresh (RLS via RPC). */
export async function persistConversationRead(
  queryClient: QueryClient,
  conversationId: string,
  viewerId: string,
) {
  clearConversationInboxUnreadLocally(queryClient, conversationId);

  const { error } = await supabase.rpc('mark_request_conversation_read', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;

  markIncomingMessagesReadInCache(queryClient, conversationId, viewerId);
  invalidateConversationInboxQueries(queryClient);
  void queryClient.invalidateQueries({ queryKey: queryKeys.notificationInbox });
  void queryClient.invalidateQueries({ queryKey: queryKeys.notificationUnreadCount });
}

const CONVERSATION_FOCUS_HEARTBEAT_MS = 45_000;

async function clearRequestConversationFocus() {
  const { error } = await supabase.rpc('set_request_conversation_focus', {
    p_conversation_id: null as unknown as string,
  });
  if (error) throw error;
}

async function setRequestConversationFocus(conversationId: string) {
  const { error } = await supabase.rpc('set_request_conversation_focus', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
}

export function useRequestConversationFocus(conversationId: string | undefined, active: boolean) {
  useEffect(() => {
    if (!conversationId || !active) {
      void clearRequestConversationFocus();
      return;
    }

    void setRequestConversationFocus(conversationId);
    const interval = setInterval(() => {
      void setRequestConversationFocus(conversationId);
    }, CONVERSATION_FOCUS_HEARTBEAT_MS);

    return () => {
      clearInterval(interval);
      void clearRequestConversationFocus();
    };
  }, [active, conversationId]);
}

/** Merges a server or optimistic row; drops matching pending rows when the real id arrives. */
export function upsertMessageInCache(
  queryClient: QueryClient,
  conversationId: string,
  message: RequestMessage,
) {
  const current = readMessagesCache(queryClient, conversationId);

  if (!current) {
    writeMessagesCache(queryClient, conversationId, {
      pages: [[message]],
      pageParams: [null],
    });
    return;
  }

  let found = false;
  const updatedPages = current.pages.map((page) =>
    page.map((row) => {
      if (row.id === message.id) {
        found = true;
        return mergeCachedMessages(row, message);
      }
      return row;
    }),
  );

  if (found) {
    writeMessagesCache(queryClient, conversationId, { ...current, pages: updatedPages });
    invalidateConversationInboxQueries(queryClient);
    return;
  }

  const cleanedPages = updatedPages.map((page) =>
    page.filter(
      (row) =>
        !(
          isPendingMessageId(row.id) &&
          row.senderId === message.senderId &&
          row.body === message.body &&
          message.attachments.length > 0
        ),
    ),
  );

  if (cleanedPages.flat().some((row) => row.id === message.id)) {
    writeMessagesCache(queryClient, conversationId, { ...current, pages: cleanedPages });
    return;
  }

  const nextPages = [...cleanedPages];
  nextPages[0] = [message, ...(nextPages[0] ?? [])];
  writeMessagesCache(queryClient, conversationId, { ...current, pages: nextPages });
  invalidateConversationInboxQueries(queryClient);
}

export function removeMessageFromCache(
  queryClient: QueryClient,
  conversationId: string,
  messageId: string,
) {
  const current = readMessagesCache(queryClient, conversationId);
  if (!current) return;

  const pages = current.pages.map((page) => page.filter((row) => row.id !== messageId));
  writeMessagesCache(queryClient, conversationId, { ...current, pages });
}

function replacePendingInCache(
  queryClient: QueryClient,
  conversationId: string,
  pendingId: string,
  confirmed: RequestMessage,
) {
  const current = readMessagesCache(queryClient, conversationId);
  if (current) {
    const pages = current.pages.map((page) => page.filter((row) => row.id !== pendingId));
    writeMessagesCache(queryClient, conversationId, { ...current, pages });
  }
  upsertMessageInCache(queryClient, conversationId, confirmed);
}

/** Resolves a conversation by conversation id or engaged request id. */
export function useResolvedRequestConversation(lookupId: string) {
  return useQuery({
    queryKey: queryKeys.resolvedRequestConversation(lookupId),
    enabled: Boolean(lookupId),
    queryFn: async (): Promise<RequestConversation | null> => {
      const { data, error } = await supabase.rpc('resolve_request_conversation_for_viewer', {
        p_lookup_id: lookupId,
      });

      if (error) throw error;
      const row = data?.[0];
      if (!row) return null;

      return mapResolvedConversationRow(row);
    },
  });
}

/** Engaged chat for a request (post-selection); empty when the caller is not a party. */
export function useRequestConversation(requestId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.requestConversation(requestId),
    enabled: Boolean(requestId) && enabled,
    queryFn: async (): Promise<RequestConversation | null> => {
      const { data, error } = await supabase.rpc('get_request_conversation', {
        p_request_id: requestId,
      });

      if (error) throw error;
      const row = data?.[0];
      if (!row) return null;

      const { data: resolved, error: resolveError } = await supabase.rpc(
        'resolve_request_conversation_for_viewer',
        { p_lookup_id: row.conversation_id },
      );
      if (resolveError) throw resolveError;
      const detail = resolved?.[0];
      if (!detail) return null;

      return mapResolvedConversationRow(detail);
    },
  });
}

export function useOpenPreHandshakeConversation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (responseId: string) => {
      const { data, error } = await supabase.rpc('open_pre_handshake_conversation', {
        p_response_id: responseId,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (conversationId) => {
      invalidateConversationInboxQueries(queryClient);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.resolvedRequestConversation(conversationId),
      });
    },
  });
}

async function fetchMessagePage(conversationId: string, before: string | null) {
  const { data, error } = await supabase.rpc('list_request_messages', {
    p_conversation_id: conversationId,
    p_limit: MESSAGE_PAGE_SIZE,
    p_before: before ?? undefined,
  });

  if (error) throw error;
  return (data ?? []).map(mapMessage);
}

export function useRequestMessages(conversationId: string | undefined) {
  const query = useInfiniteQuery({
    queryKey: queryKeys.requestMessages(conversationId ?? ''),
    enabled: Boolean(conversationId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchMessagePage(conversationId!, pageParam),
    getNextPageParam: (lastPage) => {
      if (lastPage.length < MESSAGE_PAGE_SIZE) return undefined;
      const oldest = lastPage[lastPage.length - 1];
      return oldest?.createdAt ?? undefined;
    },
    placeholderData: (previousData) => previousData,
  });

  const messagesChronological = useMemo(() => {
    const rows = query.data?.pages.flat() ?? [];
    return dedupeMessagesChronologically(rows);
  }, [query.data?.pages]);

  /** Newest-first for inverted `FlatList` (latest sits above the composer). */
  const messages = useMemo(() => [...messagesChronological].reverse(), [messagesChronological]);

  return { ...query, messages, messagesChronological };
}

/** Call only through `useChatSendGate().gateChatSend` on the conversation screen. */
export function useSendRequestMessage(
  conversationId: string,
  requestId: string,
  profilePhotoRequired = true,
) {
  const queryClient = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async ({
      body,
      replyToMessageId,
    }: {
      body: string;
      pendingId: string;
      replyToMessageId?: string | null;
    }) => {
      const trimmed = body.trim();
      if (!trimmed) {
        throw new Error('Message cannot be empty');
      }

      const { data, error } = await supabase.rpc('send_request_message', {
        p_conversation_id: conversationId,
        p_body: trimmed,
        p_reply_to_message_id: replyToMessageId ?? undefined,
      });
      if (error) throw error;

      return { messageId: data as string, body: trimmed };
    },
    onMutate: async ({ body, pendingId, replyToMessageId }) => {
      const trimmed = body.trim();
      const replyParent = replyToMessageId
        ? readCachedMessage(queryClient, conversationId, replyToMessageId)
        : undefined;
      const optimistic: RequestMessage = {
        id: pendingId,
        senderId: userId,
        messageType: 'text',
        body: trimmed,
        metadata: null,
        attachments: [],
        createdAt: new Date().toISOString(),
        readAt: null,
        replyToMessageId: replyToMessageId ?? null,
        quoteSnapshot: quoteSnapshotForReplyParent(replyParent),
      };
      upsertMessageInCache(queryClient, conversationId, optimistic);
      return { pendingId, replyToMessageId };
    },
    onSuccess: ({ messageId, body }, { pendingId, replyToMessageId }) => {
      const replyParent = replyToMessageId
        ? readCachedMessage(queryClient, conversationId, replyToMessageId)
        : undefined;
      replacePendingInCache(queryClient, conversationId, pendingId, {
        id: messageId,
        senderId: userId,
        messageType: 'text',
        body,
        metadata: null,
        attachments: [],
        createdAt: new Date().toISOString(),
        readAt: null,
        replyToMessageId: replyToMessageId ?? null,
        quoteSnapshot: quoteSnapshotForReplyParent(replyParent),
      });
      void hydrateRequestMessageInCache(queryClient, conversationId, messageId);
      void queryClient.invalidateQueries({ queryKey: queryKeys.requestConversation(requestId) });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.workerProjectPreHandshakeConversation(requestId),
      });
      invalidateConversationInboxQueries(queryClient);
    },
    onError: (error, { pendingId }) => {
      removeMessageFromCache(queryClient, conversationId, pendingId);
      if (!profilePhotoRequired && isChatSendBlockedByProfilePhoto(error)) {
        toast.error('Could not send your message. Try again.');
        return;
      }
      const message =
        error instanceof Error ? error.message : 'Could not send your message. Try again.';
      toast.error(message);
    },
  });
}

/** Call only through `useChatSendGate().gateChatSend` on the conversation screen. */
export function useSendRequestMessageAttachment(
  conversationId: string,
  requestId: string,
  profilePhotoRequired = true,
) {
  const queryClient = useQueryClient();
  const userId = useUserId();

  return useMutation({
    mutationFn: async ({
      items,
      caption,
      clientSendId,
      attachmentIds,
      shouldCancel,
      onAttachmentStateChange,
      onUploadProgress,
      onMessageReserved,
    }: {
      items: ConversationUploadItem[];
      caption?: string | null;
      clientSendId: string;
      attachmentIds: string[];
      shouldCancel?: () => boolean;
      onAttachmentStateChange?: (
        attachmentId: string,
        state: ConversationAttachmentUploadState,
      ) => void;
      onUploadProgress?: (fraction: number) => void;
      onMessageReserved?: (messageId: string) => void;
      pendingId: string;
      optimisticBody: string;
    }) => {
      const result = await uploadConversationChatMessage({
        conversationId,
        userId,
        items,
        attachmentIds,
        caption,
        clientSendId,
        shouldCancel,
        onAttachmentStateChange,
        onUploadProgress,
        onMessageReserved,
      });

      return {
        messageId: result.messageId,
        attachments: result.attachments,
      };
    },
    onMutate: async ({ items, attachmentIds, optimisticBody, pendingId }) => {
      const attachments = attachmentIds.map((id, index) => {
        const prepared = items[index]?.prepared;
        if (!prepared) {
          throw new Error('Attachment is not ready to send.');
        }
        return { id, prepared };
      });

      upsertMessageInCache(
        queryClient,
        conversationId,
        buildOptimisticOutgoingAttachmentMessage({
          pendingMessageId: pendingId,
          senderId: userId,
          body: optimisticBody,
          attachments,
        }),
      );
    },
    onSuccess: ({ messageId, attachments }, { optimisticBody, pendingId }) => {
      const previewSource =
        readCachedMessage(queryClient, conversationId, pendingId)?.attachments ??
        readCachedMessage(queryClient, conversationId, messageId)?.attachments;
      const attachmentsWithPreview = mergeMessageAttachments(previewSource ?? [], attachments);
      const createdAt = attachmentsWithPreview[0]?.createdAt ?? new Date().toISOString();

      replacePendingInCache(queryClient, conversationId, pendingId, {
        id: messageId,
        senderId: userId,
        messageType: 'text',
        body: optimisticBody,
        metadata: null,
        attachments: attachmentsWithPreview,
        createdAt,
        readAt: null,
      });

      for (const attachment of attachmentsWithPreview) {
        if (attachment.storagePath) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.conversationAttachmentUrl(attachment.storagePath),
          });
        }
      }

      void queryClient.invalidateQueries({ queryKey: queryKeys.requestMessages(conversationId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.requestConversation(requestId) });
      invalidateConversationInboxQueries(queryClient);
    },
    onError: (error, { pendingId }) => {
      if (isConversationUploadCancelledError(error)) {
        removeMessageFromCache(queryClient, conversationId, pendingId);
        return;
      }
      if (!profilePhotoRequired && isChatSendBlockedByProfilePhoto(error)) {
        toast.error('Could not send your message. Try again.');
        return;
      }
      toast.error(mapConversationAttachmentError(error));
    },
  });
}

const liveConversationChannels = new Map<string, { refCount: number; channel: RealtimeChannel }>();
const liveConversationTeardowns = new Map<string, Promise<void>>();
const liveConversationAcquires = new Map<string, Promise<void>>();

function syncConversationAfterGap(queryClient: QueryClient, conversationId: string) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.requestMessages(conversationId) });
}

function createLiveConversationChannel(
  conversationId: string,
  requestId: string,
  queryClient: QueryClient,
  options: {
    viewerId: string;
    getSyncReadWhileViewing: () => boolean;
    getIncomingToastLabel: () => string | null;
  },
) {
  let sawSubscription = false;

  const onMessageInsert = async (payload: { new: RealtimeMessageRow }) => {
    const row = payload.new;
    if (!row?.id || row.conversation_id !== conversationId) return;

    const isOwnMessage = row.sender_id === options.viewerId;
    const isTimelineRow = row.message_type === 'system';
    if (!isOwnMessage || isTimelineRow) {
      upsertMessageInCache(queryClient, conversationId, mapRealtimeMessage(row));
    }

    try {
      const hydrated = await fetchRequestMessageForViewer(row.id);
      if (!hydrated) {
        if (!isOwnMessage) {
          removeMessageFromCache(queryClient, conversationId, row.id);
        }
        return;
      }
      upsertMessageInCache(queryClient, conversationId, hydrated);
    } catch {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.requestMessages(conversationId),
      });
    }
    void queryClient.invalidateQueries({ queryKey: queryKeys.requestConversation(requestId) });

    maybeToastIncomingMessage(queryClient, conversationId, row.id, row.sender_id, options);
  };

  return supabase
    .channel(`conversation-messages:${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'request_messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      onMessageInsert,
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'project_messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      onMessageInsert,
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'project_group_messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      onMessageInsert,
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'gist_group_messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      onMessageInsert,
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'request_message_attachments',
        filter: `conversation_id=eq.${conversationId}`,
      },
      async (payload) => {
        const row = payload.new as {
          message_id?: string;
          uploaded_at?: string | null;
          conversation_id?: string;
          sender_id?: string;
        };
        if (!row?.message_id || row.conversation_id !== conversationId) return;
        if (!row.uploaded_at) return;

        try {
          await hydrateRequestMessageInCache(queryClient, conversationId, row.message_id);
        } catch {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.requestMessages(conversationId),
          });
        }

        if (row.sender_id) {
          maybeToastIncomingMessage(
            queryClient,
            conversationId,
            row.message_id,
            row.sender_id,
            options,
          );
        }
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'request_messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        const row = payload.new as RealtimeMessageRow;
        if (!row?.id || row.conversation_id !== conversationId) return;

        patchMessageReadAtInCache(queryClient, conversationId, row.id, row.read_at);
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'project_messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        const row = payload.new as RealtimeMessageRow;
        if (!row?.id || row.conversation_id !== conversationId) return;

        patchMessageReadAtInCache(queryClient, conversationId, row.id, row.read_at);
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'project_group_message_attachments',
        filter: `conversation_id=eq.${conversationId}`,
      },
      async (payload) => {
        const row = payload.new as {
          message_id?: string;
          uploaded_at?: string | null;
          conversation_id?: string;
          sender_id?: string;
        };
        if (!row?.message_id || row.conversation_id !== conversationId) return;
        if (!row.uploaded_at) return;

        try {
          await hydrateRequestMessageInCache(queryClient, conversationId, row.message_id);
        } catch {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.requestMessages(conversationId),
          });
        }
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'project_group_messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      async (payload) => {
        const row = payload.new as RealtimeMessageRow;
        const oldRow = payload.old as RealtimeMessageRow | undefined;
        if (!row?.id || row.conversation_id !== conversationId) return;

        if (oldRow?.read_at !== row.read_at) {
          patchMessageReadAtInCache(queryClient, conversationId, row.id, row.read_at);
        }

        try {
          const hydrated = await fetchRequestMessageForViewer(row.id);
          if (hydrated) {
            upsertMessageInCache(queryClient, conversationId, hydrated);
          }
        } catch {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.requestMessages(conversationId),
          });
        }
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'gist_group_messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      async (payload) => {
        const row = payload.new as RealtimeMessageRow;
        const oldRow = payload.old as RealtimeMessageRow | undefined;
        if (!row?.id || row.conversation_id !== conversationId) return;

        if (oldRow?.read_at !== row.read_at) {
          patchMessageReadAtInCache(queryClient, conversationId, row.id, row.read_at);
        }

        try {
          const hydrated = await fetchRequestMessageForViewer(row.id);
          if (hydrated) {
            upsertMessageInCache(queryClient, conversationId, hydrated);
          }
        } catch {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.requestMessages(conversationId),
          });
        }
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'gist_group_message_attachments',
        filter: `conversation_id=eq.${conversationId}`,
      },
      async (payload) => {
        const row = payload.new as {
          message_id?: string;
          uploaded_at?: string | null;
          conversation_id?: string;
        };
        if (!row?.message_id || row.conversation_id !== conversationId) return;
        if (!row.uploaded_at) return;

        try {
          await hydrateRequestMessageInCache(queryClient, conversationId, row.message_id);
        } catch {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.requestMessages(conversationId),
          });
        }
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'gist_group_message_emoji_reactions',
      },
      async (payload) => {
        const row = payload.new as { message_id?: string };
        if (!row?.message_id) return;
        scheduleGistReactionMessageHydrate(queryClient, conversationId, row.message_id);
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'gist_group_message_emoji_reactions',
      },
      async (payload) => {
        const row = payload.new as { message_id?: string };
        if (!row?.message_id) return;
        scheduleGistReactionMessageHydrate(queryClient, conversationId, row.message_id);
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'DELETE',
        schema: 'public',
        table: 'gist_group_message_emoji_reactions',
      },
      async (payload) => {
        const row = payload.old as { message_id?: string };
        if (!row?.message_id) return;
        scheduleGistReactionMessageHydrate(queryClient, conversationId, row.message_id);
      },
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        if (sawSubscription) {
          syncConversationAfterGap(queryClient, conversationId);
        }
        sawSubscription = true;
        return;
      }

      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        syncConversationAfterGap(queryClient, conversationId);
      }
    });
}

type LiveConversationOptions = {
  viewerId: string;
  getSyncReadWhileViewing: () => boolean;
  getIncomingToastLabel: () => string | null;
};

const liveConversationOptions = new Map<string, LiveConversationOptions>();

async function acquireLiveConversationChannel(
  conversationId: string,
  requestId: string,
  queryClient: QueryClient,
  options: LiveConversationOptions,
) {
  const pendingTeardown = liveConversationTeardowns.get(conversationId);
  if (pendingTeardown) {
    await pendingTeardown;
  }

  const existing = liveConversationChannels.get(conversationId);
  if (existing) {
    existing.refCount += 1;
    liveConversationOptions.set(conversationId, options);
    return;
  }

  const pendingAcquire = liveConversationAcquires.get(conversationId);
  if (pendingAcquire) {
    await pendingAcquire;
    const shared = liveConversationChannels.get(conversationId);
    if (shared) {
      shared.refCount += 1;
    }
    return;
  }

  const acquire = (async () => {
    liveConversationOptions.set(conversationId, options);
    const channel = createLiveConversationChannel(conversationId, requestId, queryClient, options);
    liveConversationChannels.set(conversationId, { refCount: 1, channel });
  })();

  liveConversationAcquires.set(conversationId, acquire);
  try {
    await acquire;
  } finally {
    liveConversationAcquires.delete(conversationId);
  }
}

async function releaseLiveConversationChannel(conversationId: string) {
  const entry = liveConversationChannels.get(conversationId);
  if (!entry) return;

  entry.refCount -= 1;
  if (entry.refCount > 0) return;

  liveConversationChannels.delete(conversationId);
  liveConversationOptions.delete(conversationId);
  const teardown = supabase.removeChannel(entry.channel).then(() => undefined);
  liveConversationTeardowns.set(conversationId, teardown);
  try {
    await teardown;
  } finally {
    if (liveConversationTeardowns.get(conversationId) === teardown) {
      liveConversationTeardowns.delete(conversationId);
    }
  }
}

/**
 * Subscribes to new rows for one conversation while the screen is mounted.
 * Patches the React Query cache on INSERT (no full-list refetch per message).
 */
export function useLiveConversationMessages(
  conversationId: string | undefined,
  requestId: string,
  syncReadWhileViewing: boolean,
  counterpartyDisplayName: string | null | undefined,
) {
  const queryClient = useQueryClient();
  const viewerId = useUserId();
  const syncReadRef = useRef(syncReadWhileViewing);
  const counterpartyRef = useRef(counterpartyDisplayName);

  useEffect(() => {
    syncReadRef.current = syncReadWhileViewing;
  }, [syncReadWhileViewing]);

  useEffect(() => {
    counterpartyRef.current = counterpartyDisplayName;
  }, [counterpartyDisplayName]);

  useEffect(() => {
    if (!conversationId) return;

    let cancelled = false;

    void acquireLiveConversationChannel(conversationId, requestId, queryClient, {
      viewerId,
      getSyncReadWhileViewing: () => syncReadRef.current,
      getIncomingToastLabel: () => {
        if (!syncReadRef.current) return null;
        const name = counterpartyRef.current?.trim();
        if (!name) return null;
        return name.split(/\s+/)[0] ?? name;
      },
    }).then(() => {
      if (cancelled) {
        void releaseLiveConversationChannel(conversationId);
      }
    });

    return () => {
      cancelled = true;
      void releaseLiveConversationChannel(conversationId);
    };
  }, [conversationId, queryClient, requestId, viewerId]);

  useEffect(() => {
    if (!conversationId) return;

    return onlineManager.subscribe((online) => {
      if (online) {
        syncConversationAfterGap(queryClient, conversationId);
      }
    });
  }, [conversationId, queryClient]);
}
