import { useCallback, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';

import { useSession } from '@/features/auth/session';
import {
  marketplaceReportReasonFromIssueId,
  type MarketplaceContentSubjectType,
} from '@/features/social/map-marketplace-report-reason';
import { POST_OVERFLOW_REPORT_LABEL } from '@/features/social/post-overflow-constants';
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
  const { session } = useSession();
  const router = useRouter();
  const reportContent = useReportMarketplaceContent();
  const blockUser = useBlockUser();
  const [reportOpen, setReportOpen] = useState(false);

  const subjectType: MarketplaceContentSubjectType =
    input.entity === 'request' ? 'request' : 'project';

  const authorLabel = input.authorDisplayName?.trim() || 'this user';
  const authorFirstName = input.authorDisplayName?.trim().split(/\s+/)[0] || 'this user';

  const requireAuth = useCallback(() => {
    router.push('/(auth)/phone');
  }, [router]);

  const share = useCallback(async () => {
    try {
      await sharePostListing({
        entity: input.entity,
        entityId: input.entityId,
        title: input.title,
      });
    } catch {
      showAppToast('Could not share this post');
    }
  }, [input.entity, input.entityId, input.title]);

  const openReport = useCallback(() => {
    if (!session) {
      requireAuth();
      return;
    }
    setReportOpen(true);
  }, [requireAuth, session]);

  const confirmBlock = useCallback(() => {
    if (!session) {
      requireAuth();
      return;
    }
    Alert.alert(
      `Block ${authorLabel}?`,
      "You won't see their posts in your feed.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: () => {
            blockUser.mutate(input.authorUserId, {
              onSuccess: () => {
                input.onBlockedAuthor?.(input.authorUserId);
                showAppToast(`Blocked ${authorLabel}`);
              },
              onError: (error) => showAppToast(toUserMessage(error)),
            });
          },
        },
      ],
      { cancelable: true },
    );
  }, [authorLabel, blockUser, input, requireAuth, session]);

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
          onError: (error) => showAppToast(toUserMessage(error)),
        },
      );
    },
    [input.entityId, reportContent, subjectType],
  );

  const menuActions = useMemo(() => {
    const actions: { label: string; onPress: () => void; destructive?: boolean }[] = [
      { label: 'Share post', onPress: () => void share() },
    ];
    if (!input.isOwn) {
      actions.push({ label: POST_OVERFLOW_REPORT_LABEL, onPress: openReport });
      actions.push({
        label: `Block ${authorFirstName}`,
        onPress: confirmBlock,
        destructive: true,
      });
    }
    return actions;
  }, [authorFirstName, confirmBlock, input.isOwn, openReport, share]);

  return {
    menuActions,
    reportOpen,
    setReportOpen,
    submitReport,
    reportPending: reportContent.isPending,
  };
}