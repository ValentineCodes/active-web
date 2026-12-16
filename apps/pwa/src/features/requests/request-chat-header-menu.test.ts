import { describe, expect, it, vi } from 'vitest';

import { requestChatHeaderMenuActions } from '@/features/requests/request-chat-header-menu';

describe('requestChatHeaderMenuActions', () => {
  it('includes go to request for everyone', () => {
    const onGoToRequest = vi.fn();
    const actions = requestChatHeaderMenuActions({
      viewerIsOwner: false,
      chatAccessMode: 'open',
      onGoToRequest,
      onRequestCloseChat: vi.fn(),
      onReopenChat: vi.fn(),
    });

    expect(actions.map((a) => a.label)).toEqual(['Go to request']);
    actions[0]?.onPress();
    expect(onGoToRequest).toHaveBeenCalledOnce();
  });

  it('adds close chat for the owner while open', () => {
    const onRequestCloseChat = vi.fn();
    const actions = requestChatHeaderMenuActions({
      viewerIsOwner: true,
      chatAccessMode: 'open',
      onGoToRequest: vi.fn(),
      onRequestCloseChat,
      onReopenChat: vi.fn(),
    });

    expect(actions.map((a) => a.label)).toEqual(['Go to request', 'Close chat']);
    expect(actions[1]?.destructive).toBe(true);
    actions[1]?.onPress();
    expect(onRequestCloseChat).toHaveBeenCalledOnce();
  });

  it('adds reopen chat for the owner while closed', () => {
    const onReopenChat = vi.fn();
    const actions = requestChatHeaderMenuActions({
      viewerIsOwner: true,
      chatAccessMode: 'closed',
      onGoToRequest: vi.fn(),
      onRequestCloseChat: vi.fn(),
      onReopenChat,
    });

    expect(actions.map((a) => a.label)).toEqual(['Go to request', 'Reopen chat']);
    actions[1]?.onPress();
    expect(onReopenChat).toHaveBeenCalledOnce();
  });
});