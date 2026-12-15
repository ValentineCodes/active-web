import { describe, expect, it } from 'vitest';

import { nextGistViewerReaction } from '@/features/gist/gist-viewer-reaction';

describe('gist viewer reactions', () => {
  it('toggles like and dislike exclusively', () => {
    expect(nextGistViewerReaction(null, 'like')).toBe('like');
    expect(nextGistViewerReaction('like', 'like')).toBeNull();
    expect(nextGistViewerReaction('like', 'dislike')).toBe('dislike');
    expect(nextGistViewerReaction('dislike', 'like')).toBe('like');
  });
});