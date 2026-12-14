import type { Database } from '@/lib/supabase/database.types';

import { isProjectFundingUnsuccessfulView } from '@/features/projects/project-status';

type ProjectStatus = Database['public']['Enums']['project_status'];
type FundingVisibility = Database['public']['Enums']['project_funding_visibility'];

export type ReuseProjectSeed = {
  sourceProjectId: string;
  title: string;
  description: string | null;
  budgetTotalMajor: number;
  minFundingTargetMajor: number;
  minContributionMajor: number;
  fundingVisibility: FundingVisibility;
  latitude: number;
  longitude: number;
  locationLabel: string;
  tagSlugs: string[];
};

type ReuseSourceRow = {
  project_id: string;
  title: string;
  description: string | null;
  budget_total_kobo: number;
  min_funding_target_kobo: number;
  min_contribution_kobo: number;
  funding_visibility: FundingVisibility;
  latitude: number | null;
  longitude: number | null;
  location_label: string | null;
  tag_slugs: string[] | null;
  status: ProjectStatus;
  funding_status: Database['public']['Enums']['project_funding_status'];
  viewer_is_creator: boolean;
};

export function canReuseProject(row: {
  status: ProjectStatus;
  funding_status: Database['public']['Enums']['project_funding_status'];
  viewer_is_creator: boolean;
}): boolean {
  if (!row.viewer_is_creator) {
    return false;
  }

  return isProjectFundingUnsuccessfulView({
    status: row.status,
    funding_status: row.funding_status,
  });
}

/** Form prefill when reposting after funding ended unsuccessfully (`?from=` on `/project/new`). */
export function reuseProjectSeedFromRow(row: ReuseSourceRow): ReuseProjectSeed | null {
  if (!canReuseProject(row)) {
    return null;
  }

  if (row.latitude == null || row.longitude == null || !row.location_label?.trim()) {
    return null;
  }

  return {
    sourceProjectId: row.project_id,
    title: row.title,
    description: row.description,
    budgetTotalMajor: row.budget_total_kobo / 100,
    minFundingTargetMajor: row.min_funding_target_kobo / 100,
    minContributionMajor: row.min_contribution_kobo / 100,
    fundingVisibility: row.funding_visibility,
    latitude: row.latitude,
    longitude: row.longitude,
    locationLabel: row.location_label,
    tagSlugs: row.tag_slugs ?? [],
  };
}