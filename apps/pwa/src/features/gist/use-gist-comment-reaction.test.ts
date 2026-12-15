import { describe, expect, it } from 'vitest';

import {
  gistReactionCountsAfterToggle,
  nextGistViewerReaction,
} from '@/features/gist/gist-viewer-reaction';

describe('useGistCommentReaction optimistic math', () => {
  it('toggles comment like/dislike counts like gist reactions', () => {
    const base = { like_count: 3, dislike_count: 1 };
    expect(
      gistReactionCountsAfterToggle(base, null, 'like'),
    ).toEqual({ like_count: 4, dislike_count: 1 });
    expect(nextGistViewerReaction('like', 'like')).toBeNull();
    expect(
      gistReactionCountsAfterToggle(base, 'like', 'dislike'),
    ).toEqual({ like_count: 2, dislike_count: 2 });
  });
});