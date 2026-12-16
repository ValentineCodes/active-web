import { describe, expect, it } from 'vitest';

import { groupChatIncomingClusterIdentities } from '@/components/conversation/group-chat-incoming-cluster';
import type { RequestMessage } from '@/features/requests/conversation-message-model';

function row(
  id: string,
  senderId: string,
  createdAt: string,
  viewerId = 'viewer',
): RequestMessage {
  return {
    id,
    senderId,
    messageType: 'text',
    body: id,
    metadata: null,
    attachments: [],
    createdAt,
    readAt: null,
  };
}

describe('groupChatIncomingClusterIdentities', () => {
  it('clusters three consecutive incoming messages from one sender within 60s', () => {
    const viewer = 'viewer';
    const alice = 'alice';
    const rows = [
      row('a', alice, '2026-01-01T10:00:00.000Z', viewer),
      row('b', alice, '2026-01-01T10:00:20.000Z', viewer),
      row('c', alice, '2026-01-01T10:00:40.000Z', viewer),
    ];

    const identities = groupChatIncomingClusterIdentities(rows, viewer);

    expect(identities[0]).toEqual({
      showSenderName: true,
      showSenderAvatar: false,
      isLastInSenderCluster: false,
    });
    expect(identities[1]).toEqual({
      showSenderName: false,
      showSenderAvatar: false,
      isLastInSenderCluster: false,
    });
    expect(identities[2]).toEqual({
      showSenderName: false,
      showSenderAvatar: true,
      isLastInSenderCluster: true,
    });
  });

  it('shows name and avatar on a single-message cluster', () => {
    const viewer = 'viewer';
    const rows = [row('only', 'alice', '2026-01-01T10:00:00.000Z', viewer)];

    expect(groupChatIncomingClusterIdentities(rows, viewer)[0]).toEqual({
      showSenderName: true,
      showSenderAvatar: true,
      isLastInSenderCluster: true,
    });
  });

  it('never shows sender names when hideSenderNames is set', () => {
    const viewer = 'viewer';
    const alice = 'alice';
    const rows = [
      row('a', alice, '2026-01-01T10:00:00.000Z', viewer),
      row('b', alice, '2026-01-01T10:00:20.000Z', viewer),
    ];

    const identities = groupChatIncomingClusterIdentities(rows, viewer, {
      hideSenderNames: true,
    });

    expect(identities[0]?.showSenderName).toBe(false);
    expect(identities[1]?.showSenderName).toBe(false);
  });

  it('never shows sender avatars when hideSenderAvatars is set', () => {
    const viewer = 'viewer';
    const alice = 'alice';
    const rows = [
      row('a', alice, '2026-01-01T10:00:00.000Z', viewer),
      row('b', alice, '2026-01-01T10:00:20.000Z', viewer),
    ];

    const identities = groupChatIncomingClusterIdentities(rows, viewer, {
      hideSenderAvatars: true,
    });

    expect(identities[0]?.showSenderAvatar).toBe(false);
    expect(identities[1]?.showSenderAvatar).toBe(false);
  });

  it('marks only the last row sharp in a three-message outgoing burst', () => {
    const viewer = 'viewer';
    const rows = [
      row('a', viewer, '2026-01-01T10:00:00.000Z', viewer),
      row('b', viewer, '2026-01-01T10:00:20.000Z', viewer),
      row('c', viewer, '2026-01-01T10:00:40.000Z', viewer),
    ];

    const identities = groupChatIncomingClusterIdentities(rows, viewer);

    expect(identities[0]?.isLastInSenderCluster).toBe(false);
    expect(identities[1]?.isLastInSenderCluster).toBe(false);
    expect(identities[2]?.isLastInSenderCluster).toBe(true);
  });
});