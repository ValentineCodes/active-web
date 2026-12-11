import type { HomeBrowseFeedRow } from '@/features/requests/use-home-browse-feed';
import { normalizeRequestTagSlugs, type RequestTag } from '@/features/requests/tags';

export type HomeFeedSortMode = 'latest' | 'nearest';

export type HomeFeedFilterState = {
  sort: HomeFeedSortMode;
  showRequests: boolean;
  showProjects: boolean;
  selectedServices: RequestTag[];
};

export const DEFAULT_HOME_FEED_FILTER: HomeFeedFilterState = {
  sort: 'latest',
  showRequests: true,
  showProjects: true,
  selectedServices: [],
};

export function homeFeedFilterIsDefault(filter: HomeFeedFilterState): boolean {
  return (
    filter.sort === DEFAULT_HOME_FEED_FILTER.sort &&
    filter.showRequests === DEFAULT_HOME_FEED_FILTER.showRequests &&
    filter.showProjects === DEFAULT_HOME_FEED_FILTER.showProjects &&
    filter.selectedServices.length === 0
  );
}

export function requestMatchesServiceFilter(
  tagSlugs: string[] | null | undefined,
  selected: RequestTag[],
): boolean {
  if (selected.length === 0) return true;

  const normalized = normalizeRequestTagSlugs(tagSlugs);
  if (normalized.length === 0) return false;

  const needles = new Set(
    selected.flatMap((tag) => [tag.slug.toLowerCase(), tag.name.toLowerCase()]),
  );

  return normalized.some((label) => needles.has(label.toLowerCase()));
}

export function applyHomeFeedRowFilters(
  rows: HomeBrowseFeedRow[],
  filter: HomeFeedFilterState,
): HomeBrowseFeedRow[] {
  const showAnyType = filter.showRequests || filter.showProjects;
  if (!showAnyType) return [];

  return rows.filter((row) => {
    if (row.kind === 'project') {
      if (!filter.showProjects) return false;
      return true;
    }

    if (!filter.showRequests) return false;

    const tagSlugs = (row.request as { tag_slugs?: string[] | null }).tag_slugs;
    return requestMatchesServiceFilter(tagSlugs, filter.selectedServices);
  });
}