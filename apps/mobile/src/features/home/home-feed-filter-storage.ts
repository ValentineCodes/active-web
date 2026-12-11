import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  DEFAULT_HOME_FEED_FILTER,
  parsePersistedHomeFeedFilter,
  type HomeFeedFilterState,
} from '@/features/home/home-feed-filter';

const STORAGE_KEY = 'home-feed-filter-v1';

export async function readPersistedHomeFeedFilter(): Promise<HomeFeedFilterState | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return parsePersistedHomeFeedFilter(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export async function writePersistedHomeFeedFilter(filter: HomeFeedFilterState): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(filter));
  } catch {
    // Ignore storage errors.
  }
}

export async function resolvedHomeFeedFilterFromStorage(): Promise<HomeFeedFilterState> {
  const stored = await readPersistedHomeFeedFilter();
  return stored ?? DEFAULT_HOME_FEED_FILTER;
}