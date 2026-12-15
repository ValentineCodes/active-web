import { describe, expect, it } from 'vitest';

import {
  gistReactionCountsAfterToggle,
  initialGistViewerReactionUi,
  nextGistViewerReaction,
  normalizeGistReactionCounts,
  parseGistReactionCount,
  reconcileGistReactionCounts,
} from '@/features/gist/gist-viewer-reaction';

describe('gist viewer reactions', () => {
  it('coerces missing or invalid counts to zero', () => {
    expect(parseGistReactionCount(undefined)).toBe(0);
    expect(parseGistReactionCount(null)).toBe(0);
    expect(parseGistReactionCount('8')).toBe(8);
    expect(normalizeGistReactionCounts({})).toEqual({ like_count: 0, dislike_count: 0 });
    expect(
      gistReactionCountsAfterToggle(
        normalizeGistReactionCounts({ like_count: undefined, dislike_count: undefined }),
        null,
        'like',
      ),
    ).toEqual({ like_count: 1, dislike_count: 0 });
  });

  it('toggles like and dislike exclusively', () => {
    expect(nextGistViewerReaction(null, 'like')).toBe('like');
    expect(nextGistViewerReaction('like', 'like')).toBeNull();
    expect(nextGistViewerReaction('like', 'dislike')).toBe('dislike');
    expect(nextGistViewerReaction('dislike', 'like')).toBe('like');
  });

  it('updates counts optimistically when toggling', () => {
    const base = { like_count: 4, dislike_count: 2 };
    expect(gistReactionCountsAfterToggle(base, null, 'like')).toEqual({
      like_count: 5,
      dislike_count: 2,
    });
    expect(gistReactionCountsAfterToggle(base, 'like', 'like')).toEqual({
      like_count: 3,
      dislike_count: 2,
    });
    expect(gistReactionCountsAfterToggle(base, 'like', 'dislike')).toEqual({
      like_count: 3,
      dislike_count: 3,
    });
  });

  it('seeds signed-in UI once from browse_gist without local overlay', () => {
    const server = { like_count: 10, dislike_count: 1, viewerReaction: 'like' as const };
    expect(initialGistViewerReactionUi('g1', { counts: server, viewerReaction: 'like' }, { persistToServer: true })).toEqual({
      reaction: 'like',
      counts: { like_count: 10, dislike_count: 1 },
    });
    expect(
      initialGistViewerReactionUi('g1', { counts: server, viewerReaction: null }, { persistToServer: true }).reaction,
    ).toBeNull();
  });

  it('reconciles guest local reaction onto server counts for one-time seed', () => {
    const server = { like_count: 10, dislike_count: 1 };
    expect(reconcileGistReactionCounts(server, null)).toEqual(server);
    expect(reconcileGistReactionCounts(server, 'like')).toEqual({
      like_count: 11,
      dislike_count: 1,
    });
  });
});