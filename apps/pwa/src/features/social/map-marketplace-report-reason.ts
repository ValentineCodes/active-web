import { SOMETHING_ELSE_ISSUE_ID } from '@/features/support/report-issue-options';
import type { Database } from '@/lib/supabase/database.types';

export type MarketplaceContentReportReason =
  Database['public']['Enums']['marketplace_content_report_reason'];

export type MarketplaceContentSubjectType =
  Database['public']['Enums']['marketplace_content_subject_type'];

const REASONS: MarketplaceContentReportReason[] = [
  'spam',
  'misleading',
  'harassment',
  'inappropriate',
  'safety',
  'other',
];

export function marketplaceReportReasonFromIssueId(issueId: string): MarketplaceContentReportReason {
  if (issueId === SOMETHING_ELSE_ISSUE_ID) return 'other';
  if ((REASONS as string[]).includes(issueId)) {
    return issueId as MarketplaceContentReportReason;
  }
  return 'other';
}