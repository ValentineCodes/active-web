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

export function groupChatIncomingClusterIdentities(
  rows: RequestMessage[],
  viewerUserId: string | null | undefined,
): GroupChatIncomingClusterIdentity[] {
  const identities: GroupChatIncomingClusterIdentity[] = rows.map(() => ({
    showSenderName: true,
    showSenderAvatar: true,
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
          showSenderName: isFirst,
          showSenderAvatar: isLast,
        };
      }
    }

    index = end + 1;
  }

  return identities;
}