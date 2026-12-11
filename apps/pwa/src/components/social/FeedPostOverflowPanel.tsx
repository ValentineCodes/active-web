'use client';

import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import { PostOverflowModals } from '@/components/social/PostOverflowModals';
import {
  usePostOverflowActions,
  type PostOverflowInput,
} from '@/features/social/use-post-overflow-actions';
import { MARKETPLACE_CONTENT_REPORT_ISSUES } from '@/features/support/report-issue-options';

export type FeedPostcardRowOverflowLayout = {
  actionTop: number;
  actionRight: number;
  transitionClass: string;
};

export function FeedPostOverflowPanel(
  input: PostOverflowInput & {
    lightIcon?: boolean;
    postcardRowOverflow?: FeedPostcardRowOverflowLayout;
  },
) {
  const { lightIcon, postcardRowOverflow, ...overflowInput } = input;
  const overflow = usePostOverflowActions(overflowInput);

  return (
    <>
      <PostOverflowMenuButton
        menuActions={overflow.menuActions}
        lightIcon={lightIcon}
        className={
          postcardRowOverflow
            ? `absolute ${postcardRowOverflow.transitionClass}`
            : 'absolute right-0 top-0 p-4'
        }
        style={
          postcardRowOverflow
            ? { top: postcardRowOverflow.actionTop, right: postcardRowOverflow.actionRight }
            : undefined
        }
      />
      <PostOverflowModals
        reportOpen={overflow.reportOpen}
        onReportClose={() => overflow.setReportOpen(false)}
        onReportSubmit={({ issueId, comment }) => overflow.submitReport(issueId, comment)}
        reportIssues={MARKETPLACE_CONTENT_REPORT_ISSUES}
        blockOpen={overflow.blockOpen}
        onBlockClose={() => overflow.setBlockOpen(false)}
        onBlockConfirm={() => overflow.confirmBlock()}
        blockTargetLabel={overflow.blockTargetLabel}
        blockPending={overflow.blockPending}
      />
    </>
  );
}