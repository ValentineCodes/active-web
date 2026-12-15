import { describe, expect, it } from 'vitest';

import { parseGistReactionCount } from '@/features/gist/gist-viewer-reaction';

describe('gist comment api helpers', () => {
  it('parses comment count values used in browse_gist comment_count', () => {
    expect(parseGistReactionCount(0)).toBe(0);
    expect(parseGistReactionCount(42)).toBe(42);
    expect(parseGistReactionCount('1200')).toBe(1200);
  });
});