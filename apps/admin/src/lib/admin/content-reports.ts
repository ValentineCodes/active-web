import { createSupabaseServerClient } from '@/lib/supabase/server';

export const CONTENT_REPORT_REASON_LABELS: Record<string, string> = {
  spam: 'Spam or scam',
  misleading: 'Misleading listing',
  harassment: 'Harassment or hate',
  inappropriate: 'Inappropriate content',
  safety: 'Safety concern',
  other: 'Other',
};

export const REPORT_QUEUE_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'new', label: 'New' },
  { value: 'under_review', label: 'Under review' },
  { value: 'awaiting_info', label: 'Awaiting information' },
  { value: 'escalated', label: 'Escalated' },
  { value: 'assigned_to_me', label: 'Assigned to me' },
  { value: 'open', label: 'Open (all)' },
  { value: 'resolved', label: 'Resolved' },
] as const;

export type ContentReportListItem = {
  id: string;
  kind: string;
  status: string;
  resolution: string | null;
  description: string;
  created_at: string;
  resolved_at: string | null;
  reported_by: string;
  reporter_name: string | null;
  subject_type: string;
  subject_id: string;
  subject_author_id: string;
  subject_author_name: string | null;
  subject_title: string | null;
  assigned_admin_id: string | null;
  queue_status: string;
  queue_label: string;
};

export type ContentReportListResult = {
  total: number;
  limit: number;
  offset: number;
  items: ContentReportListItem[];
};

export async function fetchAdminContentReports(params: {
  query: string;
  filter: string;
  limit: number;
  offset: number;
}): Promise<ContentReportListResult> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_list_content_reports', {
    p_query: params.query,
    p_filter: params.filter,
    p_limit: params.limit,
    p_offset: params.offset,
  });

  if (error) throw new Error(error.message);
  const row = data as ContentReportListResult;
  return {
    total: row.total ?? 0,
    limit: row.limit ?? params.limit,
    offset: row.offset ?? params.offset,
    items: Array.isArray(row.items) ? row.items : [],
  };
}

export async function fetchAdminContentReport(reportId: string) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_get_content_report', {
    p_report_id: reportId,
  });
  if (error) throw new Error(error.message);
  return data as {
    report: Record<string, unknown>;
    notes: Array<Record<string, unknown>>;
  };
}