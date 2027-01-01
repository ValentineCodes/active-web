import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearPendingFollowUp,
  consumePendingFollowUp,
  readPendingFollowUp,
  savePendingFollowUp,
} from '@/features/auth/pending-follow-up';

const GIST_ID = '11111111-1111-4111-8111-111111111111';
const PROJECT_ID = '22222222-2222-4222-8222-222222222222';
const REQUEST_ID = '33333333-3333-4333-8333-333333333333';
const RESPONSE_ID = '44444444-4444-4444-8444-444444444444';

describe('pending follow-up', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-15T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  it('stores wallet accept and contribute intents', () => {
    expect(
      savePendingFollowUp({
        kind: 'wallet_accept_response',
        requestId: REQUEST_ID,
        responseId: RESPONSE_ID,
      }),
    ).toBe(true);
    expect(consumePendingFollowUp()?.kind).toBe('wallet_accept_response');

    expect(
      savePendingFollowUp({
        kind: 'wallet_project_contribute',
        projectId: PROJECT_ID,
        obligationId: PROJECT_ID,
        amountMajor: 5000,
      }),
    ).toBe(true);
    const contribute = consumePendingFollowUp();
    if (contribute?.kind === 'wallet_project_contribute') {
      expect(contribute.amountMajor).toBe(5000);
    }
  });

  it('stores gist reaction follow-up', () => {
    expect(
      savePendingFollowUp({
        kind: 'gist_reaction',
        gistId: GIST_ID,
        reaction: 'like',
      }),
    ).toBe(true);
    expect(readPendingFollowUp()?.kind).toBe('gist_reaction');
    clearPendingFollowUp();
    expect(readPendingFollowUp()).toBeNull();
  });

  it('expires stale follow-up intents', () => {
    savePendingFollowUp({ kind: 'gist_reaction', gistId: GIST_ID, reaction: 'dislike' });
    vi.setSystemTime(new Date('2026-03-15T13:01:00Z'));
    expect(readPendingFollowUp()).toBeNull();
  });
});