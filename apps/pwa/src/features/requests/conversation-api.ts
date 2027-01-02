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

import { useOptionalUserId } from '@/features/auth/use-user-id';
import { cacheSentConversationAttachment } from '@/features/requests/conversation-attachment-download';
import {
  parseRequestMessageAttachments,
  type RequestMessage,
  type RequestMessageAttachment,
} from '@/features/requests/conversation-message-model';
import {
  groupChatMessageReactionsAfterEmojiToggle,
  groupChatMessageReactionsAfterServerEmojiRow,
  groupChatViewerReactionEmoji,
} from '@/features/gist/group-chat-emoji-reactions';
import { setGistGroupMessageEmojiReaction } from '@/features/gist/gist-group-chat-api';
import {
  deleteConversationMutationRecord,
  enqueueEmojiReactionConversationMutation,
  enqueueSendTextConversationMutation,
  findSendTextConversationMutationByPendingId,
  getConversationMutationRecord,
  listPendingConversationMutationsForUser,
  notifyConversationMutationQueueChanged,
  putConversationMutationRecord,
  subscribeConversationMutationQueue,
  type ConversationMutationQueueRecord,
} from '@/features/requests/conversation-mutation-queue';

export { enqueueSendTextConversationMutation } from '@/features/requests/conversation-mutation-queue';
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
import {
  type ConversationParticipationStatus,
  conversationParticipationApplies,
} from '@/features/requests/conversation-worker-rejection';
import { incomingMessageToastLine } from '@/features/requests/conversation-message-notify';
import { buildOptimisticOutgoingAttachmentMessage } from '@/features/requests/conversation-message-send';
import {
  enrichOutgoingAttachmentLocalPreview,
  rememberOutgoingAttachmentLocalPreview,
  resolveAttachmentLocalPreviewUri,
} from '@/features/requests/conversation-outgoing-attachment-local-preview';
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
  reply_to_message_id?: string | null;
  quote_snapshot?: Json | null;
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

  const existingById = new Map(existing.map((attachment) => [attachment.id, attachment]));
  const existingByStoragePath = new Map(
    existing
      .filter((attachment) => attachment.storagePath.length > 0)
      .map((attachment) => [attachment.storagePath, attachment]),
  );

  return incoming.map((attachment, index) => {
    const prior =
      existingById.get(attachment.id) ??
      (attachment.storagePath ? existingByStoragePath.get(attachment.storagePath) : undefined) ??
      existing[index];
    const sessionPreview = resolveAttachmentLocalPreviewUri(attachment);
    const localPreviewUri =
      attachment.storagePath.length === 0
        ? (attachment.localPreviewUri ??
          prior?.localPreviewUri ??
          sessionPreview)
        : (sessionPreview ?? prior?.localPreviewUri);
    return localPreviewUri ? { ...attachment, localPreviewUri } : attachment;
  });
}

function mergeCachedMessages(existing: RequestMessage, incoming: RequestMessage): RequestMessage {
  const attachments = mergeMessageAttachments(existing.attachments, incoming.attachments);
  const outboundDeliveryState = isPendingMessageId(incoming.id)
    ? (incoming.outboundDeliveryState ?? existing.outboundDeliveryState)
    : incoming.outboundDeliveryState;

  return {
    ...incoming,
    attachments,
    body: incoming.body || existing.body,
    readAt: incoming.readAt ?? existing.readAt,
    metadata: incoming.metadata ?? existing.metadata,
    outboundDeliveryState,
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
    replyToMessageId: row.reply_to_message_id ?? null,
    quoteSnapshot: (row.quote_snapshot ?? null) as RequestMessage['quoteSnapshot'],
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

const pendingBatchMessageHydrates = new Map<string, Set<string>>();
const pendingBatchHydrateTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleRequestMessageHydrate(
  queryClient: QueryClient,
  conversationId: string,
  messageId: string,
) {
  let ids = pendingBatchMessageHydrates.get(conversationId);
  if (!ids) {
    ids = new Set();
    pendingBatchMessageHydrates.set(conversationId, ids);
  }
  ids.add(messageId);

  const pending = pendingBatchHydrateTimers.get(conversationId);
  if (pending) clearTimeout(pending);
  pendingBatchHydrateTimers.set(
    conversationId,
    setTimeout(() => {
      pendingBatchHydrateTimers.delete(conversationId);
      const batch = pendingBatchMessageHydrates.get(conversationId);
      pendingBatchMessageHydrates.delete(conversationId);
      if (!batch || batch.size === 0) return;
      void batchHydrateRequestMessagesInCache(queryClient, conversationId, [...batch]);
    }, 64),
  );
}

async function batchHydrateRequestMessagesInCache(
  queryClient: QueryClient,
  conversationId: string,
  messageIds: string[],
) {
  if (messageIds.length === 0) return;

  const { data, error } = await supabase.rpc('get_request_messages_for_viewer', {
    p_message_ids: messageIds,
  });
  if (error) throw error;

  for (const row of data ?? []) {
    const mapped = mapMessage(row as MessageRow);
    const existing = readCachedMessage(queryClient, conversationId, mapped.id);
    const merged: RequestMessage = {
      ...mapped,
      attachments: mergeMessageAttachments(existing?.attachments ?? [], mapped.attachments),
    };
    upsertMessageInCache(queryClient, conversationId, merged);
  }
}

function patchGistReactionRealtimeInCache(
  queryClient: QueryClient,
  conversationId: string,
  messageId: string,
  userId: string,
  emoji: string | null,
) {
  const data = readMessagesCache(queryClient, conversationId);
  if (!data) return;

  writeMessagesCache(queryClient, conversationId, {
    ...data,
    pages: data.pages.map((page) =>
      page.map((message) =>
        message.id !== messageId
          ? message
          : {
              ...message,
              reactions: groupChatMessageReactionsAfterServerEmojiRow(
                message.reactions,
                userId,
                emoji,
              ),
            },
      ),
    ),
  });
}

function applyGistReactionRealtimePayload(
  queryClient: QueryClient,
  conversationId: string,
  eventType: 'INSERT' | 'UPDATE' | 'DELETE',
  payload: { new?: Record<string, unknown>; old?: Record<string, unknown> },
) {
  const source =
    eventType === 'DELETE'
      ? (payload.old as { message_id?: string; user_id?: string; emoji?: string })
      : (payload.new as { message_id?: string; user_id?: string; emoji?: string });
  if (!source?.message_id || !source.user_id) return;

  const emoji = eventType === 'DELETE' ? null : (source.emoji ?? null);
  patchGistReactionRealtimeInCache(
    queryClient,
    conversationId,
    source.message_id,
    source.user_id,
    emoji,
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
    viewerId: string | undefined;
    getSyncReadWhileViewing: () => boolean;
    getIncomingToastLabel: () => string | null;
  },
) {
  if (!options.viewerId || senderId === options.viewerId || !options.getSyncReadWhileViewing()) {
    return;
  }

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

function buildViewerMessageList(pages: RequestMessage[][] | undefined): RequestMessage[] {
  const rows = dedupeMessagesChronologically(pages?.flat() ?? []);
  return rows.map((message) => ({
    ...message,
    attachments: message.attachments.map(enrichOutgoingAttachmentLocalPreview),
  }));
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

let conversationMutationFlushInFlight: Promise<void> | null = null;
const sendTextQueueItemsInUserMutation = new Set<string>();
const emojiReactionQueueItemsInUserMutation = new Set<string>();

function patchMessageOutboundDeliveryInCache(
  queryClient: QueryClient,
  conversationId: string,
  messageId: string,
  outboundDeliveryState: RequestMessage['outboundDeliveryState'],
) {
  const current = readMessagesCache(queryClient, conversationId);
  if (!current) return;

  writeMessagesCache(queryClient, conversationId, {
    ...current,
    pages: current.pages.map((page) =>
      page.map((row) =>
        row.id === messageId ? { ...row, outboundDeliveryState } : row,
      ),
    ),
  });
}

function ensureQueuedSendTextOptimisticRow(
  queryClient: QueryClient,
  record: Extract<ConversationMutationQueueRecord, { kind: 'send_text' }>,
  outboundDeliveryState: RequestMessage['outboundDeliveryState'],
) {
  const existing = readCachedMessage(queryClient, record.conversationId, record.pendingId);
  if (existing) {
    if (existing.outboundDeliveryState !== outboundDeliveryState) {
      patchMessageOutboundDeliveryInCache(
        queryClient,
        record.conversationId,
        record.pendingId,
        outboundDeliveryState,
      );
    }
    return existing;
  }

  upsertMessageInCache(queryClient, record.conversationId, {
    id: record.pendingId,
    senderId: record.userId,
    messageType: 'text',
    body: record.body,
    metadata: null,
    attachments: [],
    createdAt: new Date(record.createdAtMs).toISOString(),
    readAt: null,
    replyToMessageId: record.replyToMessageId,
    quoteSnapshot: null,
    outboundDeliveryState,
  });
  return readCachedMessage(queryClient, record.conversationId, record.pendingId);
}

function isRetryableMutationError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    message.includes('network') ||
    message.includes('fetch') ||
    message.includes('failed to fetch') ||
    message.includes('timeout')
  );
}

async function executeQueuedSendTextMutation(
  queryClient: QueryClient,
  record: Extract<ConversationMutationQueueRecord, { kind: 'send_text' }>,
): Promise<{ messageId: string }> {
  const pending = ensureQueuedSendTextOptimisticRow(queryClient, record, 'sending');
  if (!pending) {
    throw new Error('Could not prepare outgoing message.');
  }
  if (!isPendingMessageId(pending.id)) {
    return { messageId: pending.id };
  }

  const { data, error } = await supabase.rpc('send_request_message', {
    p_conversation_id: record.conversationId,
    p_body: record.body,
    p_reply_to_message_id: record.replyToMessageId ?? undefined,
  });
  if (error) throw error;

  const messageId = data as string;
  replacePendingInCache(queryClient, record.conversationId, record.pendingId, {
    id: messageId,
    senderId: record.userId,
    messageType: 'text',
    body: record.body,
    metadata: null,
    attachments: [],
    createdAt: new Date().toISOString(),
    readAt: null,
    replyToMessageId: record.replyToMessageId,
    quoteSnapshot: pending.quoteSnapshot ?? null,
    outboundDeliveryState: undefined,
  });
  await hydrateRequestMessageInCache(queryClient, record.conversationId, messageId);
  return { messageId };
}

async function executeQueuedEmojiReactionMutation(
  _queryClient: QueryClient,
  record: Extract<ConversationMutationQueueRecord, { kind: 'emoji_reaction' }>,
): Promise<void> {
  await setGistGroupMessageEmojiReaction(record.messageId, record.emoji);
}

async function processConversationMutationRecord(
  queryClient: QueryClient,
  record: ConversationMutationQueueRecord,
): Promise<void> {
  if (record.status === 'processing') return;

  await putConversationMutationRecord({ ...record, status: 'processing' });
  try {
    if (record.kind === 'send_text') {
      await executeQueuedSendTextMutation(queryClient, record);
    } else {
      await executeQueuedEmojiReactionMutation(queryClient, record);
    }
    await deleteConversationMutationRecord(record.id);
    notifyConversationMutationQueueChanged();
  } catch (error) {
    await putConversationMutationRecord({
      ...record,
      status: 'failed',
      attempts: record.attempts + 1,
      lastError: error instanceof Error ? error.message : 'Mutation failed.',
    });
    if (record.kind === 'send_text') {
      patchMessageOutboundDeliveryInCache(
        queryClient,
        record.conversationId,
        record.pendingId,
        'failed',
      );
    }
    notifyConversationMutationQueueChanged();
    if (!isRetryableMutationError(error)) {
      throw error;
    }
    throw error;
  }
}

export async function processConversationMutationQueue(
  queryClient: QueryClient,
  userId: string,
): Promise<void> {
  if (conversationMutationFlushInFlight) {
    await conversationMutationFlushInFlight;
    return processConversationMutationQueue(queryClient, userId);
  }

  conversationMutationFlushInFlight = (async () => {
    const rows = await listPendingConversationMutationsForUser(userId);
    for (const record of rows) {
      if (record.kind === 'send_text' && sendTextQueueItemsInUserMutation.has(record.id)) {
        continue;
      }
      if (record.kind === 'emoji_reaction' && emojiReactionQueueItemsInUserMutation.has(record.id)) {
        continue;
      }
      try {
        await processConversationMutationRecord(queryClient, record);
      } catch {
        // Leave failed rows for automatic or manual retry.
      }
    }
  })().finally(() => {
    conversationMutationFlushInFlight = null;
  });

  await conversationMutationFlushInFlight;
}

export async function processConversationMutationQueueItem(
  queryClient: QueryClient,
  userId: string,
  queueItemId: string,
  reconcile?: { conversationId: string; pendingId: string },
): Promise<{ messageId?: string } | void> {
  const record = await getConversationMutationRecord(userId, queueItemId);
  if (!record) {
    if (reconcile) {
      const cached = readCachedMessage(
        queryClient,
        reconcile.conversationId,
        reconcile.pendingId,
      );
      if (cached && !isPendingMessageId(cached.id)) {
        return { messageId: cached.id };
      }
    }
    return;
  }
  if (record.kind === 'send_text') {
    sendTextQueueItemsInUserMutation.add(queueItemId);
    await putConversationMutationRecord({ ...record, status: 'processing' });
    try {
      const { messageId } = await executeQueuedSendTextMutation(queryClient, record);
      await deleteConversationMutationRecord(record.id);
      notifyConversationMutationQueueChanged();
      return { messageId };
    } catch (error) {
      await putConversationMutationRecord({
        ...record,
        status: 'failed',
        attempts: record.attempts + 1,
        lastError: error instanceof Error ? error.message : 'Mutation failed.',
      });
      patchMessageOutboundDeliveryInCache(
        queryClient,
        record.conversationId,
        record.pendingId,
        'failed',
      );
      notifyConversationMutationQueueChanged();
      throw error;
    } finally {
      sendTextQueueItemsInUserMutation.delete(record.id);
    }
  }

  emojiReactionQueueItemsInUserMutation.add(queueItemId);
  try {
    await processConversationMutationRecord(queryClient, record);
  } finally {
    emojiReactionQueueItemsInUserMutation.delete(queueItemId);
  }
}

export async function resendOutboundTextMessage(
  queryClient: QueryClient,
  userId: string,
  conversationId: string,
  pendingId: string,
): Promise<void> {
  const record = await findSendTextConversationMutationByPendingId(conversationId, pendingId);
  if (!record || record.userId !== userId) return;

  await putConversationMutationRecord({ ...record, status: 'pending', lastError: undefined });
  patchMessageOutboundDeliveryInCache(queryClient, conversationId, pendingId, 'sending');
  notifyConversationMutationQueueChanged();
  await processConversationMutationQueueItem(queryClient, userId, record.id);
}

export async function deleteOutboundTextMessage(
  queryClient: QueryClient,
  userId: string,
  conversationId: string,
  pendingId: string,
): Promise<void> {
  const record = await findSendTextConversationMutationByPendingId(conversationId, pendingId);
  if (record && record.userId === userId) {
    await deleteConversationMutationRecord(record.id);
    notifyConversationMutationQueueChanged();
  }
  removeMessageFromCache(queryClient, conversationId, pendingId);
}

export async function queueGistEmojiReactionToggle(
  queryClient: QueryClient,
  input: {
    userId: string;
    conversationId: string;
    messageId: string;
    emoji: string;
  },
): Promise<void> {
  const cacheKey = queryKeys.requestMessages(input.conversationId);
  const previous = queryClient.getQueryData(cacheKey);
  const nextCache = patchRequestMessageEmojiReactionInCache(
    previous as InfiniteData<RequestMessage[]> | undefined,
    input.messageId,
    input.userId,
    input.emoji,
  );
  queryClient.setQueryData(cacheKey, nextCache);

  const nextMessage = readCachedMessage(queryClient, input.conversationId, input.messageId);
  const targetViewerEmoji = groupChatViewerReactionEmoji(
    { reactions: nextMessage?.reactions },
    input.userId,
  );

  const queueItemId = await enqueueEmojiReactionConversationMutation({
    ...input,
    targetViewerEmoji,
  });
  try {
    await processConversationMutationQueueItem(queryClient, input.userId, queueItemId);
  } catch (error) {
    if (!isRetryableMutationError(error) && previous !== undefined) {
      queryClient.setQueryData(cacheKey, previous);
    }
    toast.error(
      isRetryableMutationError(error)
        ? 'Reaction saved offline. We will retry when you are back online.'
        : error instanceof Error
          ? error.message
          : 'Could not update reaction.',
      isRetryableMutationError(error)
        ? {
            action: {
              label: 'Retry now',
              onClick: () => {
                void processConversationMutationQueue(queryClient, input.userId);
              },
            },
          }
        : undefined,
    );
    if (!isRetryableMutationError(error)) {
      throw error;
    }
  }
}

async function restoreQueuedOptimisticMessages(queryClient: QueryClient, userId: string) {
  const rows = await listPendingConversationMutationsForUser(userId);
  for (const row of rows) {
    if (row.kind !== 'send_text') continue;
    const deliveryState: RequestMessage['outboundDeliveryState'] =
      row.status === 'failed' ? 'failed' : 'sending';
    ensureQueuedSendTextOptimisticRow(queryClient, row, deliveryState);
  }
}

export function useConversationMutationQueueSync(userId: string | undefined) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId) return;

    const flush = () => {
      void restoreQueuedOptimisticMessages(queryClient, userId).then(() =>
        processConversationMutationQueue(queryClient, userId),
      );
    };

    flush();
    const unsubscribeOnline = onlineManager.subscribe((online) => {
      if (online) flush();
    });
    const unsubscribeQueue = subscribeConversationMutationQueue(flush);

    return () => {
      unsubscribeOnline();
      unsubscribeQueue();
    };
  }, [queryClient, userId]);
}

export function invalidateConversationInboxQueries(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.conversationInbox });
  void queryClient.invalidateQueries({ queryKey: queryKeys.conversationInboxUnreadCount });
}

type ConversationInboxRow = { conversationId: string; unreadCount: number };

type CachedProjectChat = {
  group_chat_conversation_id?: string | null;
  group_chat_unread_count?: number | null;
};

/** The project page's chat button keeps its own count, on the cached project. */
function isProjectCacheForConversation(data: unknown, conversationId: string): boolean {
  return (data as CachedProjectChat | undefined)?.group_chat_conversation_id === conversationId;
}

/** Optimistic inbox row + tab badge while mark-read RPC runs. */
export function clearConversationInboxUnreadLocally(
  queryClient: QueryClient,
  conversationId: string,
) {
  queryClient.setQueriesData<CachedProjectChat>({ queryKey: ['project'] }, (data) =>
    data && isProjectCacheForConversation(data, conversationId)
      ? { ...data, group_chat_unread_count: 0 }
      : data,
  );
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
  void queryClient.invalidateQueries({
    queryKey: ['project'],
    predicate: (query) => isProjectCacheForConversation(query.state.data, conversationId),
  });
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
          !isPendingMessageId(message.id)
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

export function useConversationParticipationStatus(
  conversation: RequestConversation | null | undefined,
) {
  const responseId = conversation?.responseId ?? '';
  const kind = conversation?.conversationKind;

  return useQuery({
    queryKey: queryKeys.conversationParticipationStatus(responseId, kind ?? ''),
    enabled: Boolean(responseId) && conversationParticipationApplies(kind),
    queryFn: async (): Promise<ConversationParticipationStatus | null> => {
      if (!responseId || !conversationParticipationApplies(kind)) return null;

      if (kind === 'request') {
        const { data, error } = await supabase
          .from('request_responses')
          .select('status')
          .eq('id', responseId)
          .maybeSingle();
        if (error) throw error;
        if (!data) return null;
        return { kind: 'request', status: data.status };
      }

      const { data, error } = await supabase
        .from('project_assignments')
        .select('status')
        .eq('id', responseId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return { kind: 'project', status: data.status };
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

  const messagesChronological = useMemo(
    () => buildViewerMessageList(query.data?.pages),
    [query.data?.pages],
  );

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
  const userId = useOptionalUserId();

  return useMutation({
    mutationFn: async ({
      body,
      pendingId,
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
      if (!conversationId) {
        throw new Error('Conversation is not ready yet. Try again.');
      }
      if (!userId) {
        throw new Error('Sign in to send messages.');
      }

      const queueItemId = await enqueueSendTextConversationMutation({
        userId,
        conversationId,
        pendingId,
        body: trimmed,
        replyToMessageId: replyToMessageId ?? null,
      });

      const result = await processConversationMutationQueueItem(
        queryClient,
        userId,
        queueItemId,
        { conversationId, pendingId },
      );
      const messageId = result?.messageId;
      if (!messageId || isPendingMessageId(messageId)) {
        throw new Error('Could not send your message. Try again.');
      }
      return { messageId, body: trimmed };
    },
    onMutate: async ({ body, pendingId, replyToMessageId }) => {
      if (!userId) return { pendingId, replyToMessageId };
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
        outboundDeliveryState: 'sending',
      };
      upsertMessageInCache(queryClient, conversationId, optimistic);
      return { pendingId, replyToMessageId };
    },
    onSuccess: (_result, { pendingId }) => {
      const cached = readCachedMessage(queryClient, conversationId, pendingId);
      const messageId = cached?.id;
      if (messageId && !isPendingMessageId(messageId)) {
        void hydrateRequestMessageInCache(queryClient, conversationId, messageId);
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.requestConversation(requestId) });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.workerProjectPreHandshakeConversation(requestId),
      });
      invalidateConversationInboxQueries(queryClient);
    },
    onError: async (error, { pendingId }) => {
      const failedRecord = await findSendTextConversationMutationByPendingId(
        conversationId,
        pendingId,
      );

      if (failedRecord?.status === 'failed' || isRetryableMutationError(error)) {
        patchMessageOutboundDeliveryInCache(queryClient, conversationId, pendingId, 'failed');
        return;
      }

      if (userId) {
        void deleteOutboundTextMessage(queryClient, userId, conversationId, pendingId);
      }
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
  const userId = useOptionalUserId();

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
      replyToMessageId,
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
      replyToMessageId?: string | null;
    }) => {
      if (!userId) {
        throw new Error('Sign in to send messages.');
      }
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
        onMessageReserved: (messageId, slots) => {
          // The server assigns new ids and paths, so file the local copy under those too.
          slots.forEach((slot, index) => {
            const prepared = items[index]?.prepared;
            if (!prepared) return;
            rememberOutgoingAttachmentLocalPreview(
              { id: slot.attachmentId, storagePath: slot.storagePath },
              prepared.localUri,
            );
            void cacheSentConversationAttachment(slot.storagePath, prepared.localUri, {
              fileName: prepared.fileName,
              mimeType: prepared.mimeType,
              fileSize: prepared.fileSize,
            });
          });
          onMessageReserved?.(messageId);
        },
      });

      if (replyToMessageId) {
        // The upload functions take no reply target, so attach it once the message exists.
        const { error } = await supabase.rpc('set_chat_message_reply', {
          p_message_id: result.messageId,
          p_reply_to_message_id: replyToMessageId,
        });
        // The files are already sent; losing the quote must not mark them as failed.
        if (error) console.warn('Could not save the reply quote', error);
      }

      return {
        messageId: result.messageId,
        attachments: result.attachments,
      };
    },
    onMutate: async ({ items, attachmentIds, optimisticBody, pendingId, replyToMessageId }) => {
      if (!userId) return;
      const attachments = attachmentIds.map((id, index) => {
        const prepared = items[index]?.prepared;
        if (!prepared) {
          throw new Error('Attachment is not ready to send.');
        }
        return { id, prepared };
      });

      const optimistic = buildOptimisticOutgoingAttachmentMessage({
        pendingMessageId: pendingId,
        senderId: userId,
        body: optimisticBody,
        attachments,
      });
      for (const attachment of optimistic.attachments) {
        if (attachment.localPreviewUri) {
          rememberOutgoingAttachmentLocalPreview(attachment, attachment.localPreviewUri);
        }
      }
      upsertMessageInCache(queryClient, conversationId, {
        ...optimistic,
        replyToMessageId: replyToMessageId ?? null,
        quoteSnapshot: quoteSnapshotForReplyParent(
          replyToMessageId
            ? readCachedMessage(queryClient, conversationId, replyToMessageId)
            : undefined,
        ),
      });
    },
    onSuccess: (
      { messageId, attachments },
      { optimisticBody, pendingId, replyToMessageId },
    ) => {
      if (!userId) return;
      const previewSource =
        readCachedMessage(queryClient, conversationId, pendingId)?.attachments ??
        readCachedMessage(queryClient, conversationId, messageId)?.attachments;
      const attachmentsWithPreview = mergeMessageAttachments(previewSource ?? [], attachments);
      const createdAt = attachmentsWithPreview[0]?.createdAt ?? new Date().toISOString();

      const confirmed = {
        id: messageId,
        senderId: userId,
        messageType: 'text' as const,
        body: optimisticBody,
        metadata: null,
        attachments: attachmentsWithPreview,
        createdAt,
        readAt: null,
        replyToMessageId: replyToMessageId ?? null,
        quoteSnapshot:
          readCachedMessage(queryClient, conversationId, pendingId)?.quoteSnapshot ?? null,
      };

      for (const attachment of attachmentsWithPreview) {
        const localPreviewUri = resolveAttachmentLocalPreviewUri(attachment);
        if (localPreviewUri) {
          rememberOutgoingAttachmentLocalPreview(attachment, localPreviewUri);
        }
      }

      replacePendingInCache(queryClient, conversationId, pendingId, confirmed);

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

type LiveConversationOptions = {
  viewerId: string | undefined;
  getSyncReadWhileViewing: () => boolean;
  getIncomingToastLabel: () => string | null;
};

function createLiveConversationChannel(
  conversationId: string,
  requestId: string,
  queryClient: QueryClient,
  options: LiveConversationOptions,
) {
  let sawSubscription = false;

  const onMessageInsert = async (payload: { new: RealtimeMessageRow }) => {
    const row = payload.new;
    if (!row?.id || row.conversation_id !== conversationId) return;
    // A submission still uploading. It arrives as an update once it is actually sent.
    const meta = (row as { metadata?: Record<string, unknown> | null }).metadata;
    if (meta?.draft_submission && !meta.submission_id) return;

    const isOwnMessage = Boolean(options.viewerId) && row.sender_id === options.viewerId;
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
          scheduleRequestMessageHydrate(queryClient, conversationId, row.message_id);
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
        table: 'project_message_attachments',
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
          scheduleRequestMessageHydrate(queryClient, conversationId, row.message_id);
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
          scheduleRequestMessageHydrate(queryClient, conversationId, row.message_id);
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
          scheduleRequestMessageHydrate(queryClient, conversationId, row.message_id);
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
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        applyGistReactionRealtimePayload(queryClient, conversationId, 'INSERT', payload);
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'gist_group_message_emoji_reactions',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        applyGistReactionRealtimePayload(queryClient, conversationId, 'UPDATE', payload);
      },
    )
    .on(
      'postgres_changes',
      {
        event: 'DELETE',
        schema: 'public',
        table: 'gist_group_message_emoji_reactions',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        applyGistReactionRealtimePayload(queryClient, conversationId, 'DELETE', payload);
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
  const viewerId = useOptionalUserId();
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
