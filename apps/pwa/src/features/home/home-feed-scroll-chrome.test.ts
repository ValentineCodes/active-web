import { describe, expect, it } from 'vitest';

import { nextHomeHeaderCollapsed } from '@/features/home/home-feed-scroll-chrome';

describe('nextHomeHeaderCollapsed', () => {
  it('expands at scroll top', () => {
    expect(nextHomeHeaderCollapsed(0, 40, true)).toBe(false);
  });

  it('collapses when scrollTop increases', () => {
    expect(nextHomeHeaderCollapsed(120, 100, false)).toBe(true);
  });

  it('expands when scrollTop decreases', () => {
    expect(nextHomeHeaderCollapsed(80, 120, true)).toBe(false);
  });

  it('keeps state within the direction threshold', () => {
    expect(nextHomeHeaderCollapsed(105, 100, true)).toBe(true);
    expect(nextHomeHeaderCollapsed(95, 100, false)).toBe(false);
  });
});