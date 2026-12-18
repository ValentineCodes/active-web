import { describe, expect, it, vi } from 'vitest';

import {
  GIST_CHAT_MEMBER_DELETE_LABEL,
  gistChatMemberHeaderMenuActions,
} from '@/features/gist/gist-chat-member-header-menu';

describe('gistChatMemberHeaderMenuActions', () => {
  it('includes go to gists then delete', () => {
    const onGoToGists = vi.fn();
    const onRequestDelete = vi.fn();
    const actions = gistChatMemberHeaderMenuActions({ onGoToGists, onRequestDelete });
    expect(actions.map((a) => a.label)).toEqual(['Go to Gists', GIST_CHAT_MEMBER_DELETE_LABEL]);
    expect(actions[1]?.destructive).toBe(true);
    actions[0]?.onPress();
    expect(onGoToGists).toHaveBeenCalledOnce();
    actions[1]?.onPress();
    expect(onRequestDelete).toHaveBeenCalledOnce();
  });
});