import {
  DEFAULT_HOME_FEED_FILTER,
  parsePersistedHomeFeedFilter,
  type HomeFeedFilterState,
} from '@/features/home/home-feed-filter';

const STORAGE_KEY = 'home-feed-filter-v1';

export function readPersistedHomeFeedFilter(): HomeFeedFilterState | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return parsePersistedHomeFeedFilter(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function writePersistedHomeFeedFilter(filter: HomeFeedFilterState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filter));
  } catch {
    // Ignore quota / private mode errors.
  }
}

export function clearPersistedHomeFeedFilter(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // no-op
  }
}

export function resolvedHomeFeedFilterFromStorage(): HomeFeedFilterState {
  return readPersistedHomeFeedFilter() ?? DEFAULT_HOME_FEED_FILTER;
}