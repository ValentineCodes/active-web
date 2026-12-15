'use client';

import { IconButton } from '@/components/ui/IconButton';
import {
  GIST_COMMENT_EDITING_CHIP_LABEL,
  gistCommentComposerIsEditMode,
} from '@/features/gist/gist-comment-composer-mode';
import { cn } from '@/lib/cn';

const MAX_COMMENT_LENGTH = 2000;

type Props = {
  draft: string;
  onDraftChange: (value: string) => void;
  replyToId: string | null;
  replyToAuthorName: string | null;
  onCancelReply: () => void;
  editingCommentId: string | null;
  onCancelEdit: () => void;
  submitting: boolean;
  onSubmit: () => void;
};

export function GistCommentComposer({
  draft,
  onDraftChange,
  replyToId,
  replyToAuthorName,
  onCancelReply,
  editingCommentId,
  onCancelEdit,
  submitting,
  onSubmit,
}: Props) {
  const trimmed = draft.trim();
  const canSend = trimmed.length > 0 && !submitting;
  const isEditMode = gistCommentComposerIsEditMode(editingCommentId);
  const isReplyMode = !isEditMode && Boolean(replyToId);

  return (
    <div className="border-t border-hairline bg-canvas px-4 pb-1 pt-2 shadow-[0_-6px_20px_rgba(17,24,18,0.06)]">
      {isEditMode ? (
        <div className="mb-2 flex items-center justify-between gap-3 rounded-2xl bg-surface px-3 py-2">
          <p className="min-w-0 truncate text-xs font-medium text-muted">
            {GIST_COMMENT_EDITING_CHIP_LABEL}
          </p>
          <button
            type="button"
            className="shrink-0 text-xs font-semibold text-active active:opacity-80"
            onClick={onCancelEdit}
          >
            Cancel
          </button>
        </div>
      ) : isReplyMode ? (
        <div className="mb-2 flex items-center justify-between gap-3 rounded-2xl bg-surface px-3 py-2">
          <p className="min-w-0 truncate text-xs font-medium text-muted">
            Replying to {replyToAuthorName?.trim() || 'Someone'}
          </p>
          <button
            type="button"
            className="shrink-0 text-xs font-semibold text-active active:opacity-80"
            onClick={onCancelReply}
          >
            Cancel
          </button>
        </div>
      ) : null}

      <div
        className={cn(
          'flex w-full flex-row items-end gap-1 rounded-[1.75rem] border border-hairline bg-elevated py-1.5 pl-4 pr-1.5',
          submitting && 'opacity-70',
        )}
      >
        <textarea
          aria-label={
            isEditMode ? 'Edit comment' : isReplyMode ? 'Write a reply' : 'Add a comment'
          }
          placeholder={
            isEditMode ? 'Edit your comment…' : isReplyMode ? 'Write a reply…' : 'What do you think?'
          }
          maxLength={MAX_COMMENT_LENGTH}
          disabled={submitting}
          value={draft}
          rows={1}
          onChange={(event) => onDraftChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              if (canSend) onSubmit();
            }
          }}
          className="max-h-28 min-h-[2.25rem] min-w-0 flex-1 resize-none border-0 bg-transparent py-2 text-base leading-6 text-ink outline-none placeholder:text-subtle"
        />
        <span className={cn('shrink-0 self-end pb-0.5', canSend ? '' : 'opacity-35')}>
          <IconButton
            icon="send"
            accessibilityLabel={isEditMode ? 'Save comment edit' : 'Post comment'}
            variant="brand"
            size={36}
            disabled={!canSend}
            onClick={onSubmit}
          />
        </span>
      </div>
    </div>
  );
}