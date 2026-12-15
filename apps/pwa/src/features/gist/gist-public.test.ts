import { describe, expect, it } from 'vitest';

import { proximityLabelForGist, type PublicGist } from '@/features/gist/gist-public';

const baseGist: PublicGist = {
  gist_id: 'g1',
  author_id: 'u1',
  author_display_name: 'Alex',
  author_avatar_path: null,
  title: 'Title',
  summary: 'Summary',
  feel: 'info',
  location_label: 'Lagos, Nigeria',
  latitude: 0,
  longitude: 0,
  posted_at: '2026-01-01T00:00:00Z',
  attachment_path: null,
  video_path: null,
  video_poster_path: null,
  video_duration_ms: null,
  distance_m: 1200,
};

describe('proximityLabelForGist', () => {
  it('shows coarse location for the gist owner instead of hiding it', () => {
    expect(proximityLabelForGist(baseGist, true)).toBe('Lagos, Nigeria');
  });

  it('keeps proximity phrasing for other viewers when distance is known', () => {
    expect(proximityLabelForGist({ ...baseGist, distance_m: 6000 }, false)).toBe(
      'A few minutes away',
    );
  });
});