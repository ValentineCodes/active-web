import type { JSONContent } from '@tiptap/core';

import type { GistPostFeel } from '@/features/gist/gist-post-feel';
import type { PublicGist } from '@/features/gist/gist-public';
import {
  parseGistReactionCount,
  parseGistViewerReaction,
  type GistViewerReaction,
} from '@/features/gist/gist-viewer-reaction';

export type GistDetail = PublicGist & {
  body: JSONContent;
  like_count: number;
  dislike_count: number;
  /** False on feed-seeded cache until `browse_gist` returns global totals. */
  reactionCountsReady: boolean;
  viewer_reaction?: GistViewerReaction | null;
  comment_count: number;
};

/** Cached on feed→detail navigation until `browse_gist` returns the real document. */
export const GIST_DETAIL_BODY_LOADING_PLACEHOLDER: JSONContent = { type: 'doc', content: [] };

export function isGistDetailBodyLoadingPlaceholder(body: JSONContent): boolean {
  return body === GIST_DETAIL_BODY_LOADING_PLACEHOLDER;
}

export function parseGistDetailBody(raw: unknown): JSONContent {
  if (typeof raw === 'string') {
    try {
      return parseGistDetailBody(JSON.parse(raw) as unknown);
    } catch {
      return { type: 'doc', content: [] };
    }
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as JSONContent;
  }
  return { type: 'doc', content: [] };
}

export function gistDetailPreviewFromFeed(gist: PublicGist): GistDetail {
  return {
    ...gist,
    body: GIST_DETAIL_BODY_LOADING_PLACEHOLDER,
    like_count: 0,
    dislike_count: 0,
    reactionCountsReady: false,
    comment_count: 0,
  };
}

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
  like_count?: number | null;
  dislike_count?: number | null;
  viewer_reaction?: unknown;
  comment_count?: number | null;
  body: unknown;
}): GistDetail {
  const body = parseGistDetailBody(row.body);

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
    like_count: parseGistReactionCount(row.like_count),
    dislike_count: parseGistReactionCount(row.dislike_count),
    reactionCountsReady: row.like_count != null && row.dislike_count != null,
    viewer_reaction: parseGistViewerReaction(row.viewer_reaction),
    comment_count: parseGistReactionCount(row.comment_count),
    body,
  };
}