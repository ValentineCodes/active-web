'use client';

import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import { PostOverflowModals } from '@/components/social/PostOverflowModals';
import { useOptionalContextualAuth } from '@/features/auth/ContextualAuthProvider';
import { useHasSession } from '@/features/auth/use-user-id';
import {
  marketplaceReportReasonFromIssueId,
} from '@/features/social/map-marketplace-report-reason';
import { postOverflowReportPath } from '@/features/social/post-overflow-constants';
import { buildGistCommentOverflowMenuActions } from '@/features/gist/gist-comment-overflow-menu-actions';
import { useReportMarketplaceContent } from '@/features/social/social-api';
import { shareGistComment } from '@/features/social/share-post';
import { MARKETPLACE_CONTENT_REPORT_ISSUES } from '@/features/support/report-issue-options';
import { GIST_COMMENT_OVERFLOW_MENU_ANCHOR_CLASS } from '@/features/gist/gist-comment-row-layout';
import { cn } from '@/lib/cn';
import { toUserMessage } from '@/lib/supabase/errors';

type Props = {
  gistId: string;
  gistTitle: string;
  commentId: string;
  authorUserId: string;
  authorDisplayName: string | null;
  isOwn: boolean;
  isTopLevel: boolean;
  isGistAuthor: boolean;
  isPinned: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onTogglePin?: () => void;
  className?: string;
};

export function GistCommentOverflowMenu({
  gistId,
  gistTitle,
  commentId,
  authorUserId,
  authorDisplayName,
  isOwn,
  isTopLevel,
  isGistAuthor,
  isPinned,
  onEdit,
  onDelete,
  onTogglePin,
  className,
}: Props) {
  const hasSession = useHasSession();
  const contextualAuth = useOptionalContextualAuth();
  const reportContent = useReportMarketplaceContent();
  const [reportOpen, setReportOpen] = useState(false);

  const share = useCallback(() => {
    void shareGistComment({
      gistId,
      commentId,
      gistTitle,
      onCopied: () => toast.success('Link copied'),
    }).catch(() => toast.warning('Could not share this comment'));
  }, [commentId, gistId, gistTitle]);

  const openReport = useCallback(() => {
    if (!hasSession) {
      contextualAuth?.requestAuth({
        type: 'navigate',
        path: postOverflowReportPath('gist', gistId),
      });
      return;
    }
    setReportOpen(true);
  }, [contextualAuth, gistId, hasSession]);

  const submitReport = useCallback(
    (issueId: string, comment: string) => {
      const body = comment.trim();
      const description = body
        ? `Comment ${commentId} by ${authorUserId}: ${body}`
        : `Comment ${commentId} by ${authorUserId}`;
      reportContent.mutate(
        {
          subjectType: 'gist',
          subjectId: gistId,
          reason: marketplaceReportReasonFromIssueId(issueId),
          description,
        },
        {
          onSuccess: () => toast.success('Thanks — we received your report'),
          onError: (error) => toast.error(toUserMessage(error)),
        },
      );
    },
    [authorUserId, commentId, gistId, reportContent],
  );

  const menuActions = useMemo(
    () =>
      buildGistCommentOverflowMenuActions({
        isOwn,
        isTopLevel,
        isGistAuthor,
        isPinned,
        onShare: share,
        onReport: openReport,
        onEdit,
        onDelete,
        onTogglePin,
      }),
    [isGistAuthor, isOwn, isPinned, isTopLevel, onDelete, onEdit, onTogglePin, openReport, share],
  );

  return (
    <div className={cn(GIST_COMMENT_OVERFLOW_MENU_ANCHOR_CLASS, className)}>
      <PostOverflowMenuButton
        menuActions={menuActions}
        accessibilityLabel="Comment options"
      />
      {!isOwn ? (
        <PostOverflowModals
          reportOpen={reportOpen}
          onReportClose={() => setReportOpen(false)}
          onReportSubmit={({ issueId, comment }) => submitReport(issueId, comment)}
          reportIssues={MARKETPLACE_CONTENT_REPORT_ISSUES}
        />
      ) : null}
    </div>
  );
}