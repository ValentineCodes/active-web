import { describe, expect, it } from 'vitest';

import { returnToRestoresMessageConversationInbox } from '@/lib/conversation-navigation';

describe('returnToRestoresMessageConversationInbox', () => {
  it('is true for request and project return targets', () => {
    expect(returnToRestoresMessageConversationInbox('/request/abc')).toBe(true);
    expect(returnToRestoresMessageConversationInbox('/project/xyz')).toBe(true);
  });

  it('is false for messages and gist return targets', () => {
    expect(returnToRestoresMessageConversationInbox('/messages')).toBe(false);
    expect(returnToRestoresMessageConversationInbox('/gist/abc')).toBe(false);
    expect(returnToRestoresMessageConversationInbox(null)).toBe(false);
  });
});