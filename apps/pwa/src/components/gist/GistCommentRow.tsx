'use client';

import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { GistCommentDeleteConfirmModal } from '@/components/gist/GistCommentDeleteConfirmModal';
import { GistCommentOverflowMenu } from '@/components/gist/GistCommentOverflowMenu';
import { GistCommentReplyConnector } from '@/components/gist/GistCommentReplyConnector';
import { Avatar } from '@/components/ui/Avatar';
import { IonIcon } from '@/components/ui/IonIcon';
import { OcticonIcon, OcticonIconButton } from '@/components/ui/OcticonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { deleteGistComment, setGistCommentPinned } from '@/features/gist/gist-comment-api';
import {
  GIST_COMMENT_PINNED_BADGE_OCTICON,
  gistCommentRowBadge,
  type GistCommentRowBadge,
} from '@/features/gist/gist-comment-badge';
import type { GistComment } from '@/features/gist/gist-comment';
import { GIST_COMMENT_REPLY_THREAD_TOGGLE_TEXT_CLASS } from '@/features/gist/gist-comment-row-layout';
import { useGistCommentReaction } from '@/features/gist/use-gist-comment-reaction';
import type { GistViewerReaction } from '@/features/gist/gist-viewer-reaction';
import { useOptionalUserId } from '@/features/auth/use-user-id';
import { formatAgo, formatSocialReactionCount } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

function GistCommentAuthorBadge({ badge }: { badge: GistCommentRowBadge }) {
  const colors = useColors();
  if (!badge) return null;

  return (
    <p className="mb-0.5 flex min-w-0 items-center gap-1 text-xs font-medium text-muted">
      {badge.kind === 'pinned' ? (
        <OcticonIcon name={GIST_COMMENT_PINNED_BADGE_OCTICON} size={14} color={colors.muted} />
      ) : (
        <IonIcon icon={ionIcons['heart-outline']} size={14} color={colors.muted} />
      )}
      <span className="truncate">{badge.label}</span>
    </p>
  );
}

function ReactionCount({ value, color }: { value: number; color: string }) {
  if (value <= 0) return null;
  return (
    <span
      className="min-w-[1ch] text-xs font-medium tabular-nums"
      style={{ color }}
      aria-hidden
    >
      {formatSocialReactionCount(value)}
    </span>
  );
}

type Props = {
  gistId: string;
  gistTitle: string;
  comment: GistComment;
  isReply?: boolean;
  onReplyPress?: (reply: {
    parentCommentId: string;
    authorDisplayName: string | null;
  }) => void;
  onEditPress?: (edit: { commentId: string; body: string }) => void;
  measureArticleRef?: (node: HTMLElement | null) => void;
  gistAuthorId: string;
  onCommentMutated?: (meta?: { deletedCount?: number }) => void;
};

export function GistCommentRow({
  gistId,
  gistTitle,
  comment,
  isReply = false,
  onReplyPress,
  onEditPress,
  measureArticleRef,
  gistAuthorId,
  onCommentMutated,
}: Props) {
  const colors = useColors();
  const viewerUserId = useOptionalUserId();
  const isOwn = viewerUserId != null && comment.user_id === viewerUserId;
  const isGistAuthor = viewerUserId != null && gistAuthorId === viewerUserId;
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pinning, setPinning] = useState(false);
  const rowBadge = useMemo(
    () =>
      gistCommentRowBadge({
        pinned_at: comment.pinned_at,
        gist_owner_display_name: comment.gist_owner_display_name,
        gist_owner_liked: comment.gist_owner_liked,
        viewerIsGistOwner: isGistAuthor,
      }),
    [comment.gist_owner_display_name, comment.gist_owner_liked, comment.pinned_at, isGistAuthor],
  );
  const { reaction, counts, toggleReaction } = useGistCommentReaction(
    gistId,
    comment.comment_id,
    {
      counts: { like_count: comment.like_count, dislike_count: comment.dislike_count },
      viewerReaction: comment.viewer_reaction,
    },
    { persistToServer: Boolean(viewerUserId) },
  );

  const onReaction = useCallback(
    (pressed: GistViewerReaction) => {
      if (!viewerUserId) {
        toast.message('Sign in to react to comments.');
        return;
      }
      toggleReaction(pressed);
    },
    [toggleReaction, viewerUserId],
  );

  const likeColor = reaction === 'like' ? colors.active : colors.muted;
  const dislikeColor = reaction === 'dislike' ? colors.danger : colors.muted;
  const postedLabel = comment.created_at ? formatAgo(comment.created_at) : null;
  const replyTargetId =
    isReply && comment.parent_comment_id ? comment.parent_comment_id : comment.comment_id;

  const confirmDelete = useCallback(async () => {
    setDeleting(true);
    try {
      const removed = await deleteGistComment(comment.comment_id);
      setDeleteOpen(false);
      await onCommentMutated?.({ deletedCount: removed });
      toast.success(removed > 1 ? 'Comment and replies deleted' : 'Comment deleted');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete comment');
    } finally {
      setDeleting(false);
    }
  }, [comment.comment_id, onCommentMutated]);

  const togglePin = useCallback(async () => {
    if (pinning) return;
    const nextPinned = !comment.pinned_at;
    setPinning(true);
    try {
      await setGistCommentPinned(gistId, comment.comment_id, nextPinned);
      await onCommentMutated?.();
      toast.success(nextPinned ? 'Comment pinned' : 'Comment unpinned');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update pin');
    } finally {
      setPinning(false);
    }
  }, [comment.comment_id, comment.pinned_at, gistId, onCommentMutated, pinning]);

  return (
    <article
      ref={measureArticleRef}
      className={cn('relative flex min-w-0 w-full gap-3 py-3', !isReply && 'px-5')}
      data-comment-id={comment.comment_id}
    >
      {isReply ? <GistCommentReplyConnector /> : null}
      <Avatar size="xs" path={comment.author_avatar_path} name={comment.author_display_name} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-nowrap items-start gap-2 overflow-visible">
          <div className="min-w-0 flex-1">
            <GistCommentAuthorBadge badge={rowBadge} />
            <p className="truncate text-sm font-semibold text-ink">
              {comment.author_display_name ?? 'Someone'}
            </p>
            {postedLabel ? <p className="text-xs text-subtle">{postedLabel}</p> : null}
          </div>
          <GistCommentOverflowMenu
            gistId={gistId}
            gistTitle={gistTitle}
            commentId={comment.comment_id}
            authorUserId={comment.user_id}
            authorDisplayName={comment.author_display_name}
            isOwn={isOwn}
            isTopLevel={!isReply}
            isGistAuthor={isGistAuthor}
            isPinned={Boolean(comment.pinned_at)}
            onEdit={
              isOwn && onEditPress
                ? () =>
                    onEditPress({
                      commentId: comment.comment_id,
                      body: comment.body,
                    })
                : undefined
            }
            onDelete={isOwn ? () => setDeleteOpen(true) : undefined}
            onTogglePin={isGistAuthor && !isReply ? () => void togglePin() : undefined}
            className="relative -mr-2 -mt-1 shrink-0"
          />
        </div>
        <p className="mt-1 break-words whitespace-pre-wrap text-sm leading-relaxed text-ink">
          {comment.body}
        </p>
        <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5">
            <OcticonIconButton
              name="thumbsup"
              size={32}
              iconSize={18}
              iconColor={reaction === 'like' ? colors.active : colors.muted}
              accessibilityLabel={reaction === 'like' ? 'Remove like' : 'Like comment'}
              onClick={() => onReaction('like')}
            />
            <ReactionCount value={counts.like_count} color={likeColor} />
          </div>
          <div className="flex items-center gap-0.5">
            <OcticonIconButton
              name="thumbsdown"
              size={32}
              iconSize={18}
              iconColor={reaction === 'dislike' ? colors.danger : colors.muted}
              accessibilityLabel={reaction === 'dislike' ? 'Remove dislike' : 'Dislike comment'}
              onClick={() => onReaction('dislike')}
            />
            <ReactionCount value={counts.dislike_count} color={dislikeColor} />
          </div>
          {onReplyPress ? (
            <button
              type="button"
              aria-label="Reply to comment"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full active:opacity-70"
              onClick={() =>
                onReplyPress({
                  parentCommentId: replyTargetId,
                  authorDisplayName: comment.author_display_name,
                })
              }
            >
              <IonIcon icon={ionIcons['chatbubbles-outline']} size={18} color={colors.muted} />
            </button>
          ) : null}
        </div>
      </div>
      <GistCommentDeleteConfirmModal
        open={deleteOpen}
        loading={deleting}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => void confirmDelete()}
      />
    </article>
  );
}

/** Expand / hide control aligned with reply rows (64px) and L-connector on the thread. */
export function GistCommentReplyThreadAction({
  label,
  variant,
  onPress,
  measureArticleRef,
}: {
  label: string;
  variant: 'expand' | 'hide';
  onPress: () => void;
  measureArticleRef?: (node: HTMLElement | null) => void;
}) {
  const colors = useColors();
  const chevron =
    variant === 'expand' ? ionIcons['chevron-down'] : ionIcons['chevron-up'];

  return (
    <article
      ref={measureArticleRef}
      className="relative flex min-w-0 w-full gap-3 py-3"
    >
      <GistCommentReplyConnector />
      <button
        type="button"
        className={cn(
          'inline-flex min-w-0 items-center gap-1 text-left active:opacity-80',
          GIST_COMMENT_REPLY_THREAD_TOGGLE_TEXT_CLASS,
        )}
        onClick={onPress}
      >
        <span>{label}</span>
        <IonIcon icon={chevron} size={16} color={colors.ink} />
      </button>
    </article>
  );
}