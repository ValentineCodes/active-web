'use client';

import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import {
  GIST_COMMENT_REPLY_AVATAR_CENTER_Y_PX,
  gistCommentThreadVerticalSpanPx,
} from '@/features/gist/gist-comment-row-layout';

export function useGistCommentThreadLineHeight(hasReplies: boolean, measureKey: string) {
  const threadRef = useRef<HTMLDivElement>(null);
  const lineEndRef = useRef<HTMLElement | null>(null);
  const [cappedHeightPx, setCappedHeightPx] = useState<number | null>(null);

  const measure = useCallback(() => {
    if (!hasReplies) {
      setCappedHeightPx(0);
      return;
    }
    const root = threadRef.current;
    const lineEnd = lineEndRef.current;
    if (!root || !lineEnd) return;

    const rowTop = lineEnd.getBoundingClientRect().top - root.getBoundingClientRect().top;
    const lastElbowY = rowTop + GIST_COMMENT_REPLY_AVATAR_CENTER_Y_PX;
    setCappedHeightPx(gistCommentThreadVerticalSpanPx(lastElbowY));
  }, [hasReplies]);

  const setThreadLineEndNode = useCallback(
    (node: HTMLElement | null) => {
      lineEndRef.current = node;
      if (node) {
        measure();
      }
    },
    [measure],
  );

  useLayoutEffect(() => {
    if (!hasReplies) {
      setCappedHeightPx(0);
      return;
    }

    setCappedHeightPx(null);
    measure();
    const frame = requestAnimationFrame(() => measure());

    const root = threadRef.current;
    if (!root) {
      return () => cancelAnimationFrame(frame);
    }

    const observer = new ResizeObserver(() => measure());
    observer.observe(root);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [hasReplies, measure, measureKey]);

  return { threadRef, setThreadLineEndNode, cappedHeightPx };
}