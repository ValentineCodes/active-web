import { describe, expect, it } from 'vitest';

import { formatSocialReactionCount } from '@/lib/format';

describe('formatSocialReactionCount', () => {
  it('formats thousands with sensible K suffixes', () => {
    expect(formatSocialReactionCount(999)).toBe('999');
    expect(formatSocialReactionCount(1000)).toBe('1K');
    expect(formatSocialReactionCount(1500)).toBe('1.5K');
    expect(formatSocialReactionCount(9999)).toBe('10K');
    expect(formatSocialReactionCount(10_000)).toBe('10K');
    expect(formatSocialReactionCount(15_000)).toBe('15K');
    expect(formatSocialReactionCount(12_000)).toBe('12K');
  });
});