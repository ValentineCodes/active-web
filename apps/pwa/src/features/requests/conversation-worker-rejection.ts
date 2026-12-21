import type { Database } from '@/lib/supabase/database.types';

type MessageConversationKind = Database['public']['Enums']['message_conversation_kind'];
type ResponseStatus = Database['public']['Enums']['response_status'];
type ProjectAssignmentStatus = Database['public']['Enums']['project_assignment_status'];

export const WORKER_REJECTION_BANNER_WORKER_LABEL = "You've been rejected";
export const WORKER_REJECTION_BANNER_CLIENT_LABEL = "You've rejected this worker";

export type ConversationParticipationStatus =
  | { kind: 'request'; status: ResponseStatus }
  | { kind: 'project'; status: ProjectAssignmentStatus };

export function conversationParticipationApplies(
  kind: MessageConversationKind | undefined,
): kind is 'request' | 'project_prehandshake' {
  return kind === 'request' || kind === 'project_prehandshake';
}

export function isWorkerParticipationRejected(
  participation: ConversationParticipationStatus | null | undefined,
): boolean {
  if (!participation) return false;
  if (participation.kind === 'request') return participation.status === 'declined';
  return participation.status === 'cancelled';
}

export function workerRejectionChatBannerLabel(
  participation: ConversationParticipationStatus | null | undefined,
  viewerIsWorker: boolean,
): string | null {
  if (!isWorkerParticipationRejected(participation)) return null;
  return viewerIsWorker
    ? WORKER_REJECTION_BANNER_WORKER_LABEL
    : WORKER_REJECTION_BANNER_CLIENT_LABEL;
}

export function responseWithdrawnChatBannerLabel(
  participation: ConversationParticipationStatus | null | undefined,
  viewerIsWorker: boolean,
  workerDisplayName: string | null | undefined,
): string | null {
  if (participation?.kind !== 'request' || participation.status !== 'withdrawn') return null;
  if (viewerIsWorker) return "You've withdrawn your response";
  const name = workerDisplayName?.trim() || 'This worker';
  return `${name} has withdrawn their response`;
}
