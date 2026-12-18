'use client';

import { generateUuidV4 } from '@/lib/idempotency-key';
import {
  deleteConversationMutationRecord,
  listConversationMutationRecordsForConversation,
  listConversationMutationRecordsForUser,
  putConversationMutationRecord,
  type ConversationMutationQueueRecord,
} from '@/features/requests/conversation-mutation-queue-store';

type QueueListener = () => void;

const listeners = new Set<QueueListener>();

export function subscribeConversationMutationQueue(listener: QueueListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifyConversationMutationQueueChanged() {
  for (const listener of listeners) {
    listener();
  }
}

export async function enqueueSendTextConversationMutation(input: {
  userId: string;
  conversationId: string;
  pendingId: string;
  body: string;
  replyToMessageId: string | null;
}): Promise<string> {
  const id = generateUuidV4();
  await putConversationMutationRecord({
    id,
    kind: 'send_text',
    userId: input.userId,
    conversationId: input.conversationId,
    pendingId: input.pendingId,
    body: input.body.trim(),
    replyToMessageId: input.replyToMessageId,
    createdAtMs: Date.now(),
    status: 'pending',
    attempts: 0,
  });
  return id;
}

export async function enqueueEmojiReactionConversationMutation(input: {
  userId: string;
  conversationId: string;
  messageId: string;
  emoji: string;
  targetViewerEmoji: string | null;
}): Promise<string> {
  const existing = await listConversationMutationRecordsForConversation(input.conversationId);
  for (const row of existing) {
    if (
      row.kind === 'emoji_reaction' &&
      row.userId === input.userId &&
      row.messageId === input.messageId &&
      row.status !== 'processing'
    ) {
      await deleteConversationMutationRecord(row.id);
    }
  }

  const id = generateUuidV4();
  await putConversationMutationRecord({
    id,
    kind: 'emoji_reaction',
    userId: input.userId,
    conversationId: input.conversationId,
    messageId: input.messageId,
    emoji: input.emoji,
    targetViewerEmoji: input.targetViewerEmoji,
    createdAtMs: Date.now(),
    status: 'pending',
    attempts: 0,
  });
  return id;
}

export async function getConversationMutationRecord(
  userId: string,
  queueItemId: string,
): Promise<ConversationMutationQueueRecord | undefined> {
  const rows = await listConversationMutationRecordsForUser(userId);
  return rows.find((row) => row.id === queueItemId);
}

export async function listPendingConversationMutationsForUser(
  userId: string,
): Promise<ConversationMutationQueueRecord[]> {
  const rows = await listConversationMutationRecordsForUser(userId);
  return rows.filter((row) => row.status === 'pending' || row.status === 'failed');
}

export async function findSendTextConversationMutationByPendingId(
  conversationId: string,
  pendingId: string,
): Promise<Extract<ConversationMutationQueueRecord, { kind: 'send_text' }> | undefined> {
  const rows = await listConversationMutationRecordsForConversation(conversationId);
  return rows.find(
    (row): row is Extract<ConversationMutationQueueRecord, { kind: 'send_text' }> =>
      row.kind === 'send_text' && row.pendingId === pendingId,
  );
}

export async function countFailedConversationMutations(
  userId: string,
  conversationId?: string,
): Promise<number> {
  const rows = conversationId
    ? await listConversationMutationRecordsForConversation(conversationId)
    : await listConversationMutationRecordsForUser(userId);
  return rows.filter((row) => row.status === 'failed').length;
}

export {
  deleteConversationMutationRecord,
  listConversationMutationRecordsForConversation,
  listConversationMutationRecordsForUser,
  putConversationMutationRecord,
  type ConversationMutationQueueRecord,
} from '@/features/requests/conversation-mutation-queue-store';