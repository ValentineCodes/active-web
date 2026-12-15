import { normalizeRequestTagSlugs, type RequestTag } from '@/features/requests/tags';

export type HomeFeedSortMode = 'latest' | 'nearest';

export type HomeFeedFilterState = {
  sort: HomeFeedSortMode;
  showRequests: boolean;
  showProjects: boolean;
  showGists: boolean;
  selectedServices: RequestTag[];
};

export const DEFAULT_HOME_FEED_FILTER: HomeFeedFilterState = {
  sort: 'latest',
  showRequests: true,
  showProjects: true,
  showGists: true,
  selectedServices: [],
};

export function homeFeedShowsOnlyGists(filter: HomeFeedFilterState): boolean {
  return filter.showGists && !filter.showRequests && !filter.showProjects;
}

/** Stable key for home browse queries and filter-transition UI. */
export function homeFeedFilterQueryKey(filter: HomeFeedFilterState): string {
  const serviceIds = [...filter.selectedServices].map((tag) => tag.id).sort().join(',');
  return [
    filter.sort,
    filter.showRequests ? '1' : '0',
    filter.showProjects ? '1' : '0',
    filter.showGists ? '1' : '0',
    serviceIds,
  ].join('|');
}

export function parsePersistedHomeFeedFilter(value: unknown): HomeFeedFilterState | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (record.sort !== 'latest' && record.sort !== 'nearest') return null;
  if (typeof record.showRequests !== 'boolean' || typeof record.showProjects !== 'boolean') {
    return null;
  }
  const showGists = typeof record.showGists === 'boolean' ? record.showGists : true;
  if (!Array.isArray(record.selectedServices)) return null;

  const selectedServices: RequestTag[] = [];
  for (const item of record.selectedServices) {
    if (
      typeof item !== 'object' ||
      item === null ||
      typeof (item as RequestTag).id !== 'string' ||
      typeof (item as RequestTag).name !== 'string' ||
      typeof (item as RequestTag).slug !== 'string' ||
      typeof (item as RequestTag).category !== 'string'
    ) {
      return null;
    }
    const tag = item as RequestTag;
    selectedServices.push({
      id: tag.id,
      name: tag.name,
      slug: tag.slug,
      category: tag.category,
    });
  }

  return {
    sort: record.sort,
    showRequests: record.showRequests,
    showProjects: record.showProjects,
    showGists,
    selectedServices,
  };
}

export function homeFeedFilterIsDefault(filter: HomeFeedFilterState): boolean {
  return (
    filter.sort === DEFAULT_HOME_FEED_FILTER.sort &&
    filter.showRequests === DEFAULT_HOME_FEED_FILTER.showRequests &&
    filter.showProjects === DEFAULT_HOME_FEED_FILTER.showProjects &&
    filter.showGists === DEFAULT_HOME_FEED_FILTER.showGists &&
    filter.selectedServices.length === 0
  );
}

/** Labels sent to browse_open_requests / browse_nearby_requests (slug + display name). */
export function homeFeedServiceLabelsQueryKey(labels: string[]): string {
  if (labels.length === 0) return 'all';
  return [...labels].sort((a, b) => a.localeCompare(b)).join('\0');
}

export function homeFeedServiceFilterLabels(selected: RequestTag[]): string[] {
  if (selected.length === 0) return [];
  const labels = new Set<string>();
  for (const tag of selected) {
    labels.add(tag.slug);
    labels.add(tag.name);
  }
  return [...labels];
}

export function requestMatchesServiceFilter(
  tagSlugs: string[] | null | undefined,
  selected: RequestTag[],
): boolean {
  if (selected.length === 0) return true;

  const normalized = normalizeRequestTagSlugs(tagSlugs);
  if (normalized.length === 0) return false;

  const needles = new Set(homeFeedServiceFilterLabels(selected).map((label) => label.toLowerCase()));

  return normalized.some((label) => needles.has(label.toLowerCase()));
}