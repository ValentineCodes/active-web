import { afterEach, describe, expect, it, vi } from 'vitest';

import { copyConversationMessageToClipboard } from '@/features/requests/copy-conversation-message';
import type { RequestMessage } from '@/features/requests/conversation-message-model';

describe('copyConversationMessageToClipboard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('copies non-empty message body via clipboard helper', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    vi.stubGlobal('window', { isSecureContext: true });

    const message: RequestMessage = {
      id: 'm1',
      senderId: 'u1',
      messageType: 'text',
      body: 'Hello from request chat',
      metadata: null,
      attachments: [],
      createdAt: '2026-01-01T10:00:00.000Z',
      readAt: null,
    };

    await expect(copyConversationMessageToClipboard(message)).resolves.toBe('copied');
    expect(writeText).toHaveBeenCalledWith('Hello from request chat');
  });
});