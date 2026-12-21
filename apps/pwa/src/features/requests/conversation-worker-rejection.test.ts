import { describe, expect, it } from 'vitest';

import {
  WORKER_REJECTION_BANNER_CLIENT_LABEL,
  WORKER_REJECTION_BANNER_WORKER_LABEL,
  responseWithdrawnChatBannerLabel,
  workerRejectionChatBannerLabel,
} from '@/features/requests/conversation-worker-rejection';

describe('workerRejectionChatBannerLabel', () => {
  it('returns role-specific copy for declined request responses', () => {
    const participation = { kind: 'request' as const, status: 'declined' as const };
    expect(workerRejectionChatBannerLabel(participation, true)).toBe(
      WORKER_REJECTION_BANNER_WORKER_LABEL,
    );
    expect(workerRejectionChatBannerLabel(participation, false)).toBe(
      WORKER_REJECTION_BANNER_CLIENT_LABEL,
    );
  });

  it('returns role-specific copy for cancelled project assignments', () => {
    const participation = { kind: 'project' as const, status: 'cancelled' as const };
    expect(workerRejectionChatBannerLabel(participation, true)).toBe(
      WORKER_REJECTION_BANNER_WORKER_LABEL,
    );
    expect(workerRejectionChatBannerLabel(participation, false)).toBe(
      WORKER_REJECTION_BANNER_CLIENT_LABEL,
    );
  });

  it('returns role-specific copy when a response is withdrawn', () => {
    const participation = { kind: 'request' as const, status: 'withdrawn' as const };
    expect(responseWithdrawnChatBannerLabel(participation, true, 'Ada')).toBe(
      "You've withdrawn your response",
    );
    expect(responseWithdrawnChatBannerLabel(participation, false, 'Ada')).toBe(
      'Ada has withdrawn their response',
    );
    expect(responseWithdrawnChatBannerLabel(participation, false, '  ')).toBe(
      'This worker has withdrawn their response',
    );
  });

  it('returns null for pending participation', () => {
    expect(
      workerRejectionChatBannerLabel({ kind: 'request', status: 'pending' }, true),
    ).toBeNull();
  });
});