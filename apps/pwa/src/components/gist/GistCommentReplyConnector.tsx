'use client';

import {
  GIST_COMMENT_AVATAR_SIZE_PX,
  GIST_COMMENT_REPLY_CONNECTOR_HORIZONTAL_PX,
  GIST_COMMENT_REPLY_AVATAR_CENTER_Y_PX,
  GIST_COMMENT_NAME_START_PX,
  GIST_COMMENT_THREAD_LINE_OFFSET_PX,
} from '@/features/gist/gist-comment-row-layout';

const CONNECTOR_OFFSET_LEFT_PX = GIST_COMMENT_NAME_START_PX - GIST_COMMENT_THREAD_LINE_OFFSET_PX;

/** L-shaped / curved elbow from the vertical thread toward the reply avatar (YouTube-style). */
export function GistCommentReplyConnector() {
  const elbowHeight = GIST_COMMENT_AVATAR_SIZE_PX / 2;

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute rounded-bl-xl border-b-2 border-l-2 border-hairline border-r-0 border-t-0"
      style={{
        left: -CONNECTOR_OFFSET_LEFT_PX,
        top: GIST_COMMENT_REPLY_AVATAR_CENTER_Y_PX - elbowHeight,
        width: GIST_COMMENT_REPLY_CONNECTOR_HORIZONTAL_PX,
        height: elbowHeight,
      }}
    />
  );
}