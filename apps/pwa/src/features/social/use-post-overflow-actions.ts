'use client';

import { useCallback, useMemo, useState } from 'react';

import { useOptionalContextualAuth } from '@/features/auth/ContextualAuthProvider';
import { useHasSession } from '@/features/auth/use-user-id';
import {
  marketplaceReportReasonFromIssueId,
  type MarketplaceContentSubjectType,
} from '@/features/social/map-marketplace-report-reason';
import {
  POST_OVERFLOW_REPORT_LABEL,
  POST_OVERFLOW_SHARE_LABEL,
  postOverflowReportPath,
} from '@/features/social/post-overflow-constants';
import {
  overflowMenuIcons,
  type OverflowMenuAction,
} from '@/features/social/overflow-menu-actions';
import { sharePostListing, type PostShareEntity } from '@/features/social/share-post';
import { useBlockUser, useReportMarketplaceContent } from '@/features/social/social-api';
import { toUserMessage } from '@/lib/supabase/errors';
import { toast } from 'sonner';

export type PostOverflowInput = {
  entity: PostShareEntity;
  entityId: string;
  authorUserId: string;
  authorDisplayName: string | null;
  title: string;
  isOwn: boolean;
  /** When false, share is omitted from overflow UI (e.g. gist detail bottom bar owns share). */
  includeShare?: boolean;
  onBlockedAuthor?: (authorUserId: string) => void;
};

export function usePostOverflowActions(input: PostOverflowInput) {
  const hasSession = useHasSession();
  const contextualAuth = useOptionalContextualAuth();
  const reportContent = useReportMarketplaceContent();
  const blockUser = useBlockUser();
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);

  const subjectType: MarketplaceContentSubjectType =
    input.entity === 'request'
      ? 'request'
      : input.entity === 'gist'
        ? 'gist'
        : 'project';

  const authorLabel = input.authorDisplayName?.trim() || 'this user';
  const authorFirstName = input.authorDisplayName?.trim().split(/\s+/)[0] || 'this user';

  const share = useCallback(() => {
    void (async () => {
      try {
        await sharePostListing({
          entity: input.entity,
          entityId: input.entityId,
          title: input.title,
          onCopied: () => toast.success('Link copied'),
        });
      } catch {
        toast.warning('Could not share this post');
      }
    })();
  }, [input.entity, input.entityId, input.title]);

  const openReport = useCallback(() => {
    if (!hasSession) {
      contextualAuth?.requestAuth({
        type: 'navigate',
        path: postOverflowReportPath(input.entity, input.entityId),
      });
      return;
    }
    setReportOpen(true);
  }, [contextualAuth, hasSession, input.entity, input.entityId]);

  const openBlockConfirm = useCallback(() => {
    if (!hasSession) {
      contextualAuth?.requestAuth({
        type: 'navigate',
        path: postOverflowReportPath(input.entity, input.entityId),
      });
      return;
    }
    setBlockOpen(true);
  }, [contextualAuth, hasSession, input.entity, input.entityId]);

  const confirmBlock = useCallback(() => {
    blockUser.mutate(input.authorUserId, {
      onSuccess: () => {
        setBlockOpen(false);
        input.onBlockedAuthor?.(input.authorUserId);
        toast.success(`Blocked ${authorLabel}`);
      },
      onError: (error) => toast.error(toUserMessage(error)),
    });
  }, [authorLabel, blockUser, input]);

  const submitReport = useCallback(
    (issueId: string, comment: string) => {
      reportContent.mutate(
        {
          subjectType,
          subjectId: input.entityId,
          reason: marketplaceReportReasonFromIssueId(issueId),
          description: comment,
        },
        {
          onSuccess: () => toast.success('Thanks — we received your report'),
          onError: (error) => toast.error(toUserMessage(error)),
        },
      );
    },
    [input.entityId, reportContent, subjectType],
  );

  const includeShare = input.includeShare !== false;

  const menuActions = useMemo((): OverflowMenuAction[] => {
    const actions: OverflowMenuAction[] = [];
    if (includeShare) {
      actions.push({
        label: POST_OVERFLOW_SHARE_LABEL,
        icon: overflowMenuIcons.share,
        onPress: share,
      });
    }
    if (!input.isOwn && hasSession) {
      actions.push({
        label: POST_OVERFLOW_REPORT_LABEL,
        icon: overflowMenuIcons.reportPost,
        onPress: openReport,
      });
      actions.push({
        label: `Block ${authorFirstName}`,
        icon: overflowMenuIcons.block,
        onPress: openBlockConfirm,
        destructive: true,
      });
    } else if (!input.isOwn && !hasSession) {
      actions.push({
        label: POST_OVERFLOW_REPORT_LABEL,
        icon: overflowMenuIcons.reportPost,
        onPress: openReport,
      });
      actions.push({
        label: `Block ${authorFirstName}`,
        icon: overflowMenuIcons.block,
        onPress: openBlockConfirm,
        destructive: true,
      });
    }
    return actions;
  }, [authorFirstName, hasSession, includeShare, input.isOwn, openBlockConfirm, openReport, share]);

  return {
    share,
    menuActions,
    reportOpen,
    setReportOpen,
    submitReport,
    reportPending: reportContent.isPending,
    blockOpen,
    setBlockOpen,
    confirmBlock,
    blockPending: blockUser.isPending,
    blockTargetLabel: authorLabel,
  };
}