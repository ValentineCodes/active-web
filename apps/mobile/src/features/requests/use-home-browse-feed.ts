import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import {
  DEFAULT_HOME_FEED_FILTER,
  homeFeedServiceFilterLabels,
  type HomeFeedFilterState,
  type HomeFeedSortMode,
} from '@/features/home/home-feed-filter';
import {
  useBrowseOpenProjectsInfinite,
  type PublicProject,
} from '@/features/projects/project-browse-api';
import {
  useBrowseNearbyRequestsInfinite,
  useBrowseOpenRequestsInfinite,
  useSearchRequestsInfinite,
  type PublicRequest,
} from '@/features/requests/browse-api';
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
  const serviceLabels = useMemo(
    () => homeFeedServiceFilterLabels(filter.selectedServices),
    [filter.selectedServices],
  );

  const queryClient = useQueryClient();
  const activeSearch = searchQuery.trim();
  const screenFocusedRef = useRef(false);
  const [position, setPosition] = useState<Position | null>(null);
  const [locating, setLocating] = useState(true);
  const [foregroundPermission, setForegroundPermission] = useState<ForegroundPermission | null>(
    null,
  );
  const [sortingNearest, setSortingNearest] = useState(false);

  const requestsBrowseEnabled = filter.showRequests && activeSearch.length === 0;
  const openBrowseEnabled = sortMode === 'latest' && requestsBrowseEnabled;
  const nearbyBrowseEnabled =
    sortMode === 'nearest' && position !== null && requestsBrowseEnabled;
  const open = useBrowseOpenRequestsInfinite({ enabled: openBrowseEnabled, serviceLabels });
  const nearby = useBrowseNearbyRequestsInfinite(position, {
    enabled: nearbyBrowseEnabled,
    serviceLabels,
  });
  const search = useSearchRequestsInfinite(activeSearch, position);
  const projectsBrowseEnabled = activeSearch.length === 0 && filter.showProjects;
  const openProjects = useBrowseOpenProjectsInfinite({ enabled: projectsBrowseEnabled });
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

  const activeQuery =
    activeSearch.length > 0 ? search : nearbyBrowseEnabled ? nearby : openBrowseEnabled ? open : null;

  const projectRows = useMemo(() => {
    if (!projectsBrowseEnabled) return [];
    return (openProjects.data?.pages ?? []).flat();
  }, [openProjects.data?.pages, projectsBrowseEnabled]);

  const rows = useMemo((): HomeBrowseFeedRow[] => {
    const requests = activeQuery?.data?.pages.flat() ?? [];
    const requestRows: HomeBrowseFeedRow[] = requests.map((request) => ({
      kind: 'request',
      request,
    }));
    const projectFeedRows: HomeBrowseFeedRow[] = projectRows.map((project) => ({
      kind: 'project',
      project,
    }));

    if (requests.length === 0 && projectFeedRows.length === 0) return [];

    if (sortMode === 'nearest' && activeSearch.length === 0) {
      const projectsByRecency = [...projectFeedRows].sort((a, b) => {
        if (a.kind !== 'project' || b.kind !== 'project') return 0;
        return (
          new Date(b.project.posted_at ?? 0).getTime() -
          new Date(a.project.posted_at ?? 0).getTime()
        );
      });
      return [...requestRows, ...projectsByRecency];
    }

    const merged: { at: number; row: HomeBrowseFeedRow }[] = [];
    for (const row of requestRows) {
      merged.push({
        at: row.request.posted_at ? new Date(row.request.posted_at).getTime() : 0,
        row,
      });
    }
    for (const row of projectFeedRows) {
      merged.push({
        at: row.project.posted_at ? new Date(row.project.posted_at).getTime() : 0,
        row,
      });
    }
    merged.sort((a, b) => b.at - a.at);
    return merged.map((entry) => entry.row);
  }, [activeQuery, activeSearch.length, projectRows, sortMode]);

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
    (activeSearch.length > 0
      ? showQuerySkeleton(search)
      : (requestsBrowseEnabled &&
          (nearbyBrowseEnabled
            ? showQuerySkeleton(nearby)
            : openBrowseEnabled
              ? showQuerySkeleton(open)
              : false)) ||
        (projectsBrowseEnabled && showQuerySkeleton(openProjects)));

  const showSortNearest =
    sortMode === 'latest' &&
    position === null &&
    activeSearch.length === 0 &&
    foregroundPermission === 'undetermined' &&
    !loading;

  const refetch = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.browseNearbyAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenProjectsAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.requestSearchAll }),
      myRequests.refetch(),
      myResponses.refetch(),
    ]);
  }, [myRequests, myResponses, queryClient]);

  const fetchNextPage = useCallback(() => {
    if (activeQuery?.hasNextPage && !activeQuery.isFetchingNextPage) {
      void activeQuery.fetchNextPage();
      return;
    }
    if (projectsBrowseEnabled && openProjects.hasNextPage && !openProjects.isFetchingNextPage) {
      void openProjects.fetchNextPage();
    }
  }, [activeQuery, openProjects, projectsBrowseEnabled]);

  return {
    rows,
    position,
    loading,
    error: activeQuery?.error ?? openProjects.error ?? null,
    isError: activeQuery?.isError ?? openProjects.isError ?? false,
    refetch,
    fetchNextPage,
    hasNextPage:
      (activeQuery?.hasNextPage ?? false) || (projectsBrowseEnabled && openProjects.hasNextPage),
    isFetchingNextPage:
      (activeQuery?.isFetchingNextPage ?? false) ||
      (projectsBrowseEnabled && openProjects.isFetchingNextPage),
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
  | { kind: 'project'; project: PublicProject };