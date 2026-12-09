import type { Database } from '@/lib/supabase/database.types';

type ProjectStatus = Database['public']['Enums']['project_status'];
type ProjectFundingStatus = Database['public']['Enums']['project_funding_status'];

export type ProjectEditEligibilityInput = {
  status: ProjectStatus;
  funding_status: ProjectFundingStatus;
  funding_deadline_at: string | null;
  response_count?: number | null;
  contributed_total_kobo?: number | null;
  /** From `get_project.is_editable` when available. */
  is_editable?: boolean | null;
};

/** Whether the creator may edit or cancel. Prefer `is_editable` from the server. */
export function isProjectEditable(input: ProjectEditEligibilityInput): boolean {
  if (input.is_editable != null) {
    return input.is_editable;
  }

  if (input.status !== 'live') {
    return false;
  }

  if (input.funding_status !== 'open') {
    return false;
  }

  if (
    !input.funding_deadline_at ||
    new Date(input.funding_deadline_at).getTime() <= Date.now()
  ) {
    return false;
  }

  if ((input.response_count ?? 0) > 0) {
    return false;
  }

  if ((input.contributed_total_kobo ?? 0) > 0) {
    return false;
  }

  return true;
}