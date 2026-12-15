import { describe, expect, it } from 'vitest';

import {
  GIST_COMMENT_EDITING_CHIP_LABEL,
  gistCommentComposerIsEditMode,
  gistCommentComposerModesConflict,
} from '@/features/gist/gist-comment-composer-mode';

describe('gist comment composer mode', () => {
  it('uses the editing chip label in edit mode', () => {
    expect(GIST_COMMENT_EDITING_CHIP_LABEL).toBe('Editing your comment');
    expect(gistCommentComposerIsEditMode('c1')).toBe(true);
    expect(gistCommentComposerIsEditMode(null)).toBe(false);
  });

  it('does not allow reply and edit at the same time', () => {
    expect(gistCommentComposerModesConflict(null, null)).toBe(false);
    expect(gistCommentComposerModesConflict('p1', null)).toBe(false);
    expect(gistCommentComposerModesConflict(null, 'c1')).toBe(false);
    expect(gistCommentComposerModesConflict('p1', 'c1')).toBe(true);
  });
});