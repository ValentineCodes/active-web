import { describe, expect, it } from 'vitest';

import { groupChatSenderNameColor } from '@/components/conversation/group-chat-sender-name-color';

describe('groupChatSenderNameColor', () => {
  it('returns the same color for the same user id', () => {
    const id = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
    expect(groupChatSenderNameColor(id)).toBe(groupChatSenderNameColor(id));
  });

  it('does not return brand green for sample ids', () => {
    const ids = [
      'user-1',
      'user-2',
      '11111111-1111-1111-1111-111111111111',
      '22222222-2222-2222-2222-222222222222',
    ];
    for (const id of ids) {
      expect(groupChatSenderNameColor(id).toLowerCase()).not.toBe('#1fa35a');
    }
  });
});