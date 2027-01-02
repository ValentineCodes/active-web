import type { Database } from '@/lib/supabase/database.types';

export type NotificationType = Database['public']['Enums']['notification_type'];

export const NOTIFICATION_TYPES = [
  'response_received',
  'new_responses',
  'matching_request',
  'request_expiring',
  'request_awaiting_review',
  'request_expired',
  'response_accepted',
  'response_not_selected',
  'completion_requested',
  'payment_secured',
  'funds_returned',
  'payment_released',
  'payment_received',
  'withdrawal_submitted',
  'withdrawal_processing',
  'withdrawal_successful',
  'withdrawal_failed',
  'new_message',
  'missed_call',
  'request_cancelled',
  'helper_cancelled',
  'cancellation_confirmed',
  'engagement_cancellation_requested',
  'engagement_cancellation_declined',
  'problem_reported',
  'dispute_opened',
  'dispute_resolved',
  'funds_released_after_resolution',
  'rate_experience',
  'project_contributor_invited',
  'project_contribution_received',
  'project_vote_requested',
  'project_vote_passed',
  'project_vote_failed',
  'project_offer_received',
  'project_funding_opened',
  'project_funding_reached',
  'project_funding_expired',
  'project_work_update',
  'project_vote_reminder',
  'project_membership',
  'project_closed',
  'project_matching',
  'project_submission_reminder',
  'gist_chat_member_blocked',
  'gist_chat_member_unblocked',
] as const satisfies readonly NotificationType[];

export type InboxNotification = {
  id: string;
  recipientUserId: string;
  type: NotificationType;
  title: string;
  body: string;
  url: string | null;
  requestId: string | null;
  responseId: string | null;
  paymentTransitionId: string | null;
  walletLedgerId: string | null;
  relatedUserId: string | null;
  metadata: Record<string, unknown> | null;
  receivedAt: string;
  readAt: string | null;
};
