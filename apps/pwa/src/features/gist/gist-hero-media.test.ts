import { describe, expect, it } from 'vitest';

import { heroMediaFromBody } from '@/features/gist/gist-hero-media';

describe('heroMediaFromBody', () => {
  it('uses explicit cover image over earlier images', () => {
    const hero = heroMediaFromBody({
      type: 'doc',
      content: [
        {
          type: 'gistImage',
          attrs: { storagePath: 'images/first.jpg', isCover: false },
        },
        {
          type: 'gistImage',
          attrs: { storagePath: 'images/cover.jpg', isCover: true },
        },
      ],
    });
    expect(hero.attachment_path).toBe('images/cover.jpg');
  });

  it('uses explicit cover video when marked', () => {
    const hero = heroMediaFromBody({
      type: 'doc',
      content: [
        {
          type: 'gistImage',
          attrs: { storagePath: 'images/first.jpg' },
        },
        {
          type: 'gistVideo',
          attrs: {
            storagePath: 'videos/hero.mp4',
            posterPath: 'posters/hero.jpg',
            durationMs: 1200,
            isCover: true,
          },
        },
      ],
    });
    expect(hero.video_path).toBe('videos/hero.mp4');
    expect(hero.attachment_path).toBeNull();
  });

  it('falls back to first image then first video', () => {
    const hero = heroMediaFromBody({
      type: 'doc',
      content: [
        {
          type: 'gistVideo',
          attrs: { storagePath: 'videos/a.mp4', posterPath: null, durationMs: null },
        },
        {
          type: 'gistImage',
          attrs: { storagePath: 'images/a.jpg' },
        },
      ],
    });
    expect(hero.attachment_path).toBe('images/a.jpg');
  });
});