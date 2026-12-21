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

  it('stays collapsed at the end of the list', () => {
    expect(nextHomeHeaderCollapsed(480, 400, false, 480)).toBe(true);
  });

  it('stays collapsed when reaching the end clamps scrollTop upward', () => {
    expect(nextHomeHeaderCollapsed(432, 480, true, 432)).toBe(true);
  });

  it('reveals when scrolling up from the end', () => {
    expect(nextHomeHeaderCollapsed(400, 432, true, 480)).toBe(false);
  });

  it('stays collapsed when the list viewport grows after reaching the end', () => {
    expect(nextHomeHeaderCollapsed(440, 480, true, 440, 480)).toBe(true);
  });
});