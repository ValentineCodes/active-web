/** GistCommentRow: px-5 page inset, Avatar xs 32px, gap-3 between avatar and text. */
export const GIST_COMMENT_PAGE_INSET_PX = 20;
export const GIST_COMMENT_AVATAR_SIZE_PX = 32;
export const GIST_COMMENT_AVATAR_GAP_PX = 12;
export const GIST_COMMENT_ROW_PADDING_Y_PX = 12;

/** Horizontal start of author name on parent rows (and reply row avatars). */
export const GIST_COMMENT_NAME_START_PX =
  GIST_COMMENT_PAGE_INSET_PX + GIST_COMMENT_AVATAR_SIZE_PX + GIST_COMMENT_AVATAR_GAP_PX;

/** Thread line: centered under parent avatar within the page inset. */
export const GIST_COMMENT_THREAD_LINE_OFFSET_PX =
  GIST_COMMENT_PAGE_INSET_PX + GIST_COMMENT_AVATAR_SIZE_PX / 2;

export const GIST_COMMENT_THREAD_LINE_WIDTH_PX = 2;

/** pl-* inside px-5 reply block so avatar column matches {@link GIST_COMMENT_NAME_START_PX}. */
export const GIST_COMMENT_REPLY_CONTENT_PADDING_LEFT_PX =
  GIST_COMMENT_NAME_START_PX - GIST_COMMENT_PAGE_INSET_PX;

/** Reply author name / body start (after avatar + gap in a reply row). */
export const GIST_COMMENT_REPLY_TEXT_START_PX =
  GIST_COMMENT_NAME_START_PX + GIST_COMMENT_AVATAR_SIZE_PX + GIST_COMMENT_AVATAR_GAP_PX;

/** Shared expand/hide toggle label styling (ink body color, semibold). */
export const GIST_COMMENT_REPLY_THREAD_TOGGLE_TEXT_CLASS = 'text-sm font-semibold text-ink';

/** Ellipsis trigger anchor; menu panel portals to body with fixed positioning. */
export const GIST_COMMENT_OVERFLOW_MENU_ANCHOR_CLASS =
  'relative shrink-0 self-start overflow-visible';

/** Vertical thread starts at the parent avatar vertical midpoint (bottom half). */
export const GIST_COMMENT_PARENT_AVATAR_LINE_START_Y_PX =
  GIST_COMMENT_ROW_PADDING_Y_PX + GIST_COMMENT_AVATAR_SIZE_PX / 2;

/** Gap between the L connector tip and the reply avatar's left edge. */
export const GIST_COMMENT_REPLY_CONNECTOR_AVATAR_GAP_PX = 8;

/** Horizontal arm length from the vertical thread toward the reply avatar (stops before the gap). */
export const GIST_COMMENT_REPLY_CONNECTOR_HORIZONTAL_PX =
  GIST_COMMENT_NAME_START_PX -
  GIST_COMMENT_THREAD_LINE_OFFSET_PX -
  GIST_COMMENT_REPLY_CONNECTOR_AVATAR_GAP_PX;

export const GIST_COMMENT_REPLY_AVATAR_CENTER_Y_PX =
  GIST_COMMENT_ROW_PADDING_Y_PX + GIST_COMMENT_AVATAR_SIZE_PX / 2;

export function gistCommentThreadVerticalSpanPx(lastReplyElbowYFromThreadTop: number): number {
  return Math.max(0, lastReplyElbowYFromThreadTop - GIST_COMMENT_PARENT_AVATAR_LINE_START_Y_PX);
}

export function gistCommentLastReplyElbowYFromThreadTopPx(lastReplyTopFromThreadTop: number): number {
  return lastReplyTopFromThreadTop + GIST_COMMENT_REPLY_AVATAR_CENTER_Y_PX;
}

/** Vertical line is shown for threaded parents; null height = measure pending (full thread fallback). */
export function gistCommentThreadLineIsVisible(
  hasReplies: boolean,
  cappedHeightPx: number | null,
): boolean {
  return hasReplies && (cappedHeightPx === null || cappedHeightPx > 0);
}

export function gistCommentThreadLineIsCapped(cappedHeightPx: number | null): boolean {
  return cappedHeightPx != null && cappedHeightPx > 0;
}

export function gistCommentShouldCollapseReplies(replyCount: number): boolean {
  return replyCount > 1;
}

export function gistCommentHiddenReplyCount(replyCount: number, repliesExpanded: boolean): number {
  if (!gistCommentShouldCollapseReplies(replyCount) || repliesExpanded) return 0;
  return replyCount - 1;
}

export function gistCommentExpandHiddenRepliesLabel(hiddenCount: number): string {
  return hiddenCount === 1 ? '1 reply' : `${hiddenCount} replies`;
}

export function gistCommentVisibleReplies<T>(replies: T[], repliesExpanded: boolean): T[] {
  if (!gistCommentShouldCollapseReplies(replies.length) || repliesExpanded) {
    return replies;
  }
  return replies.slice(0, 1);
}

export function gistCommentDefaultRepliesExpanded(replyCount: number): boolean {
  return !gistCommentShouldCollapseReplies(replyCount);
}

/** Y offset from thread top where the vertical line should end (reply or thread-action row). */
export function gistCommentThreadLineEndElbowYFromRowTopPx(rowTopFromThreadTop: number): number {
  return rowTopFromThreadTop + GIST_COMMENT_REPLY_AVATAR_CENTER_Y_PX;
}

export function gistCommentThreadLineEndsAtExpandRow(
  collapsible: boolean,
  repliesExpanded: boolean,
): boolean {
  return collapsible && !repliesExpanded;
}

export function gistCommentThreadLineEndsAtHideRow(
  collapsible: boolean,
  repliesExpanded: boolean,
): boolean {
  return collapsible && repliesExpanded;
}

/** @deprecated Use {@link GIST_COMMENT_REPLY_CONTENT_PADDING_LEFT_PX}. */
export const GIST_COMMENT_REPLY_THREAD_PADDING_LEFT_PX =
  GIST_COMMENT_NAME_START_PX -
  GIST_COMMENT_THREAD_LINE_OFFSET_PX -
  GIST_COMMENT_THREAD_LINE_WIDTH_PX;

/** @deprecated Use {@link GIST_COMMENT_REPLY_CONTENT_PADDING_LEFT_PX}. */
export const GIST_COMMENT_REPLY_THREAD_MARGIN_LEFT_PX =
  GIST_COMMENT_THREAD_LINE_OFFSET_PX - GIST_COMMENT_PAGE_INSET_PX;