'use client';

import { useCallback, useMemo, useRef, useState, type ComponentProps } from 'react';
import { toast } from 'sonner';

import { GistCommentComposer } from '@/components/gist/GistCommentComposer';
import { GistCommentReplyThreadAction, GistCommentRow } from '@/components/gist/GistCommentRow';
import { KeyboardStickyFooter } from '@/components/layout/KeyboardStickyFooter';
import { RequestFlowHeader } from '@/components/request-flow/RequestFlowHeader';
import { Screen } from '@/components/ui/Screen';
import { InlineError } from '@/components/ui/StateView';
import { PostOverflowModals } from '@/components/social/PostOverflowModals';
import { useOptionalUserId } from '@/features/auth/use-user-id';
import { useBrowseGistAtReference } from '@/features/gist/gist-browse-api';
import {
  bumpBrowseGistCommentCount,
  createGistComment,
  updateGistComment,
} from '@/features/gist/gist-comment-api';
import { gistCommentComposerModesConflict } from '@/features/gist/gist-comment-composer-mode';
import { useGistCommentsInfiniteSentinel } from '@/features/gist/use-gist-comments-infinite-sentinel';
import type { GistCommentThread } from '@/features/gist/gist-comment';
import {
  GIST_COMMENT_REPLY_CONTENT_PADDING_LEFT_PX,
  gistCommentExpandHiddenRepliesLabel,
  gistCommentHiddenReplyCount,
  gistCommentShouldCollapseReplies,
  gistCommentThreadLineEndsAtExpandRow,
  gistCommentThreadLineEndsAtHideRow,
  gistCommentThreadLineIsVisible,
  gistCommentVisibleReplies,
} from '@/features/gist/gist-comment-row-layout';
import { GistCommentThreadLine } from '@/components/gist/GistCommentThreadLine';
import { useGistCommentThreadLineHeight } from '@/components/gist/use-gist-comment-thread-line-height';
import {
  flattenGistCommentThreads,
  useGistComments,
} from '@/features/gist/use-gist-comments';
import {
  usePostOverflowActions,
  type PostOverflowInput,
} from '@/features/social/use-post-overflow-actions';
import { MARKETPLACE_CONTENT_REPORT_ISSUES } from '@/features/support/report-issue-options';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';
import { useRouter } from '@/lib/navigation';
import { useRouteParam } from '@/lib/route-param';
import { useQueryClient } from '@tanstack/react-query';

export function gistCommentsHref(gistId: string): string {
  return `/gist/${gistId}/comments`;
}

export function GistCommentsPage() {
  const router = useRouter();
  const gistId = useRouteParam('id');
  const queryClient = useQueryClient();
  const viewerUserId = useOptionalUserId() ?? null;
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<{
    commentId: string;
    authorDisplayName: string | null;
  } | null>(null);
  const [editingComment, setEditingComment] = useState<{
    commentId: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const gistQuery = useBrowseGistAtReference(gistId);
  const gist = gistQuery.data;
  const gistTitle = gist?.title ?? 'Gist';

  const commentsQuery = useGistComments(gistId, { enabled: Boolean(gist) });
  const threads = useMemo(
    () => flattenGistCommentThreads(commentsQuery.data?.pages),
    [commentsQuery.data?.pages],
  );

  const isOwnGist = viewerUserId != null && gist?.author_id === viewerUserId;
  const overflowInput: PostOverflowInput | null = gist
    ? {
        entity: 'gist',
        entityId: gist.gist_id,
        authorUserId: gist.author_id,
        authorDisplayName: gist.author_display_name,
        title: gist.title,
        isOwn: isOwnGist,
        includeShare: true,
        includeBlock: false,
      }
    : null;
  const postOverflow = usePostOverflowActions(
    overflowInput ?? {
      entity: 'gist',
      entityId: gistId,
      authorUserId: '',
      authorDisplayName: null,
      title: '',
      isOwn: false,
      includeShare: true,
      includeBlock: false,
    },
  );
  const headerMenuActions =
    overflowInput && postOverflow.menuActions.length > 0 ? postOverflow.menuActions : undefined;

  const onCommentMutated = useCallback(
    async (meta?: { deletedCount?: number }) => {
      if (meta?.deletedCount) {
        bumpBrowseGistCommentCount(queryClient, gistId, viewerUserId, -meta.deletedCount);
      }
      await commentsQuery.refetch();
    },
    [commentsQuery, gistId, queryClient, viewerUserId],
  );

  const commentsSentinelRef = useGistCommentsInfiniteSentinel(scrollRef, {
    enabled: Boolean(gist) && !commentsQuery.isError,
    hasNextPage: Boolean(commentsQuery.hasNextPage),
    isFetchingNextPage: commentsQuery.isFetchingNextPage,
    fetchNextPage: () => commentsQuery.fetchNextPage(),
  });

  const beginReply = useCallback(
    (reply: { parentCommentId: string; authorDisplayName: string | null }) => {
      setEditingComment(null);
      setDraft('');
      setReplyTo({
        commentId: reply.parentCommentId,
        authorDisplayName: reply.authorDisplayName,
      });
    },
    [],
  );

  const beginEdit = useCallback((edit: { commentId: string; body: string }) => {
    setReplyTo(null);
    setEditingComment({ commentId: edit.commentId });
    setDraft(edit.body);
  }, []);

  const cancelComposerModes = useCallback(() => {
    setReplyTo(null);
    setEditingComment(null);
    setDraft('');
  }, []);

  const submitComment = useCallback(async () => {
    const body = draft.trim();
    if (!body) return;
    if (!viewerUserId) {
      toast.message('Sign in to comment.');
      return;
    }
    if (gistCommentComposerModesConflict(replyTo?.commentId ?? null, editingComment?.commentId ?? null)) {
      return;
    }
    setSubmitting(true);
    try {
      if (editingComment) {
        await updateGistComment(editingComment.commentId, body);
        setDraft('');
        setEditingComment(null);
        await commentsQuery.refetch();
        toast.success('Comment updated');
      } else {
        await createGistComment(gistId, body, replyTo?.commentId ?? null);
        setDraft('');
        setReplyTo(null);
        bumpBrowseGistCommentCount(queryClient, gistId, viewerUserId, 1);
        await commentsQuery.refetch();
        toast.success(replyTo ? 'Reply posted' : 'Comment posted');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save comment');
    } finally {
      setSubmitting(false);
    }
  }, [commentsQuery, draft, editingComment, gistId, queryClient, replyTo, viewerUserId]);

  const showSkeleton = showQuerySkeleton(gistQuery) || showQuerySkeleton(commentsQuery);

  const composer = (
    <GistCommentComposer
      draft={draft}
      onDraftChange={setDraft}
      replyToId={replyTo?.commentId ?? null}
      replyToAuthorName={replyTo?.authorDisplayName ?? null}
      onCancelReply={() => {
        setReplyTo(null);
        if (!editingComment) setDraft('');
      }}
      editingCommentId={editingComment?.commentId ?? null}
      onCancelEdit={cancelComposerModes}
      submitting={submitting}
      onSubmit={() => void submitComment()}
    />
  );

  return (
    <Screen className="flex h-full min-h-[100dvh] flex-col overflow-hidden bg-canvas">
      <RequestFlowHeader
        title="Comments"
        onBack={() => router.back()}
        menuActions={headerMenuActions}
      />
      {overflowInput ? (
        <PostOverflowModals
          reportOpen={postOverflow.reportOpen}
          onReportClose={() => postOverflow.setReportOpen(false)}
          onReportSubmit={({ issueId, comment }) => postOverflow.submitReport(issueId, comment)}
          reportIssues={MARKETPLACE_CONTENT_REPORT_ISSUES}
        />
      ) : null}
      {showSkeleton ? (
        <div className="min-h-0 flex-1 px-5 py-8 text-sm text-muted">Loading comments…</div>
      ) : gistQuery.isError || !gist ? (
        <div className="min-h-0 flex-1">
          <InlineError
            message={
              gistQuery.error instanceof Error ? gistQuery.error.message : 'Could not load this gist.'
            }
            onRetry={() => void gistQuery.refetch()}
          />
        </div>
      ) : commentsQuery.isError ? (
        <div className="min-h-0 flex-1">
          <InlineError
            message={
              commentsQuery.error instanceof Error
                ? commentsQuery.error.message
                : 'Could not load comments.'
            }
            onRetry={() => void commentsQuery.refetch()}
          />
        </div>
      ) : (
        <KeyboardStickyFooter className="min-h-0 flex-1" scrollRef={scrollRef} footer={composer}>
          <div className="min-w-0 overflow-x-hidden pb-4">
            {threads.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-muted">
                No comments yet. Be the first to share your thoughts.
              </p>
            ) : (
              threads.map((thread) => (
                <CommentThread
                  key={thread.comment_id}
                  gistId={gist.gist_id}
                  gistTitle={gist.title}
                  gistAuthorId={gist.author_id}
                  thread={thread}
                  onReplyPress={beginReply}
                  onEditPress={beginEdit}
                  onCommentMutated={onCommentMutated}
                />
              ))
            )}
            <div ref={commentsSentinelRef} className="h-px w-full" aria-hidden />
            {commentsQuery.isFetchingNextPage ? (
              <p className="py-3 text-center text-xs text-muted">Loading more comments…</p>
            ) : null}
          </div>
        </KeyboardStickyFooter>
      )}
    </Screen>
  );
}

type BeginReplyHandler = NonNullable<ComponentProps<typeof GistCommentRow>['onReplyPress']>;
type BeginEditHandler = NonNullable<ComponentProps<typeof GistCommentRow>['onEditPress']>;

function CommentThread({
  gistId,
  gistTitle,
  gistAuthorId,
  thread,
  onReplyPress,
  onEditPress,
  onCommentMutated,
}: {
  gistId: string;
  gistTitle: string;
  gistAuthorId: string;
  thread: GistCommentThread;
  onReplyPress: BeginReplyHandler;
  onEditPress: BeginEditHandler;
  onCommentMutated: (meta?: { deletedCount?: number }) => Promise<void>;
}) {
  const [repliesExpanded, setRepliesExpanded] = useState(false);
  const hasReplies = thread.replies.length > 0;
  const collapsible = gistCommentShouldCollapseReplies(thread.replies.length);
  const visibleReplies = gistCommentVisibleReplies(thread.replies, repliesExpanded);
  const hiddenReplyCount = gistCommentHiddenReplyCount(thread.replies.length, repliesExpanded);
  const lineEndAtExpandRow = gistCommentThreadLineEndsAtExpandRow(collapsible, repliesExpanded);
  const lineEndAtHideRow = gistCommentThreadLineEndsAtHideRow(collapsible, repliesExpanded);
  const lineEndReplyIndex = visibleReplies.length - 1;
  const measureKey = `${thread.comment_id}:${thread.replies.map((reply) => reply.comment_id).join(',')}:${repliesExpanded ? 'expanded' : 'collapsed'}`;
  const { threadRef, setThreadLineEndNode, cappedHeightPx } = useGistCommentThreadLineHeight(
    hasReplies,
    measureKey,
  );

  return (
    <div ref={threadRef} className="relative min-w-0">
      {gistCommentThreadLineIsVisible(hasReplies, cappedHeightPx) ? (
        <GistCommentThreadLine cappedHeightPx={cappedHeightPx} />
      ) : null}
      <GistCommentRow
        gistId={gistId}
        gistTitle={gistTitle}
        gistAuthorId={gistAuthorId}
        comment={thread}
        onReplyPress={onReplyPress}
        onEditPress={onEditPress}
        onCommentMutated={(meta) => void onCommentMutated(meta)}
      />
      {hasReplies ? (
        <div className="min-w-0 px-5 pb-1">
          <div
            className="min-w-0"
            style={{ paddingLeft: GIST_COMMENT_REPLY_CONTENT_PADDING_LEFT_PX }}
          >
            {visibleReplies.map((reply, index) => (
              <GistCommentRow
                key={reply.comment_id}
                measureArticleRef={
                  lineEndAtHideRow
                    ? undefined
                    : lineEndAtExpandRow
                      ? undefined
                      : index === lineEndReplyIndex
                        ? setThreadLineEndNode
                        : undefined
                }
                gistId={gistId}
                gistTitle={gistTitle}
                gistAuthorId={gistAuthorId}
                comment={reply}
                isReply
                onReplyPress={onReplyPress}
                onEditPress={onEditPress}
                onCommentMutated={(meta) => void onCommentMutated(meta)}
              />
            ))}
            {collapsible && !repliesExpanded ? (
              <GistCommentReplyThreadAction
                variant="expand"
                label={gistCommentExpandHiddenRepliesLabel(hiddenReplyCount)}
                onPress={() => setRepliesExpanded(true)}
                measureArticleRef={setThreadLineEndNode}
              />
            ) : null}
            {collapsible && repliesExpanded ? (
              <GistCommentReplyThreadAction
                variant="hide"
                label="Hide replies"
                onPress={() => setRepliesExpanded(false)}
                measureArticleRef={setThreadLineEndNode}
              />
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
