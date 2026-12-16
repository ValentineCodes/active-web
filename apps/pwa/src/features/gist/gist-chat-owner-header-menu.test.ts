import { describe, expect, it, vi } from 'vitest';

import { gistChatOwnerHeaderMenuActions } from '@/features/gist/gist-chat-owner-header-menu';

describe('gistChatOwnerHeaderMenuActions', () => {
  it('offers close when chat is open', () => {
    const onCloseChat = vi.fn();
    const onReopenChat = vi.fn();
    const actions = gistChatOwnerHeaderMenuActions({
      chatAccessMode: 'open',
      onCloseChat,
      onReopenChat,
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.label).toBe('Close chat');
    actions[0]?.onPress();
    expect(onCloseChat).toHaveBeenCalledOnce();
  });

  it('offers reopen when chat is closed', () => {
    const onCloseChat = vi.fn();
    const onReopenChat = vi.fn();
    const actions = gistChatOwnerHeaderMenuActions({
      chatAccessMode: 'closed',
      onCloseChat,
      onReopenChat,
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.label).toBe('Reopen chat');
    actions[0]?.onPress();
    expect(onReopenChat).toHaveBeenCalledOnce();
  });
});