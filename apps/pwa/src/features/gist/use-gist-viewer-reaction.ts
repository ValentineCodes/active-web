'use client';

import { useCallback, useState } from 'react';

import {
  nextGistViewerReaction,
  readGistViewerReaction,
  writeGistViewerReaction,
  type GistViewerReaction,
} from '@/features/gist/gist-viewer-reaction';

export function useGistViewerReaction(gistId: string) {
  const [reaction, setReaction] = useState<GistViewerReaction | null>(() =>
    readGistViewerReaction(gistId),
  );

  const toggleReaction = useCallback(
    (pressed: GistViewerReaction) => {
      setReaction((current) => {
        const next = nextGistViewerReaction(current, pressed);
        writeGistViewerReaction(gistId, next);
        return next;
      });
    },
    [gistId],
  );

  return { reaction, toggleReaction };
}