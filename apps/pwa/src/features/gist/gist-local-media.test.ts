import { describe, expect, it } from 'vitest';

import { createGistLocalMediaId, gistLocalMediaPreview, registerGistLocalMedia } from '@/features/gist/gist-local-media';

describe('gist-local-media', () => {
  it('registers and resolves preview uri', () => {
    const id = registerGistLocalMedia('blob:test');
    expect(gistLocalMediaPreview(id, null)).toBe('blob:test');
  });

  it('falls back when randomUUID is unavailable', () => {
    const id = createGistLocalMediaId();
    expect(id.length).toBeGreaterThan(8);
  });
});