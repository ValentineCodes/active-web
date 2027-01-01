import { describe, expect, it } from 'vitest';

import { videoFirstFrameSrc } from '@/lib/video-first-frame';

describe('videoFirstFrameSrc', () => {
  it('asks for a first frame when there is no poster', () => {
    expect(videoFirstFrameSrc('https://x/v.mp4?token=a')).toBe('https://x/v.mp4?token=a#t=0.001');
    expect(videoFirstFrameSrc('blob:https://x/1', null)).toBe('blob:https://x/1#t=0.001');
  });

  it('leaves the url alone when a poster covers it or a fragment is set', () => {
    expect(videoFirstFrameSrc('https://x/v.mp4', 'https://x/p.jpg')).toBe('https://x/v.mp4');
    expect(videoFirstFrameSrc('https://x/v.mp4#t=2')).toBe('https://x/v.mp4#t=2');
  });
});
