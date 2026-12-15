import type { GistReactionCounts, GistViewerReaction } from '@/features/gist/gist-viewer-reaction';
import { normalizeGistReactionCounts, parseGistReactionCount } from '@/features/gist/gist-viewer-reaction';
import { supabase } from '@/lib/supabase/client';

export type PersistedGistViewerReaction = {
  viewerReaction: GistViewerReaction | null;
  counts: GistReactionCounts;
};

export async function persistGistViewerReaction(
  gistId: string,
  pressed: GistViewerReaction,
): Promise<PersistedGistViewerReaction & { sessionUserId: string }> {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session?.user) {
    throw new Error('Sign in to save your reaction.');
  }
  if (!session.access_token) {
    throw new Error('No access token on session (Authorization header would be missing).');
  }

  const { data, error } = await supabase.rpc('set_gist_viewer_reaction', {
    p_gist_id: gistId,
    p_pressed: pressed,
  });
  if (error) throw error;

  const row = data?.[0];
  if (!row) {
    throw new Error('Reaction was not saved.');
  }

  const viewerReaction =
    row.viewer_reaction === 'like' || row.viewer_reaction === 'dislike' ? row.viewer_reaction : null;

  return {
    viewerReaction,
    counts: normalizeGistReactionCounts({
      like_count: parseGistReactionCount(row.like_count),
      dislike_count: parseGistReactionCount(row.dislike_count),
    }),
    sessionUserId: session.user.id,
  };
}