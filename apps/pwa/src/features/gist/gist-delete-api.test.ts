import { describe, expect, it, vi, beforeEach } from 'vitest';

const { rpc, waitForSupabaseAuthReady } = vi.hoisted(() => ({
  rpc: vi.fn(),
  waitForSupabaseAuthReady: vi.fn(),
}));

vi.mock('@/lib/supabase/client', () => ({
  supabase: { rpc },
}));

vi.mock('@/features/gist/gist-browse-api', () => ({
  waitForSupabaseAuthReady: () => waitForSupabaseAuthReady(),
}));

import { deleteGist } from '@/features/gist/gist-delete-api';

describe('deleteGist', () => {
  beforeEach(() => {
    rpc.mockReset();
    waitForSupabaseAuthReady.mockResolvedValue(undefined);
  });

  it('calls delete_gist RPC with gist id', async () => {
    rpc.mockResolvedValue({ error: null });
    await deleteGist('gist-123');
    expect(waitForSupabaseAuthReady).toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith('delete_gist', { p_gist_id: 'gist-123' });
  });

  it('throws when RPC returns an error', async () => {
    const err = new Error('gist not found');
    rpc.mockResolvedValue({ error: err });
    await expect(deleteGist('missing')).rejects.toThrow('gist not found');
  });
});