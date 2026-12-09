import type { PublicProject } from '@/features/projects/project-browse-api';
import type { PublicRequest } from '@/features/requests/browse-api';

export type FeedPersonProfile = {
  userId: string;
  displayName: string | null;
  avatarPath: string | null;
  bio: string | null;
  ratingAverage: number | null;
  ratingCount: number | null;
  completionPercent: number | null;
  identityVerified: boolean;
};

export function feedProfileFromPublicRequest(request: PublicRequest): FeedPersonProfile {
  return {
    userId: request.requester_id,
    displayName: request.requester_display_name,
    avatarPath: request.requester_avatar_path,
    bio: request.requester_bio,
    ratingAverage: request.requester_rating_average,
    ratingCount: request.requester_rating_count,
    completionPercent: request.requester_completion_percent,
    identityVerified: request.requester_identity_verified ?? false,
  };
}

export function personProfileFromPublicProject(project: PublicProject): FeedPersonProfile {
  return {
    userId: project.creator_id,
    displayName: project.creator_display_name,
    avatarPath: project.creator_avatar_path,
    bio: null,
    ratingAverage: null,
    ratingCount: null,
    completionPercent: null,
    identityVerified: false,
  };
}

function asFiniteNumber(value: number | string | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

type ProjectCreatorProfileSource = {
  creator_rating_average: number | string | null;
  creator_rating_count: number | string | null;
  creator_completion_percent?: number | string | null;
  creator_identity_verified?: boolean | null;
};

export function projectCreatorProfileFields(detail: ProjectCreatorProfileSource) {
  const completionPercent = asFiniteNumber(detail.creator_completion_percent);
  return {
    ratingAverage: asFiniteNumber(detail.creator_rating_average),
    ratingCount: asFiniteNumber(detail.creator_rating_count) ?? 0,
    completionPercent: completionPercent != null ? Math.trunc(completionPercent) : null,
    identityVerified: detail.creator_identity_verified ?? false,
  };
}