'use client';

import { PostOverflowMenuButton } from '@/components/social/PostOverflowMenuButton';
import { PostOverflowModals } from '@/components/social/PostOverflowModals';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import {
  usePostOverflowActions,
  type PostOverflowInput,
} from '@/features/social/use-post-overflow-actions';
import { POST_OVERFLOW_SHARE_LABEL } from '@/features/social/post-overflow-constants';
import { MARKETPLACE_CONTENT_REPORT_ISSUES } from '@/features/support/report-issue-options';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

export type FeedPostcardRowOverflowLayout = {
  actionTop: number;
  actionRight: number;
  transitionClass: string;
};

export function FeedPostOverflowPanel(
  input: PostOverflowInput & {
    lightIcon?: boolean;
    postcardRowOverflow?: FeedPostcardRowOverflowLayout;
    includeShare?: boolean;
  },
) {
  const colors = useColors();
  const { lightIcon, postcardRowOverflow, includeShare, isOwn, ...overflowInput } = input;
  const overflow = usePostOverflowActions({ ...overflowInput, isOwn, includeShare });
  const showShareInHeader = includeShare !== false;

  const wrapperClassName = cn(
    'pointer-events-auto relative z-[4]',
    postcardRowOverflow
      ? `absolute ${postcardRowOverflow.transitionClass}`
      : 'absolute right-0 top-0 p-4',
  );
  const wrapperStyle = postcardRowOverflow
    ? { top: postcardRowOverflow.actionTop, right: postcardRowOverflow.actionRight }
    : undefined;

  if (isOwn) {
    if (!showShareInHeader) {
      return null;
    }
    return (
      <div
        className={wrapperClassName}
        style={wrapperStyle}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          aria-label={POST_OVERFLOW_SHARE_LABEL}
          onClick={() => overflow.share()}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full active:opacity-70"
        >
          <IonIcon
            icon={ionIcons['share-outline']}
            size={22}
            color={lightIcon ? '#ffffff' : colors.ink}
          />
        </button>
      </div>
    );
  }

  if (overflow.menuActions.length === 0) {
    return null;
  }

  return (
    <>
      <PostOverflowMenuButton
        menuActions={overflow.menuActions}
        lightIcon={lightIcon}
        expandedHitTarget
        className={
          postcardRowOverflow
            ? `absolute ${postcardRowOverflow.transitionClass}`
            : 'absolute right-0 top-0 p-4'
        }
        style={wrapperStyle}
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