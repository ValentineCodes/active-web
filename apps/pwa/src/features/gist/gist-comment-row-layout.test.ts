import { describe, expect, it } from 'vitest';

import {
  GIST_COMMENT_AVATAR_GAP_PX,
  GIST_COMMENT_AVATAR_SIZE_PX,
  GIST_COMMENT_NAME_START_PX,
  GIST_COMMENT_PAGE_INSET_PX,
  GIST_COMMENT_PARENT_AVATAR_LINE_START_Y_PX,
  GIST_COMMENT_REPLY_CONNECTOR_AVATAR_GAP_PX,
  GIST_COMMENT_REPLY_CONNECTOR_HORIZONTAL_PX,
  GIST_COMMENT_REPLY_CONTENT_PADDING_LEFT_PX,
  GIST_COMMENT_REPLY_TEXT_START_PX,
  GIST_COMMENT_OVERFLOW_MENU_ANCHOR_CLASS,
  GIST_COMMENT_REPLY_THREAD_TOGGLE_TEXT_CLASS,
  GIST_COMMENT_ROW_PADDING_Y_PX,
  GIST_COMMENT_THREAD_LINE_OFFSET_PX,
  GIST_COMMENT_THREAD_LINE_WIDTH_PX,
  gistCommentLastReplyElbowYFromThreadTopPx,
  gistCommentThreadLineIsCapped,
  gistCommentDefaultRepliesExpanded,
  gistCommentExpandHiddenRepliesLabel,
  gistCommentHiddenReplyCount,
  gistCommentShouldCollapseReplies,
  gistCommentThreadLineEndElbowYFromRowTopPx,
  gistCommentThreadLineEndsAtExpandRow,
  gistCommentThreadLineEndsAtHideRow,
  gistCommentThreadLineIsVisible,
  gistCommentThreadVerticalSpanPx,
  gistCommentVisibleReplies,
} from '@/features/gist/gist-comment-row-layout';

describe('gist comment row layout', () => {
  it('aligns reply avatars with parent author name start', () => {
    expect(GIST_COMMENT_NAME_START_PX).toBe(
      GIST_COMMENT_PAGE_INSET_PX + GIST_COMMENT_AVATAR_SIZE_PX + GIST_COMMENT_AVATAR_GAP_PX,
    );
    expect(GIST_COMMENT_NAME_START_PX).toBe(64);
    expect(
      GIST_COMMENT_PAGE_INSET_PX + GIST_COMMENT_REPLY_CONTENT_PADDING_LEFT_PX,
    ).toBe(GIST_COMMENT_NAME_START_PX);
  });

  it('aligns reply thread toggles with the reply avatar column', () => {
    expect(
      GIST_COMMENT_PAGE_INSET_PX + GIST_COMMENT_REPLY_CONTENT_PADDING_LEFT_PX,
    ).toBe(GIST_COMMENT_NAME_START_PX);
    expect(GIST_COMMENT_REPLY_TEXT_START_PX).toBe(
      GIST_COMMENT_NAME_START_PX + GIST_COMMENT_AVATAR_SIZE_PX + GIST_COMMENT_AVATAR_GAP_PX,
    );
    expect(GIST_COMMENT_REPLY_THREAD_TOGGLE_TEXT_CLASS).toContain('text-ink');
    expect(GIST_COMMENT_REPLY_THREAD_TOGGLE_TEXT_CLASS).toContain('font-semibold');
    expect(GIST_COMMENT_REPLY_THREAD_TOGGLE_TEXT_CLASS).not.toContain('text-active');
    expect(GIST_COMMENT_OVERFLOW_MENU_ANCHOR_CLASS).toContain('self-start');
    expect(GIST_COMMENT_OVERFLOW_MENU_ANCHOR_CLASS).toContain('overflow-visible');
  });

  it('starts the vertical thread at parent avatar vertical center', () => {
    expect(GIST_COMMENT_PARENT_AVATAR_LINE_START_Y_PX).toBe(
      GIST_COMMENT_ROW_PADDING_Y_PX + GIST_COMMENT_AVATAR_SIZE_PX / 2,
    );
    expect(GIST_COMMENT_THREAD_LINE_OFFSET_PX).toBe(
      GIST_COMMENT_PAGE_INSET_PX + GIST_COMMENT_AVATAR_SIZE_PX / 2,
    );
    expect(GIST_COMMENT_THREAD_LINE_WIDTH_PX).toBe(2);
  });

  it('ends the L connector before the reply avatar with an 8px gap', () => {
    expect(GIST_COMMENT_REPLY_CONNECTOR_AVATAR_GAP_PX).toBeGreaterThanOrEqual(5);
    expect(GIST_COMMENT_REPLY_CONNECTOR_AVATAR_GAP_PX).toBeLessThanOrEqual(10);
    expect(
      GIST_COMMENT_THREAD_LINE_OFFSET_PX +
        GIST_COMMENT_REPLY_CONNECTOR_HORIZONTAL_PX +
        GIST_COMMENT_REPLY_CONNECTOR_AVATAR_GAP_PX,
    ).toBe(GIST_COMMENT_NAME_START_PX);
  });

  it('keeps the vertical thread visible and caps it at the last reply elbow', () => {
    const lastReplyTop = 200;
    const elbowY = gistCommentLastReplyElbowYFromThreadTopPx(lastReplyTop);
    const span = gistCommentThreadVerticalSpanPx(elbowY);
    expect(span).toBe(elbowY - GIST_COMMENT_PARENT_AVATAR_LINE_START_Y_PX);
    expect(span).toBeGreaterThan(0);

    expect(gistCommentThreadLineIsVisible(true, null)).toBe(true);
    expect(gistCommentThreadLineIsVisible(true, span)).toBe(true);
    expect(gistCommentThreadLineIsVisible(true, 0)).toBe(false);
    expect(gistCommentThreadLineIsVisible(false, span)).toBe(false);

    expect(gistCommentThreadLineIsCapped(null)).toBe(false);
    expect(gistCommentThreadLineIsCapped(span)).toBe(true);
  });

  it('collapses to the first reply by default when a parent has multiple replies', () => {
    const replies = ['a', 'b', 'c'];
    expect(gistCommentShouldCollapseReplies(replies.length)).toBe(true);
    expect(gistCommentDefaultRepliesExpanded(replies.length)).toBe(false);
    expect(gistCommentVisibleReplies(replies, false)).toEqual(['a']);
    expect(gistCommentHiddenReplyCount(replies.length, false)).toBe(2);
    expect(gistCommentExpandHiddenRepliesLabel(2)).toBe('2 replies');
  });

  it('pluralizes the expand trigger for a single hidden reply', () => {
    expect(gistCommentHiddenReplyCount(2, false)).toBe(1);
    expect(gistCommentExpandHiddenRepliesLabel(1)).toBe('1 reply');
  });

  it('expands all replies and can collapse again from the layout helpers', () => {
    const replies = [1, 2, 3];
    expect(gistCommentVisibleReplies(replies, true)).toEqual([1, 2, 3]);
    expect(gistCommentHiddenReplyCount(replies.length, true)).toBe(0);
    expect(gistCommentShouldCollapseReplies(1)).toBe(false);
    expect(gistCommentVisibleReplies(['only'], false)).toEqual(['only']);
  });

  it('caps the thread at the collapse trigger elbow when replies are collapsed', () => {
    const firstReplyTop = 120;
    const collapseTriggerTop = 200;
    const collapsedEnd = gistCommentThreadLineEndElbowYFromRowTopPx(collapseTriggerTop);
    const hideRowTop = 360;
    const expandedEnd = gistCommentThreadLineEndElbowYFromRowTopPx(hideRowTop);
    expect(gistCommentThreadLineEndsAtExpandRow(true, false)).toBe(true);
    expect(gistCommentThreadLineEndsAtHideRow(true, true)).toBe(true);
    expect(gistCommentThreadVerticalSpanPx(collapsedEnd)).toBeLessThan(
      gistCommentThreadVerticalSpanPx(expandedEnd),
    );
    expect(gistCommentThreadVerticalSpanPx(gistCommentThreadLineEndElbowYFromRowTopPx(firstReplyTop))).toBeLessThan(
      gistCommentThreadVerticalSpanPx(collapsedEnd),
    );
  });

  it('extends the vertical thread through expanded replies to the hide row elbow', () => {
    const lastReplyTop = 280;
    const hideRowTop = 360;
    const endAtLastReply = gistCommentThreadLineEndElbowYFromRowTopPx(lastReplyTop);
    const endAtHide = gistCommentThreadLineEndElbowYFromRowTopPx(hideRowTop);
    expect(gistCommentThreadVerticalSpanPx(endAtHide)).toBeGreaterThan(
      gistCommentThreadVerticalSpanPx(endAtLastReply),
    );
  });
});