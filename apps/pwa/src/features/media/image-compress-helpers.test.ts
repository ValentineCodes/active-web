import { describe, expect, it } from 'vitest';

import {
  outputSizeForMaxLongEdge,
  resolveVideoClipMs,
  shouldPreferOriginalBytes,
} from '@/features/media/image-compress-helpers';
import { outputSizeForCompressorMaxSize } from '@/features/media/compress-video-for-upload';

describe('outputSizeForMaxLongEdge', () => {
  it('scales down when the long edge exceeds the cap', () => {
    expect(outputSizeForMaxLongEdge(4000, 3000, 1920)).toEqual({ width: 1920, height: 1440 });
  });

  it('keeps dimensions when already within the cap', () => {
    expect(outputSizeForMaxLongEdge(800, 600, 1280)).toEqual({ width: 800, height: 600 });
  });
});

describe('outputSizeForCompressorMaxSize', () => {
  it('limits portrait height', () => {
    const { width, height } = outputSizeForCompressorMaxSize(1080, 1920, 640);
    expect(height).toBeLessThanOrEqual(640);
    expect(width % 2).toBe(0);
    expect(height % 2).toBe(0);
  });
});

describe('shouldPreferOriginalBytes', () => {
  it('skips re-encode when output is larger but original is under target', () => {
    expect(shouldPreferOriginalBytes(900_000, 1_100_000, 5 * 1024 * 1024)).toBe(true);
  });

  it('uses output when original is over target', () => {
    expect(shouldPreferOriginalBytes(6_000_000, 4_000_000, 5 * 1024 * 1024)).toBe(false);
  });
});

describe('resolveVideoClipMs', () => {
  it('uses measured duration when hint is zero', () => {
    expect(
      resolveVideoClipMs({
        durationMs: 0,
        measuredMs: 120_000,
        fullLength: true,
        maxDurationMs: 10_000,
      }),
    ).toBe(120_000);
  });

  it('caps request-post clips at maxDurationMs', () => {
    expect(
      resolveVideoClipMs({
        durationMs: 30_000,
        measuredMs: 30_000,
        fullLength: false,
        maxDurationMs: 10_000,
      }),
    ).toBe(10_000);
  });

  it('throws when duration cannot be resolved', () => {
    expect(() =>
      resolveVideoClipMs({
        durationMs: 0,
        measuredMs: 0,
        fullLength: true,
        maxDurationMs: 10_000,
      }),
    ).toThrow(/duration/i);
  });
});