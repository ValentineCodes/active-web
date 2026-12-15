'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { useOptionalUserId } from '@/features/auth/use-user-id';
import {
  patchGistCommentsCacheReaction,
  persistGistCommentViewerReaction,
} from '@/features/gist/gist-comment-api';
import {
  EMPTY_GIST_REACTION_COUNTS,
  gistReactionCountsAfterToggle,
  initialGistViewerReactionUi,
  nextGistViewerReaction,
  type GistReactionCounts,
  type GistViewerReaction,
  type GistViewerReactionSeed,
} from '@/features/gist/gist-viewer-reaction';

type ViewerReactionUi = {
  reaction: GistViewerReaction | null;
  counts: GistReactionCounts;
};

const emptyUi: ViewerReactionUi = { reaction: null, counts: EMPTY_GIST_REACTION_COUNTS };

function persistErrorDetail(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message: unknown }).message;
    if (typeof message === 'string') return message;
  }
  if (error instanceof Error) return error.message;
  return String(error);
}

export function useGistCommentReaction(
  gistId: string,
  commentId: string,
  initial: GistViewerReactionSeed,
  options?: { persistToServer?: boolean },
) {
  const queryClient = useQueryClient();
  const viewerUserId = useOptionalUserId() ?? null;
  const persistToServer = options?.persistToServer ?? false;
  const serverLikeCount = initial.counts.like_count;
  const serverDislikeCount = initial.counts.dislike_count;
  const serverViewerReaction = initial.viewerReaction;
  const hasLocalEditsRef = useRef(false);

  const seedFromServer = useCallback(
    () =>
      initialGistViewerReactionUi(
        commentId,
        {
          counts: { like_count: serverLikeCount, dislike_count: serverDislikeCount },
          viewerReaction: serverViewerReaction,
        },
        { persistToServer },
      ),
    [commentId, persistToServer, serverDislikeCount, serverLikeCount, serverViewerReaction],
  );

  const [ui, setUi] = useState<ViewerReactionUi>(() => seedFromServer());

  useEffect(() => {
    hasLocalEditsRef.current = false;
  }, [commentId]);

  useEffect(() => {
    if (hasLocalEditsRef.current) return;
    setUi(seedFromServer());
  }, [seedFromServer, serverDislikeCount, serverLikeCount, serverViewerReaction]);

  const toggleReaction = useCallback(
    (pressed: GistViewerReaction) => {
      hasLocalEditsRef.current = true;
      setUi((prev) => ({
        reaction: nextGistViewerReaction(prev.reaction, pressed),
        counts: gistReactionCountsAfterToggle(prev.counts, prev.reaction, pressed),
      }));

      if (!persistToServer) {
        return;
      }

      void persistGistCommentViewerReaction(commentId, pressed)
        .then((result) => {
          hasLocalEditsRef.current = false;
          patchGistCommentsCacheReaction(queryClient, gistId, viewerUserId, commentId, result);
          setUi({
            reaction: result.viewer_reaction,
            counts: {
              like_count: result.like_count,
              dislike_count: result.dislike_count,
            },
          });
        })
        .catch((err: unknown) => {
          if (import.meta.env.DEV) {
            console.debug('[set_gist_comment_viewer_reaction] failed', {
              commentId,
              message: persistErrorDetail(err),
            });
          }
          toast.message('Could not save your reaction. Try again.');
        });
    },
    [commentId, gistId, persistToServer, queryClient, viewerUserId],
  );

  return {
    reaction: ui.reaction,
    counts: ui.counts,
    toggleReaction,
  };
}