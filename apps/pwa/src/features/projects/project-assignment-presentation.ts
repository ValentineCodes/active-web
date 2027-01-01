import type { PersonProfilePreview } from '@/components/profile/PersonProfileSheet';
import type { ProjectAssignmentDetail } from '@/features/projects/project-api';

type AssignmentStatus = ProjectAssignmentDetail['status'];

export const PROJECT_RESPONSE_PLACEHOLDER_TITLE = 'Your project response';

export function projectAssignmentDisplayTitle(
  termsTitle: string | null | undefined,
  projectTitle?: string | null,
): string {
  const trimmed = termsTitle?.trim() ?? '';
  if (!trimmed || trimmed === PROJECT_RESPONSE_PLACEHOLDER_TITLE) {
    return projectTitle?.trim() ?? '';
  }
  return trimmed;
}

/** Heading when assignment scope title differs from the project listing title. */
export function projectAssignmentSectionHeading(
  termsTitle: string | null | undefined,
  projectTitle?: string | null,
): string {
  const resolved = projectAssignmentDisplayTitle(termsTitle, projectTitle);
  const project = projectTitle?.trim() ?? '';
  if (!resolved || (project && resolved === project)) return '';
  return resolved;
}

const STATUS_LABELS: Record<AssignmentStatus, string> = {
  offered: 'Offered',
  terms_negotiation: 'Negotiating terms',
  accepted: 'Assigned',
  commenced: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

type BadgeTone = 'neutral' | 'brand' | 'active' | 'danger' | 'warning' | 'info';

export function projectAssignmentStatusBadge(status: AssignmentStatus): {
  label: string;
  tone: BadgeTone;
} {
  const label = STATUS_LABELS[status] ?? status.replaceAll('_', ' ');
  if (status === 'completed') return { label, tone: 'active' };
  if (status === 'commenced') return { label, tone: 'brand' };
  if (status === 'cancelled') return { label, tone: 'danger' };
  if (status === 'accepted') return { label, tone: 'info' };
  return { label, tone: 'neutral' };
}

export function workerAssignmentAwaitingSubmissionReview(
  row: ProjectAssignmentDetail,
): boolean {
  return Boolean(
    row.viewer_is_worker && row.status === 'commenced' && row.pending_submission_id,
  );
}

export function personProfileFromProjectAssignment(
  row: Pick<
    ProjectAssignmentDetail,
    | 'worker_id'
    | 'worker_display_name'
    | 'worker_avatar_path'
    | 'worker_rating_average'
    | 'worker_rating_count'
  >,
): PersonProfilePreview {
  return {
    userId: row.worker_id,
    displayName: row.worker_display_name,
    avatarPath: row.worker_avatar_path,
    bio: null,
    ratingAverage: row.worker_rating_average,
    ratingCount: row.worker_rating_count,
    completionPercent: null,
    identityVerified: false,
  };
}