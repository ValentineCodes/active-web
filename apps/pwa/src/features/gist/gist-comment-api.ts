import {
  gistCommentThreadFromBrowseRow,
  type GistCommentReactionPatch,
  type GistCommentThread,
  patchGistCommentReaction,
} from '@/features/gist/gist-comment';
import type { GistViewerReaction } from '@/features/gist/gist-viewer-reaction';
import { parseGistReactionCount } from '@/features/gist/gist-viewer-reaction';
import { waitForSupabaseAuthReady } from '@/features/gist/gist-browse-api';
import type { GistDetail } from '@/features/gist/gist-detail';
import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/database.types';
import type { QueryClient } from '@tanstack/react-query';
import type { RpcRow } from '@/lib/supabase/types';

type Functions = Database['public']['Functions'];

export type BrowseGistCommentRow = RpcRow<Functions['browse_gist_comments']['Returns']>;

const GIST_COMMENTS_PAGE_SIZE = 20;

export async function fetchGistCommentsPage(
  gistId: string,
  cursor: string | null,
): Promise<GistCommentThread[]> {
  await waitForSupabaseAuthReady();
  const { data, error } = await supabase.rpc('browse_gist_comments', {
    p_gist_id: gistId,
    p_cursor: cursor ?? undefined,
    p_limit: GIST_COMMENTS_PAGE_SIZE,
  });
  if (error) throw error;
  return ((data ?? []) as BrowseGistCommentRow[]).map(gistCommentThreadFromBrowseRow);
}

export async function updateGistComment(commentId: string, body: string): Promise<void> {
  await waitForSupabaseAuthReady();
  const { error } = await supabase.rpc('update_gist_comment', {
    p_comment_id: commentId,
    p_body: body.trim(),
  });
  if (error) throw error;
}

export async function deleteGistComment(commentId: string): Promise<number> {
  await waitForSupabaseAuthReady();
  const { data, error } = await supabase.rpc('delete_gist_comment', {
    p_comment_id: commentId,
  });
  if (error) throw error;
  return typeof data === 'number' ? data : Number(data ?? 0);
}

export async function setGistCommentPinned(
  gistId: string,
  commentId: string,
  pinned: boolean,
): Promise<void> {
  await waitForSupabaseAuthReady();
  const { error } = await supabase.rpc('set_gist_comment_pinned', {
    p_gist_id: gistId,
    p_comment_id: commentId,
    p_pinned: pinned,
  });
  if (error) throw error;
}

export async function createGistComment(
  gistId: string,
  body: string,
  parentCommentId: string | null,
): Promise<string> {
  await waitForSupabaseAuthReady();
  const { data, error } = await supabase.rpc('create_gist_comment', {
    p_gist_id: gistId,
    p_body: body.trim(),
    p_parent_comment_id: parentCommentId ?? undefined,
  });
  if (error) throw error;
  if (!data) throw new Error('Comment was not saved.');
  return String(data);
}

export type PersistedGistCommentReaction = GistCommentReactionPatch;

export async function persistGistCommentViewerReaction(
  commentId: string,
  pressed: GistViewerReaction,
): Promise<PersistedGistCommentReaction> {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session?.user) {
    throw new Error('Sign in to react to comments.');
  }

  const { data, error } = await supabase.rpc('set_gist_comment_viewer_reaction', {
    p_comment_id: commentId,
    p_pressed: pressed,
  });
  if (error) throw error;

  const row = data?.[0];
  if (!row) {
    throw new Error('Reaction was not saved.');
  }

  const viewerReaction =
    row.viewer_reaction === 'like' || row.viewer_reaction === 'dislike'
      ? row.viewer_reaction
      : null;

  return {
    viewer_reaction: viewerReaction,
    like_count: parseGistReactionCount(row.like_count),
    dislike_count: parseGistReactionCount(row.dislike_count),
  };
}

export function patchGistCommentsCacheReaction(
  client: QueryClient,
  gistId: string,
  viewerUserId: string | null,
  commentId: string,
  patch: GistCommentReactionPatch,
) {
  const applyThread = (threads: GistCommentThread[] | undefined) => {
    if (!threads) return threads;
    return threads.map((thread) => {
      if (thread.comment_id === commentId) {
        return { ...thread, ...patchGistCommentReaction(thread, patch) };
      }
      const replyIndex = thread.replies.findIndex((r) => r.comment_id === commentId);
      if (replyIndex < 0) return thread;
      const reply = thread.replies[replyIndex];
      if (!reply) return thread;
      const replies = [...thread.replies];
      replies[replyIndex] = patchGistCommentReaction(reply, patch);
      return { ...thread, replies };
    });
  };

  client.setQueriesData<{ pages: GistCommentThread[][]; pageParams: unknown[] }>(
    { queryKey: queryKeys.gistComments(gistId, viewerUserId) },
    (old) => {
      if (!old) return old;
      return {
        ...old,
        pages: old.pages.map((page) => applyThread(page) ?? page),
      };
    },
  );
}

export function bumpBrowseGistCommentCount(
  client: QueryClient,
  gistId: string,
  viewerUserId: string | null,
  delta: number,
) {
  const apply = (old: GistDetail | null | undefined) => {
    if (!old || old.gist_id !== gistId) return old;
    return { ...old, comment_count: Math.max(0, old.comment_count + delta) };
  };

  client.setQueryData(queryKeys.browseGistReference(gistId, viewerUserId), apply);
  client.setQueriesData({ queryKey: ['browse-gist', gistId] }, apply);
}

export { GIST_COMMENTS_PAGE_SIZE };