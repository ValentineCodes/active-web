'use client';

import { ReportIssueModal } from '@/components/support/ReportIssueModal';
import type { ReportIssueOption } from '@/features/support/report-issue-options';

export function PostOverflowModals({
  reportOpen,
  onReportClose,
  onReportSubmit,
  reportIssues,
}: {
  reportOpen: boolean;
  onReportClose: () => void;
  onReportSubmit: (payload: { issueId: string; comment: string }) => void;
  reportIssues: ReportIssueOption[];
}) {
  return (
    <ReportIssueModal
      open={reportOpen}
      issues={reportIssues}
      onClose={onReportClose}
      onSubmit={onReportSubmit}
    />
  );
}