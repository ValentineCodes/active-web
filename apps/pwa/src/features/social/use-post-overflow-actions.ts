'use client';

import { useCallback, useMemo, useState } from 'react';

import { useOptionalContextualAuth } from '@/features/auth/ContextualAuthProvider';
import { useHasSession } from '@/features/auth/use-user-id';
import {
  marketplaceReportReasonFromIssueId,
  type MarketplaceContentSubjectType,
} from '@/features/social/map-marketplace-report-reason';
import {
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
import { showAppToast } from '@/lib/toast';

export type PostOverflowInput = {
  entity: PostShareEntity;
  entityId: string;
  authorUserId: string;
  authorDisplayName: string | null;
  title: string;
  isOwn: boolean;
  onBlockedAuthor?: (authorUserId: string) => void;
};

export function usePostOverflowActions(input: PostOverflowInput) {
  const hasSession = useHasSession();
  const contextualAuth = useOptionalContextualAuth();
  const reportContent = useReportMarketplaceContent();
  const blockUser = useBlockUser();
  const [reportOpen, setReportOpen] = useState(false);

  const subjectType: MarketplaceContentSubjectType =
    input.entity === 'request' ? 'request' : 'project';

  const authorLabel = input.authorDisplayName?.trim() || 'this user';

  const share = useCallback(() => {
    void (async () => {
      try {
        await sharePostListing({
          entity: input.entity,
          entityId: input.entityId,
          title: input.title,
          onCopied: () => showAppToast('Link copied'),
        });
      } catch {
        showAppToast('Could not share this post', 'warning');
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

  const confirmBlock = useCallback(() => {
    if (!hasSession) {
      contextualAuth?.requestAuth({
        type: 'navigate',
        path: postOverflowReportPath(input.entity, input.entityId),
      });
      return;
    }
    const confirmed = window.confirm(
      `Block ${authorLabel}?\n\nYou won't see their posts in your feed.`,
    );
    if (!confirmed) return;
    blockUser.mutate(input.authorUserId, {
      onSuccess: () => {
        input.onBlockedAuthor?.(input.authorUserId);
        showAppToast(`Blocked ${authorLabel}`);
      },
      onError: (error) => showAppToast(toUserMessage(error), 'danger'),
    });
  }, [
    authorLabel,
    blockUser,
    contextualAuth,
    hasSession,
    input,
  ]);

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
          onSuccess: () => showAppToast('Thanks — we received your report'),
          onError: (error) => showAppToast(toUserMessage(error), 'danger'),
        },
      );
    },
    [input.entityId, reportContent, subjectType],
  );

  const menuActions = useMemo((): OverflowMenuAction[] => {
    const actions: OverflowMenuAction[] = [
      {
        label: POST_OVERFLOW_SHARE_LABEL,
        icon: overflowMenuIcons.share,
        onPress: share,
      },
    ];
    if (!input.isOwn && hasSession) {
      actions.push({
        label: 'Report post',
        icon: overflowMenuIcons.reportPost,
        onPress: openReport,
      });
      actions.push({
        label: `Block ${authorLabel}`,
        icon: overflowMenuIcons.block,
        onPress: confirmBlock,
        destructive: true,
      });
    } else if (!input.isOwn && !hasSession) {
      actions.push({
        label: 'Report post',
        icon: overflowMenuIcons.reportPost,
        onPress: openReport,
      });
      actions.push({
        label: `Block ${authorLabel}`,
        icon: overflowMenuIcons.block,
        onPress: confirmBlock,
        destructive: true,
      });
    }
    return actions;
  }, [authorLabel, confirmBlock, hasSession, input.isOwn, openReport, share]);

  return {
    menuActions,
    reportOpen,
    setReportOpen,
    submitReport,
    reportPending: reportContent.isPending,
  };
}