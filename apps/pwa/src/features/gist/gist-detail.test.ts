import { describe, expect, it } from 'vitest';

import {
  GIST_DETAIL_BODY_LOADING_PLACEHOLDER,
  gistDetailPreviewFromFeed,
  isGistDetailBodyLoadingPlaceholder,
  parseGistDetailBody,
} from '@/features/gist/gist-detail';
import type { PublicGist } from '@/features/gist/gist-public';

const sampleGist: PublicGist = {
  gist_id: 'g1',
  author_id: 'u1',
  author_display_name: 'Alex',
  author_avatar_path: null,
  title: 'Hello',
  summary: 'Short summary',
  feel: 'info',
  location_label: 'Lagos',
  latitude: 1,
  longitude: 2,
  posted_at: '2026-01-01T00:00:00Z',
  attachment_path: null,
  video_path: null,
  video_poster_path: null,
  video_duration_ms: null,
  distance_m: 100,
};

describe('gist detail feed preview', () => {
  it('parses jsonb body from browse_gist', () => {
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }] };
    expect(parseGistDetailBody(doc)).toEqual(doc);
    expect(parseGistDetailBody(JSON.stringify(doc))).toEqual(doc);
  });

  it('marks feed-seeded body placeholder', () => {
    const preview = gistDetailPreviewFromFeed(sampleGist);
    expect(preview.title).toBe('Hello');
    expect(isGistDetailBodyLoadingPlaceholder(preview.body)).toBe(true);
    expect(isGistDetailBodyLoadingPlaceholder({ type: 'doc', content: [] })).toBe(false);
    expect(preview.body).toBe(GIST_DETAIL_BODY_LOADING_PLACEHOLDER);
  });
});