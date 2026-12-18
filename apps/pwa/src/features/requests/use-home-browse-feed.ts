'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import {
  homeBrowseFeedRowToUnion,
  useBrowseHomeFeedInfinite,
} from '@/features/home/home-browse-feed-api';
import {
  useSearchRequestsInfinite,
  type PublicRequest,
} from '@/features/requests/browse-api';
import { useHasSession } from '@/features/auth/use-user-id';
import { useMyRequests } from '@/features/requests/requester-api';
import { useMyResponses } from '@/features/requests/responses-api';
import { queryKeys } from '@/lib/query/keys';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';
import {
  DEFAULT_HOME_FEED_FILTER,
  homeFeedFilterQueryKey,
  type HomeFeedFilterState,
  type HomeFeedSortMode,
} from '@/features/home/home-feed-filter';
import {
  readForegroundPermission,
  readPositionIfPermitted,
  requestPosition,
  type ForegroundPermission,
  type Position,
} from '@/lib/geolocation';
import type { PublicGist } from '@/features/gist/gist-public';
import type { PublicProject } from '@/features/projects/project-browse-api';

const OPEN_REQUEST_STATUSES = new Set(['posted', 'searching']);

export function useHomeBrowseFeed(
  searchQuery: string,
  screenFocused = true,
  options?: {
    sortMode?: HomeFeedSortMode;
    seedPosition?: Position | null;
    filter?: HomeFeedFilterState;
  },
) {
  const filter = options?.filter ?? DEFAULT_HOME_FEED_FILTER;
  const sortMode = options?.sortMode ?? filter.sort;
  const seedPosition = options?.seedPosition ?? null;
  const filterQueryKey = useMemo(() => homeFeedFilterQueryKey(filter), [filter]);
  const [settledFilterKey, setSettledFilterKey] = useState(filterQueryKey);

  const hasSession = useHasSession();
  const queryClient = useQueryClient();
  const activeSearch = searchQuery.trim();
  const screenFocusedRef = useRef(screenFocused);
  screenFocusedRef.current = screenFocused;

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

  const browseFilterBusy = useMemo(() => {
    if (activeSearch.length > 0) {
      return showQuerySkeleton(search) || search.isFetching;
    }
    return showQuerySkeleton(homeFeed) || homeFeed.isFetching;
  }, [activeSearch.length, homeFeed, search]);

  const filterTransitioning = filterQueryKey !== settledFilterKey;

  useEffect(() => {
    if (filterQueryKey === settledFilterKey) return;

    const browseNeedsLocationNow =
      activeSearch.length === 0 && sortMode === 'nearest' && position === null;
    if (browseNeedsLocationNow && (locating || sortingNearest)) return;

    const anyBrowseEnabled = filter.showRequests || filter.showProjects || filter.showGists;
    if (!anyBrowseEnabled) {
      setSettledFilterKey(filterQueryKey);
      return;
    }

    if (!browseFilterBusy && !locating && !sortingNearest) {
      setSettledFilterKey(filterQueryKey);
    }
  }, [
    activeSearch.length,
    browseFilterBusy,
    filter.showGists,
    filter.showProjects,
    filter.showRequests,
    filterQueryKey,
    locating,
    position,
    settledFilterKey,
    sortMode,
    sortingNearest,
  ]);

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

  useEffect(() => {
    if (!screenFocused) return;
    let cancelled = false;

    async function ensurePosition() {
      setLocating(true);
      await syncLocationAccess();
      if (!cancelled) setLocating(false);
    }

    void ensurePosition();
    return () => {
      cancelled = true;
    };
  }, [screenFocused, syncLocationAccess]);

  useEffect(() => {
    if (!seedPosition) return;
    setPosition(seedPosition);
    setForegroundPermission('granted');
  }, [seedPosition]);

  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === 'visible' && screenFocusedRef.current) {
        void syncLocationAccess();
      }
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [syncLocationAccess]);

  const sortByNearest = useCallback(async () => {
    setSortingNearest(true);

    const permission = await readForegroundPermission();
    setForegroundPermission(permission);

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
    if (filterTransitioning) return [];

    if (activeSearch.length > 0) {
      const requests = search.data?.pages.flat() ?? [];
      if (requests.length === 0) return [];
      return filter.showRequests
        ? requests.map((request) => ({ kind: 'request' as const, request }))
        : [];
    }

    const unified = (homeFeed.data?.pages ?? []).flat().map(homeBrowseFeedRowToUnion);
    return unified as HomeBrowseFeedRow[];
  }, [
    activeSearch.length,
    filter.showRequests,
    filterTransitioning,
    homeFeed.data?.pages,
    search.data?.pages,
  ]);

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

  const refetch = useCallback(async () => {
    const tasks: Promise<unknown>[] = [
      queryClient.invalidateQueries({ queryKey: queryKeys.browseHomeFeed }),
      queryClient.invalidateQueries({ queryKey: queryKeys.requestSearchAll }),
    ];
    if (hasSession) {
      tasks.push(myRequests.refetch(), myResponses.refetch());
    }
    await Promise.all(tasks);
  }, [hasSession, myRequests, myResponses, queryClient]);

  const fetchNextPage = useCallback(() => {
    if (activeSearch.length > 0) {
      if (search.hasNextPage && !search.isFetchingNextPage) {
        void search.fetchNextPage();
      }
      return;
    }
    if (homeFeed.hasNextPage && !homeFeed.isFetchingNextPage) {
      void homeFeed.fetchNextPage();
    }
  }, [activeSearch.length, homeFeed, search]);

  const activeQuery = activeSearch.length > 0 ? search : homeFeed;

  return {
    rows,
    filterTransitioning,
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