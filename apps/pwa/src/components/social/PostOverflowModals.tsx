'use client';

import { BlockUserConfirmModal } from '@/components/social/BlockUserConfirmModal';
import { ReportIssueModal } from '@/components/support/ReportIssueModal';
import type { ReportIssueOption } from '@/features/support/report-issue-options';

export function PostOverflowModals({
  reportOpen,
  onReportClose,
  onReportSubmit,
  reportIssues,
  blockOpen,
  onBlockClose,
  onBlockConfirm,
  blockTargetLabel,
  blockPending,
}: {
  reportOpen: boolean;
  onReportClose: () => void;
  onReportSubmit: (payload: { issueId: string; comment: string }) => void;
  reportIssues: ReportIssueOption[];
  blockOpen?: boolean;
  onBlockClose?: () => void;
  onBlockConfirm?: () => void;
  blockTargetLabel?: string;
  blockPending?: boolean;
}) {
  return (
    <>
      <ReportIssueModal
        open={reportOpen}
        issues={reportIssues}
        onClose={onReportClose}
        onSubmit={onReportSubmit}
      />
      {blockOpen != null && onBlockClose && onBlockConfirm ? (
        <BlockUserConfirmModal
          open={blockOpen}
          displayName={blockTargetLabel ?? 'this user'}
          loading={blockPending}
          onClose={onBlockClose}
          onConfirm={onBlockConfirm}
        />
      ) : null}
    </>
  );
}