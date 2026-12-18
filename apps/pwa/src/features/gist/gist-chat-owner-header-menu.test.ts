import { describe, expect, it, vi } from 'vitest';

import { gistChatOwnerHeaderMenuActions } from '@/features/gist/gist-chat-owner-header-menu';

describe('gistChatOwnerHeaderMenuActions', () => {
  it('includes go to gists for the owner', () => {
    const onGoToGists = vi.fn();
    const actions = gistChatOwnerHeaderMenuActions({
      onGoToGists,
      chatAccessMode: 'open',
      onRequestCloseChat: vi.fn(),
      onReopenChat: vi.fn(),
    });
    expect(actions.map((a) => a.label)).toEqual(['Go to Gists', 'Close chat']);
    actions[0]?.onPress();
    expect(onGoToGists).toHaveBeenCalledOnce();
  });

  it('offers close when chat is open', () => {
    const onRequestCloseChat = vi.fn();
    const onReopenChat = vi.fn();
    const actions = gistChatOwnerHeaderMenuActions({
      onGoToGists: vi.fn(),
      chatAccessMode: 'open',
      onRequestCloseChat,
      onReopenChat,
    });
    expect(actions).toHaveLength(2);
    expect(actions[1]?.label).toBe('Close chat');
    actions[1]?.onPress();
    expect(onRequestCloseChat).toHaveBeenCalledOnce();
  });

  it('offers reopen when chat is closed', () => {
    const onRequestCloseChat = vi.fn();
    const onReopenChat = vi.fn();
    const actions = gistChatOwnerHeaderMenuActions({
      onGoToGists: vi.fn(),
      chatAccessMode: 'closed',
      onRequestCloseChat,
      onReopenChat,
    });
    expect(actions).toHaveLength(2);
    expect(actions[1]?.label).toBe('Reopen chat');
    actions[1]?.onPress();
    expect(onReopenChat).toHaveBeenCalledOnce();
  });
});