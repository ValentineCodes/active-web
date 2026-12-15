export const GIST_COMMENT_EDITING_CHIP_LABEL = 'Editing your comment';

export function gistCommentComposerIsEditMode(editingCommentId: string | null): boolean {
  return editingCommentId != null;
}

export function gistCommentComposerModesConflict(
  replyToId: string | null,
  editingCommentId: string | null,
): boolean {
  return Boolean(replyToId && editingCommentId);
}