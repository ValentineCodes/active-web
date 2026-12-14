import type { JSONContent } from '@tiptap/core';

import type { GistPostFeel } from '@/features/gist/gist-post-feel';
import type { PublicGist } from '@/features/gist/gist-public';

export type GistDetail = PublicGist & {
  body: JSONContent;
};

export function gistDetailFromBrowseRow(row: {
  gist_id: string;
  author_id: string;
  author_display_name: string | null;
  author_avatar_path: string | null;
  title: string;
  summary: string | null;
  feel: GistPostFeel;
  location_label: string;
  latitude: number;
  longitude: number;
  posted_at: string | null;
  attachment_path: string | null;
  video_path: string | null;
  video_poster_path: string | null;
  video_duration_ms: number | null;
  distance_m: number | null;
  body: unknown;
}): GistDetail {
  const body =
    row.body && typeof row.body === 'object' && !Array.isArray(row.body)
      ? (row.body as JSONContent)
      : { type: 'doc', content: [] };

  return {
    gist_id: row.gist_id,
    author_id: row.author_id,
    author_display_name: row.author_display_name,
    author_avatar_path: row.author_avatar_path,
    title: row.title,
    summary: row.summary ?? '',
    feel: row.feel,
    location_label: row.location_label,
    latitude: row.latitude,
    longitude: row.longitude,
    posted_at: row.posted_at ?? '',
    attachment_path: row.attachment_path,
    video_path: row.video_path,
    video_poster_path: row.video_poster_path,
    video_duration_ms: row.video_duration_ms,
    distance_m: row.distance_m,
    body,
  };
}