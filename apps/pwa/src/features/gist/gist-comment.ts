import {
  parseGistReactionCount,
  parseGistViewerReaction,
  type GistReactionCounts,
  type GistViewerReaction,
} from '@/features/gist/gist-viewer-reaction';

export type GistComment = {
  comment_id: string;
  gist_id: string;
  parent_comment_id: string | null;
  user_id: string;
  author_display_name: string | null;
  author_avatar_path: string | null;
  body: string;
  like_count: number;
  dislike_count: number;
  viewer_reaction: GistViewerReaction | null;
  created_at: string;
  pinned_at: string | null;
  gist_owner_display_name: string | null;
  gist_owner_liked: boolean;
};

export type GistCommentThread = GistComment & {
  replies: GistComment[];
};

export function gistCommentFromRow(row: {
  comment_id: string;
  gist_id: string;
  parent_comment_id?: string | null;
  user_id: string;
  author_display_name?: string | null;
  author_avatar_path?: string | null;
  body: string;
  like_count?: number | null;
  dislike_count?: number | null;
  viewer_reaction?: unknown;
  created_at: string;
  pinned_at?: string | null;
  gist_owner_display_name?: string | null;
  gist_owner_liked?: boolean | null;
}): GistComment {
  return {
    comment_id: row.comment_id,
    gist_id: row.gist_id,
    parent_comment_id: row.parent_comment_id ?? null,
    user_id: row.user_id,
    author_display_name: row.author_display_name ?? null,
    author_avatar_path: row.author_avatar_path ?? null,
    body: row.body,
    like_count: parseGistReactionCount(row.like_count),
    dislike_count: parseGistReactionCount(row.dislike_count),
    viewer_reaction: parseGistViewerReaction(row.viewer_reaction),
    created_at: row.created_at,
    pinned_at: row.pinned_at ?? null,
    gist_owner_display_name: row.gist_owner_display_name ?? null,
    gist_owner_liked: Boolean(row.gist_owner_liked),
  };
}

export function gistCommentThreadFromBrowseRow(row: {
  comment_id: string;
  gist_id: string;
  parent_comment_id?: string | null;
  user_id: string;
  author_display_name?: string | null;
  author_avatar_path?: string | null;
  body: string;
  like_count?: number | null;
  dislike_count?: number | null;
  viewer_reaction?: unknown;
  created_at: string;
  pinned_at?: string | null;
  gist_owner_display_name?: string | null;
  gist_owner_liked?: boolean | null;
  replies?: unknown;
}): GistCommentThread {
  const parent = gistCommentFromRow(row);
  const repliesRaw = Array.isArray(row.replies) ? row.replies : [];
  const replies = repliesRaw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) =>
      gistCommentFromRow({
        comment_id: String(item.comment_id),
        gist_id: String(item.gist_id ?? parent.gist_id),
        parent_comment_id: item.parent_comment_id != null ? String(item.parent_comment_id) : parent.comment_id,
        user_id: String(item.user_id),
        author_display_name:
          typeof item.author_display_name === 'string' ? item.author_display_name : null,
        author_avatar_path:
          typeof item.author_avatar_path === 'string' ? item.author_avatar_path : null,
        body: String(item.body ?? ''),
        like_count: parseGistReactionCount(item.like_count),
        dislike_count: parseGistReactionCount(item.dislike_count),
        viewer_reaction: item.viewer_reaction,
        created_at: String(item.created_at ?? ''),
        pinned_at: null,
        gist_owner_display_name:
          typeof item.gist_owner_display_name === 'string'
            ? item.gist_owner_display_name
            : parent.gist_owner_display_name,
        gist_owner_liked: Boolean(item.gist_owner_liked),
      }),
    );

  return { ...parent, replies };
}

export type GistCommentReactionPatch = {
  like_count: number;
  dislike_count: number;
  viewer_reaction: GistViewerReaction | null;
};

export function patchGistCommentReaction(
  comment: GistComment,
  patch: GistCommentReactionPatch,
): GistComment {
  return {
    ...comment,
    like_count: patch.like_count,
    dislike_count: patch.dislike_count,
    viewer_reaction: patch.viewer_reaction,
  };
}

export function patchGistCommentCounts(
  comment: GistComment,
  counts: GistReactionCounts,
): GistComment {
  return {
    ...comment,
    like_count: counts.like_count,
    dislike_count: counts.dislike_count,
  };
}