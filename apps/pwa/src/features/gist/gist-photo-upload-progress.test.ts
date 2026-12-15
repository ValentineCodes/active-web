import { describe, expect, it } from 'vitest';

import { gistPhotoBatchProgressPercent } from '@/features/gist/gist-photo-upload-progress';

describe('gistPhotoBatchProgressPercent', () => {
  it('returns null when batch is empty or index is out of range', () => {
    expect(gistPhotoBatchProgressPercent(1, 0, 50)).toBeNull();
    expect(gistPhotoBatchProgressPercent(2, 1, 50)).toBeNull();
  });

  it('aggregates progress across a multi-photo batch', () => {
    expect(gistPhotoBatchProgressPercent(1, 3, null)).toBe(0);
    expect(gistPhotoBatchProgressPercent(1, 3, 50)).toBe(17);
    expect(gistPhotoBatchProgressPercent(1, 3, 100)).toBe(33);
    expect(gistPhotoBatchProgressPercent(2, 3, 0)).toBe(33);
    expect(gistPhotoBatchProgressPercent(2, 3, 100)).toBe(67);
    expect(gistPhotoBatchProgressPercent(3, 3, 100)).toBe(100);
  });

  it('matches single-photo percent when only one photo uploads', () => {
    expect(gistPhotoBatchProgressPercent(1, 1, 42)).toBe(42);
  });
});