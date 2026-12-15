'use client';

import {
  GIST_COMMENT_PARENT_AVATAR_LINE_START_Y_PX,
  GIST_COMMENT_THREAD_LINE_OFFSET_PX,
  GIST_COMMENT_THREAD_LINE_WIDTH_PX,
} from '@/features/gist/gist-comment-row-layout';

/**
 * Vertical thread from the parent avatar midpoint through replies.
 * When {@link cappedHeightPx} is null, spans the thread until measurement lands.
 */
export function GistCommentThreadLine({
  cappedHeightPx,
}: {
  cappedHeightPx: number | null;
}) {
  const capped = cappedHeightPx != null && cappedHeightPx > 0;

  return (
    <div
      data-testid="gist-comment-thread-line"
      aria-hidden
      className="pointer-events-none absolute bg-hairline"
      style={{
        left: GIST_COMMENT_THREAD_LINE_OFFSET_PX - GIST_COMMENT_THREAD_LINE_WIDTH_PX / 2,
        top: GIST_COMMENT_PARENT_AVATAR_LINE_START_Y_PX,
        width: GIST_COMMENT_THREAD_LINE_WIDTH_PX,
        ...(capped ? { height: cappedHeightPx } : { bottom: 0 }),
      }}
    />
  );
}