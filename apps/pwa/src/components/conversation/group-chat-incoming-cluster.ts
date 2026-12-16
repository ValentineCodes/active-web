import { isProjectGroupAnnouncementMessage } from '@/features/projects/project-group-announcement';
import {
  isSystemMessage,
  type RequestMessage,
} from '@/features/requests/conversation-message-model';
import { differenceInMilliseconds } from 'date-fns';

/** WhatsApp-style burst grouping for same-sender incoming rows (~1 minute). */
export const GROUP_CHAT_INCOMING_CLUSTER_MS = 60_000;

export type GroupChatIncomingClusterIdentity = {
  showSenderName: boolean;
  showSenderAvatar: boolean;
  /** Sharp avatar-side bottom corner on the bubble; only true for the last row in a same-sender burst. */
  isLastInSenderCluster: boolean;
};

function isIncomingGroupChatRow(
  message: RequestMessage,
  viewerUserId: string | null | undefined,
): boolean {
  if (isSystemMessage(message) || isProjectGroupAnnouncementMessage(message)) return false;
  if (viewerUserId != null && message.senderId === viewerUserId) return false;
  return true;
}

function continuesIncomingCluster(
  previous: RequestMessage,
  next: RequestMessage,
  viewerUserId: string | null | undefined,
): boolean {
  if (!isIncomingGroupChatRow(next, viewerUserId)) return false;
  if (next.senderId !== previous.senderId) return false;
  return (
    differenceInMilliseconds(next.createdAt, previous.createdAt) <=
    GROUP_CHAT_INCOMING_CLUSTER_MS
  );
}

function isOutgoingGroupChatRow(
  message: RequestMessage,
  viewerUserId: string | null | undefined,
): boolean {
  if (viewerUserId == null) return false;
  if (isSystemMessage(message) || isProjectGroupAnnouncementMessage(message)) return false;
  return message.senderId === viewerUserId;
}

function continuesOutgoingCluster(
  previous: RequestMessage,
  next: RequestMessage,
  viewerUserId: string | null | undefined,
): boolean {
  if (!isOutgoingGroupChatRow(next, viewerUserId)) return false;
  if (next.senderId !== previous.senderId) return false;
  return (
    differenceInMilliseconds(next.createdAt, previous.createdAt) <=
    GROUP_CHAT_INCOMING_CLUSTER_MS
  );
}

function applySenderBurstSharpCorners(
  rows: RequestMessage[],
  identities: GroupChatIncomingClusterIdentity[],
  canStart: (message: RequestMessage) => boolean,
  continues: (previous: RequestMessage, next: RequestMessage) => boolean,
) {
  let index = 0;
  while (index < rows.length) {
    const message = rows[index];
    if (!message || !canStart(message)) {
      index += 1;
      continue;
    }

    let end = index;
    while (end + 1 < rows.length) {
      const current = rows[end];
      const next = rows[end + 1];
      if (!current || !next || !continues(current, next)) {
        break;
      }
      end += 1;
    }

    if (end > index) {
      for (let clusterIndex = index; clusterIndex <= end; clusterIndex += 1) {
        const existing = identities[clusterIndex];
        if (!existing) continue;
        existing.isLastInSenderCluster = clusterIndex === end;
      }
    }

    index = end + 1;
  }
}

export function groupChatIncomingClusterIdentities(
  rows: RequestMessage[],
  viewerUserId: string | null | undefined,
  options?: { hideSenderNames?: boolean; hideSenderAvatars?: boolean },
): GroupChatIncomingClusterIdentity[] {
  const hideSenderNames = options?.hideSenderNames === true;
  const hideSenderAvatars = options?.hideSenderAvatars === true;
  const identities: GroupChatIncomingClusterIdentity[] = rows.map(() => ({
    showSenderName: !hideSenderNames,
    showSenderAvatar: !hideSenderAvatars,
    isLastInSenderCluster: true,
  }));

  let index = 0;
  while (index < rows.length) {
    const message = rows[index];
    if (!message || !isIncomingGroupChatRow(message, viewerUserId)) {
      index += 1;
      continue;
    }

    let end = index;
    while (end + 1 < rows.length) {
      const current = rows[end];
      const next = rows[end + 1];
      if (!current || !next || !continuesIncomingCluster(current, next, viewerUserId)) {
        break;
      }
      end += 1;
    }

    if (end > index) {
      for (let clusterIndex = index; clusterIndex <= end; clusterIndex += 1) {
        const isFirst = clusterIndex === index;
        const isLast = clusterIndex === end;
        identities[clusterIndex] = {
          showSenderName: hideSenderNames ? false : isFirst,
          showSenderAvatar: hideSenderAvatars ? false : isLast,
          isLastInSenderCluster: isLast,
        };
      }
    }

    index = end + 1;
  }

  applySenderBurstSharpCorners(
    rows,
    identities,
    (message) => isOutgoingGroupChatRow(message, viewerUserId),
    (previous, next) => continuesOutgoingCluster(previous, next, viewerUserId),
  );

  return identities;
}