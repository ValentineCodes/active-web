import { describe, expect, it, vi } from 'vitest';

import {
  REQUEST_CHAT_MEMBER_DELETE_LABEL,
  requestChatHeaderMenuActions,
} from '@/features/requests/request-chat-header-menu';

describe('requestChatHeaderMenuActions', () => {
  it('includes go to request and delete for non-owner', () => {
    const onGoToRequest = vi.fn();
    const onRequestDelete = vi.fn();
    const actions = requestChatHeaderMenuActions({
      viewerIsOwner: false,
      chatAccessMode: 'open',
      onGoToRequest,
      onRequestCloseChat: vi.fn(),
      onReopenChat: vi.fn(),
      onRequestDelete,
    });

    expect(actions.map((a) => a.label)).toEqual(['Go to request', REQUEST_CHAT_MEMBER_DELETE_LABEL]);
    actions[0]?.onPress();
    expect(onGoToRequest).toHaveBeenCalledOnce();
    actions[1]?.onPress();
    expect(onRequestDelete).toHaveBeenCalledOnce();
  });

  it('adds close chat for the owner while open', () => {
    const onRequestCloseChat = vi.fn();
    const actions = requestChatHeaderMenuActions({
      viewerIsOwner: true,
      chatAccessMode: 'open',
      onGoToRequest: vi.fn(),
      onRequestCloseChat,
      onReopenChat: vi.fn(),
      onRequestDelete: vi.fn(),
    });

    expect(actions.map((a) => a.label)).toEqual([
      'Go to request',
      'Close chat',
      REQUEST_CHAT_MEMBER_DELETE_LABEL,
    ]);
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
      onRequestDelete: vi.fn(),
    });

    expect(actions.map((a) => a.label)).toEqual([
      'Go to request',
      'Reopen chat',
      REQUEST_CHAT_MEMBER_DELETE_LABEL,
    ]);
    actions[1]?.onPress();
    expect(onReopenChat).toHaveBeenCalledOnce();
  });
});