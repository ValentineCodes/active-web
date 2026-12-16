export type ReportIssueOption = {
  id: string;
  label: string;
};

export const SOMETHING_ELSE_ISSUE_ID = 'something_else';

export const REQUEST_REPORT_ISSUES: ReportIssueOption[] = [
  { id: 'no_show', label: "They didn't show up" },
  { id: 'unreachable', label: "Can't reach them" },
  { id: 'work_not_agreed', label: 'Work not done as agreed' },
  { id: 'payment', label: 'Payment or pricing concern' },
  { id: 'safety', label: 'Safety concern' },
  { id: SOMETHING_ELSE_ISSUE_ID, label: 'Something else' },
];

export const APP_REPORT_ISSUES: ReportIssueOption[] = [
  { id: 'bug', label: "Something isn't working" },
  { id: 'account', label: 'Account or profile issue' },
  { id: 'payments', label: 'Payments or wallet issue' },
  { id: SOMETHING_ELSE_ISSUE_ID, label: 'Something else' },
];

/** Browse / feed listing reports — ids match `marketplace_content_report_reason`. */
export const MARKETPLACE_CONTENT_REPORT_ISSUES: ReportIssueOption[] = [
  { id: 'spam', label: 'Spam or scam' },
  { id: 'misleading', label: 'Misleading listing' },
  { id: 'harassment', label: 'Harassment or hate' },
  { id: 'inappropriate', label: 'Inappropriate content' },
  { id: 'safety', label: 'Safety concern' },
  { id: SOMETHING_ELSE_ISSUE_ID, label: 'Something else' },
];

/** Gist group chat message — ids map to `marketplace_content_report_reason`. */
export const GROUP_CHAT_MESSAGE_REPORT_ISSUES: ReportIssueOption[] = [
  { id: 'spam', label: 'Spam' },
  { id: 'harassment', label: 'Harassment' },
  { id: 'inappropriate', label: 'Inappropriate content' },
  { id: SOMETHING_ELSE_ISSUE_ID, label: 'Other' },
];
