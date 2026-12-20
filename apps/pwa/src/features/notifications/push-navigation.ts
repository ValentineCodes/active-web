import type { QueryClient } from '@tanstack/react-query';

import {
  NOTIFICATION_TYPES,
  type NotificationType,
} from '@/features/notifications/types';
import { resolveGistGroupChatInboxHref } from '@/features/notifications/navigation';
import {
  notificationNavigationPath,
  requestNavigationPath,
} from '@/features/requests/activity-list';
import { myRequestQueryOptions } from '@/features/requests/requester-api';

type NotificationNavigationInput = {
  type: NotificationType;
  requestId: string | null;
  url: string | null;
  metadata: Record<string, unknown> | null;
};

const CANONICAL_TYPES = new Set<string>(NOTIFICATION_TYPES);

const NOTIFICATION_ROUTE_PATTERN =
  /^\/(request|respond|engagement|messages|conversation|rate|project)\//;

const WALLET_WITHDRAWAL_ROUTE_PATTERN =
  /^\/wallet\/withdrawals\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PROJECT_VOTE_LEGACY_PATH =
  /^\/project\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/vote\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/?$/i;

function projectDecisionsTabHref(projectId: string) {
  return `/project/${projectId}?tab=decisions`;
}

function withdrawalDetailHrefFromMetadata(metadata: Record<string, unknown> | null): string | null {
  const ledgerId = metadata?.wallet_ledger_id;
  if (typeof ledgerId === 'string' && ledgerId.length > 0) {
    return `/wallet/withdrawals/${ledgerId}`;
  }
  return null;
}

function normalizeNotificationHref(url: string | null | undefined): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;

  const pathOnly = trimmed.split('?')[0] ?? trimmed;
  const legacyVote = PROJECT_VOTE_LEGACY_PATH.exec(pathOnly);
  if (legacyVote) {
    return projectDecisionsTabHref(legacyVote[1]!);
  }
  if (trimmed.includes('tab=decisions') && pathOnly.startsWith('/project/')) {
    return trimmed;
  }
  if (trimmed === '/wallet' || trimmed.startsWith('/wallet/')) return trimmed;
  if (NOTIFICATION_ROUTE_PATTERN.test(pathOnly)) return pathOnly;
  if (WALLET_WITHDRAWAL_ROUTE_PATTERN.test(trimmed)) return trimmed;

  return null;
}

export function resolveNotificationHref(item: NotificationNavigationInput): string | null {
  const gistGroupChatHref = resolveGistGroupChatInboxHref(item.type, item.metadata);
  if (gistGroupChatHref) return gistGroupChatHref;

  if (item.type === 'payment_released' && item.requestId) {
    return `/request/${item.requestId}`;
  }

  const storedHref = normalizeNotificationHref(item.url);
  if (storedHref) return storedHref;

  const withdrawalHref = withdrawalDetailHrefFromMetadata(item.metadata);
  if (withdrawalHref) return withdrawalHref;

  const conversationId = item.metadata?.conversation_id;
  if (typeof conversationId === 'string' && conversationId.length > 0) {
    if (item.type === 'new_message' || item.url?.startsWith('/messages/')) {
      return `/messages/${conversationId}`;
    }
  }

  if (item.type === 'new_message') {
    return null;
  }

  if (item.requestId) {
    return notificationNavigationPath({
      requestId: item.requestId,
      type: item.type,
      metadata: item.metadata,
    });
  }

  if (
    item.type === 'withdrawal_submitted' ||
    item.type === 'withdrawal_processing' ||
    item.type === 'withdrawal_successful' ||
    item.type === 'withdrawal_failed' ||
    item.type === 'payment_received' ||
    item.type === 'payment_released' ||
    item.type === 'payment_secured' ||
    item.type === 'funds_returned'
  ) {
    return '/wallet';
  }

  if (item.type === 'project_contributor_invited' || item.type === 'project_contribution_received') {
    const projectId = item.metadata?.project_id;
    if (typeof projectId === 'string' && projectId.length > 0) {
      return `/project/${projectId}`;
    }
  }

  if (
    item.type === 'project_vote_requested' ||
    item.type === 'project_vote_passed' ||
    item.type === 'project_vote_failed'
  ) {
    const projectId = item.metadata?.project_id;
    if (typeof projectId === 'string' && projectId.length > 0) {
      return `/project/${projectId}`;
    }
  }

  return null;
}

function isHelperNotification(item: NotificationNavigationInput): boolean {
  return item.metadata?.role === 'helper' || item.metadata?.link === 'respond';
}

export async function resolveNotificationHrefForOpen(
  queryClient: QueryClient,
  item: NotificationNavigationInput,
): Promise<string | null> {
  if (item.type === 'new_message' || !item.requestId || isHelperNotification(item)) {
    return resolveNotificationHref(item);
  }

  try {
    const request = await queryClient.fetchQuery(myRequestQueryOptions(item.requestId));
    return requestNavigationPath({
      role: 'requester',
      requestId: item.requestId,
      requestStatus: request.status,
    });
  } catch {
    return resolveNotificationHref(item);
  }
}

function parsePushRequestId(value: unknown): string | null {
  if (typeof value === 'string' && value.length > 0) return value;
  return null;
}

export async function resolveNotificationHrefFromPushDataForOpen(
  queryClient: QueryClient,
  data: Record<string, unknown>,
): Promise<string | null> {
  const type = data.type;
  if (typeof type !== 'string' || !CANONICAL_TYPES.has(type)) {
    return null;
  }

  const metadata =
    data.metadata !== null && typeof data.metadata === 'object' && !Array.isArray(data.metadata)
      ? (data.metadata as Record<string, unknown>)
      : null;

  return resolveNotificationHrefForOpen(queryClient, {
    type: type as NotificationType,
    requestId: parsePushRequestId(data.request_id),
    metadata,
    url: typeof data.url === 'string' ? data.url : null,
  });
}

export function resolveNotificationHrefFromPushData(data: Record<string, unknown>): string | null {
  const storedHref = normalizeNotificationHref(typeof data.url === 'string' ? data.url : null);
  if (storedHref) return storedHref;

  const type = data.type;
  if (typeof type !== 'string' || !CANONICAL_TYPES.has(type)) {
    return null;
  }

  const metadata =
    data.metadata !== null && typeof data.metadata === 'object' && !Array.isArray(data.metadata)
      ? (data.metadata as Record<string, unknown>)
      : null;

  return resolveNotificationHref({
    type: type as NotificationType,
    requestId: parsePushRequestId(data.request_id),
    metadata,
    url: null,
  });
}