'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { useOptionalUserId } from '@/features/auth/use-user-id';
import { patchBrowseGistReactionCounts } from '@/features/gist/gist-browse-api';
import { persistGistViewerReaction } from '@/features/gist/gist-reaction-api';
import {
  EMPTY_GIST_REACTION_COUNTS,
  gistReactionCountsAfterToggle,
  initialGistViewerReactionUi,
  nextGistViewerReaction,
  writeGistViewerReaction,
  type GistReactionCounts,
  type GistViewerReaction,
  type GistViewerReactionSeed,
} from '@/features/gist/gist-viewer-reaction';
import type { Position } from '@/lib/geolocation';

type ViewerReactionUi = {
  reaction: GistViewerReaction | null;
  counts: GistReactionCounts;
};

const emptyUi: ViewerReactionUi = { reaction: null, counts: EMPTY_GIST_REACTION_COUNTS };

function persistErrorDetail(error: unknown): {
  message: string;
  httpStatus: number | null;
  code: string | null;
} {
  if (error && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    const message =
      typeof record.message === 'string'
        ? record.message
        : error instanceof Error
          ? error.message
          : String(error);
    const httpStatus = typeof record.status === 'number' ? record.status : null;
    const code = typeof record.code === 'string' ? record.code : null;
    return { message, httpStatus, code };
  }
  return { message: String(error), httpStatus: null, code: null };
}

export function useGistViewerReaction(
  gistId: string,
  initial: GistViewerReactionSeed,
  options?: {
    persistToServer?: boolean;
    detailReady?: boolean;
    browsePosition?: Position | null;
  },
) {
  const queryClient = useQueryClient();
  const viewerUserId = useOptionalUserId() ?? null;
  const persistToServer = options?.persistToServer ?? false;
  const detailReady = options?.detailReady ?? true;
  const browsePosition = options?.browsePosition ?? null;
  const serverLikeCount = initial.counts.like_count;
  const serverDislikeCount = initial.counts.dislike_count;
  const serverViewerReaction = initial.viewerReaction;
  const hasLocalEditsRef = useRef(false);

  const seedFromServer = useCallback(
    () =>
      initialGistViewerReactionUi(
        gistId,
        {
          counts: { like_count: serverLikeCount, dislike_count: serverDislikeCount },
          viewerReaction: serverViewerReaction,
        },
        { persistToServer },
      ),
    [gistId, persistToServer, serverDislikeCount, serverLikeCount, serverViewerReaction],
  );

  const [ui, setUi] = useState<ViewerReactionUi>(() => (detailReady ? seedFromServer() : emptyUi));

  useEffect(() => {
    hasLocalEditsRef.current = false;
  }, [gistId]);

  useEffect(() => {
    if (!detailReady) {
      setUi(emptyUi);
      return;
    }
    if (hasLocalEditsRef.current) return;
    setUi(seedFromServer());
  }, [
    detailReady,
    seedFromServer,
    serverDislikeCount,
    serverLikeCount,
    serverViewerReaction,
  ]);

  const toggleReaction = useCallback(
    (pressed: GistViewerReaction) => {
      hasLocalEditsRef.current = true;
      setUi((prev) => {
        const nextReaction = nextGistViewerReaction(prev.reaction, pressed);
        if (!persistToServer) {
          writeGistViewerReaction(gistId, nextReaction);
        }
        return {
          reaction: nextReaction,
          counts: gistReactionCountsAfterToggle(prev.counts, prev.reaction, pressed),
        };
      });

      if (!persistToServer) {
        return;
      }

      void persistGistViewerReaction(gistId, pressed)
        .then((result) => {
          hasLocalEditsRef.current = false;
          patchBrowseGistReactionCounts(
            queryClient,
            gistId,
            {
              like_count: result.counts.like_count,
              dislike_count: result.counts.dislike_count,
              viewer_reaction: result.viewerReaction,
            },
            browsePosition,
            viewerUserId,
          );
          setUi({
            reaction: result.viewerReaction,
            counts: result.counts,
          });
          if (import.meta.env.DEV) {
            console.debug('[set_gist_viewer_reaction] persisted', {
              gistId,
              viewer_reaction: result.viewerReaction,
              like_count: result.counts.like_count,
              dislike_count: result.counts.dislike_count,
            });
          }
        })
        .catch((err: unknown) => {
          const detail = persistErrorDetail(err);
          if (import.meta.env.DEV) {
            console.debug('[set_gist_viewer_reaction] failed', {
              gistId,
              pressed,
              ...detail,
            });
          }
          toast.message('Could not save your reaction. Try again.');
        });
    },
    [browsePosition, gistId, persistToServer, queryClient, viewerUserId],
  );

  return {
    reaction: ui.reaction,
    counts: ui.counts,
    toggleReaction,
  };
}