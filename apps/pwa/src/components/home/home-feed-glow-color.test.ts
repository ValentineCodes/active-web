import { describe, expect, it } from 'vitest';

import { homeFeedGlowColor } from './home-feed-glow-color';

describe('homeFeedGlowColor', () => {
  it('is stable for a post id', () => {
    expect(homeFeedGlowColor('post-1', true)).toBe(homeFeedGlowColor('post-1', true));
  });

  it('spreads different ids across colours', () => {
    const colors = new Set(
      Array.from({ length: 50 }, (_, index) => homeFeedGlowColor(`post-${index}`, false)),
    );
    expect(colors.size).toBeGreaterThan(5);
  });
});
