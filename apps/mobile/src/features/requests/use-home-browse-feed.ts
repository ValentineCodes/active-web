import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import {
  homeBrowseFeedRowToUnion,
  useBrowseHomeFeedInfinite,
} from '@/features/home/home-browse-feed-api';
import {
  DEFAULT_HOME_FEED_FILTER,
  type HomeFeedFilterState,
  type HomeFeedSortMode,
} from '@/features/home/home-feed-filter';
import type { PublicGist } from '@/features/gist/gist-public';
import type { PublicProject } from '@/features/projects/project-browse-api';
import { useSearchRequestsInfinite, type PublicRequest } from '@/features/requests/browse-api';
import { useMyRequests } from '@/features/requests/requester-api';
import { useMyResponses } from '@/features/requests/responses-api';
import { queryKeys } from '@/lib/query/keys';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';
import {
  readForegroundPermission,
  readPositionIfPermitted,
  requestPosition,
  type ForegroundPermission,
  type Position,
} from '@/lib/location';

const OPEN_REQUEST_STATUSES = new Set(['posted', 'searching']);

export function useHomeBrowseFeed(
  searchQuery: string,
  options?: {
    sortMode?: HomeFeedSortMode;
    seedPosition?: Position | null;
    filter?: HomeFeedFilterState;
  },
) {
  const filter = options?.filter ?? DEFAULT_HOME_FEED_FILTER;
  const sortMode = options?.sortMode ?? filter.sort;
  const seedPosition = options?.seedPosition ?? null;

  const queryClient = useQueryClient();
  const activeSearch = searchQuery.trim();
  const screenFocusedRef = useRef(false);
  const [screenFocused, setScreenFocused] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);
  const [locating, setLocating] = useState(true);
  const [foregroundPermission, setForegroundPermission] = useState<ForegroundPermission | null>(
    null,
  );
  const [sortingNearest, setSortingNearest] = useState(false);

  const search = useSearchRequestsInfinite(activeSearch, position);
  const homeFeed = useBrowseHomeFeedInfinite({
    enabled: screenFocused,
    sortMode,
    position,
    filter,
    activeSearch,
  });

  const myRequests = useMyRequests();
  const myResponses = useMyResponses();

  const syncLocationAccess = useCallback(async () => {
    const permission = await readForegroundPermission();
    setForegroundPermission(permission);

    if (permission !== 'granted') {
      return { permission, position: null as Position | null };
    }

    const next = await readPositionIfPermitted();
    if (next) {
      setPosition(next);
    }

    return { permission, position: next };
  }, []);

  useFocusEffect(
    useCallback(() => {
      screenFocusedRef.current = true;
      setScreenFocused(true);
      let cancelled = false;

      async function ensurePosition() {
        setLocating(true);
        await syncLocationAccess();
        if (cancelled) return;
        setLocating(false);
      }

      void ensurePosition();

      return () => {
        screenFocusedRef.current = false;
        setScreenFocused(false);
        cancelled = true;
      };
    }, [syncLocationAccess]),
  );

  useEffect(() => {
    if (!seedPosition) return;
    setPosition(seedPosition);
    setForegroundPermission('granted');
  }, [seedPosition]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && screenFocusedRef.current) {
        void syncLocationAccess();
      }
    });

    return () => subscription.remove();
  }, [syncLocationAccess]);

  const sortByNearest = useCallback(async () => {
    setSortingNearest(true);

    const permission = await readForegroundPermission();
    setForegroundPermission(permission);
    if (permission === 'denied') {
      setSortingNearest(false);
      void Linking.openSettings();
      return;
    }

    const result = await requestPosition();
    await syncLocationAccess();
    setSortingNearest(false);

    if (result.ok) {
      setPosition(result.position);
    }
  }, [syncLocationAccess]);

  const ownOpenRequestIds = useMemo(() => {
    const ids = new Set<string>();
    for (const request of myRequests.data ?? []) {
      if (OPEN_REQUEST_STATUSES.has(request.status)) {
        ids.add(request.request_id);
      }
    }
    return ids;
  }, [myRequests.data]);

  const rows = useMemo((): HomeBrowseFeedRow[] => {
    if (activeSearch.length > 0) {
      const requests = search.data?.pages.flat() ?? [];
      return requests.map((request) => ({ kind: 'request' as const, request }));
    }
    return (homeFeed.data?.pages ?? []).flat().map(homeBrowseFeedRowToUnion) as HomeBrowseFeedRow[];
  }, [activeSearch.length, homeFeed.data?.pages, search.data?.pages]);

  const browseNeedsLocation =
    activeSearch.length === 0 &&
    sortMode === 'nearest' &&
    position === null &&
    !locating &&
    !sortingNearest;

  const searchNeedsLocation =
    activeSearch.length > 0 && position === null && !locating && !sortingNearest;

  const loading =
    locating ||
    sortingNearest ||
    (activeSearch.length > 0 ? showQuerySkeleton(search) : showQuerySkeleton(homeFeed));

  const showSortNearest =
    sortMode === 'latest' &&
    position === null &&
    activeSearch.length === 0 &&
    foregroundPermission === 'undetermined' &&
    !loading;

  const refetch = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.browseHomeFeed }),
      queryClient.invalidateQueries({ queryKey: queryKeys.requestSearchAll }),
      myRequests.refetch(),
      myResponses.refetch(),
    ]);
  }, [myRequests, myResponses, queryClient]);

  const activeQuery = activeSearch.length > 0 ? search : homeFeed;

  const fetchNextPage = useCallback(() => {
    if (activeQuery.hasNextPage && !activeQuery.isFetchingNextPage) {
      void activeQuery.fetchNextPage();
    }
  }, [activeQuery]);

  return {
    rows,
    position,
    loading,
    error: activeQuery.error ?? null,
    isError: activeQuery.isError ?? false,
    refetch,
    fetchNextPage,
    hasNextPage: activeQuery.hasNextPage ?? false,
    isFetchingNextPage: activeQuery.isFetchingNextPage ?? false,
    browseNeedsLocation,
    searchNeedsLocation,
    showSortNearest,
    sortByNearest,
    sortMode,
    ownOpenRequestIds,
    myResponses: myResponses.data,
    foregroundPermission,
  };
}

export type HomeBrowseFeedRow =
  | { kind: 'request'; request: PublicRequest }
  | { kind: 'project'; project: PublicProject }
  | { kind: 'gist'; gist: PublicGist };