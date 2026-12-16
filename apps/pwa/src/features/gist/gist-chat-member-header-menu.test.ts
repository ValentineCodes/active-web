import { describe, expect, it, vi } from 'vitest';

import {
  GIST_CHAT_MEMBER_DELETE_LABEL,
  gistChatMemberHeaderMenuActions,
} from '@/features/gist/gist-chat-member-header-menu';

describe('gistChatMemberHeaderMenuActions', () => {
  it('offers delete that requests confirmation via callback', () => {
    const onRequestDelete = vi.fn();
    const actions = gistChatMemberHeaderMenuActions({ onRequestDelete });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.label).toBe(GIST_CHAT_MEMBER_DELETE_LABEL);
    expect(actions[0]?.destructive).toBe(true);
    actions[0]?.onPress();
    expect(onRequestDelete).toHaveBeenCalledOnce();
  });
});