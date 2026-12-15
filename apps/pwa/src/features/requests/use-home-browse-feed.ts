'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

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
import { useHasSession } from '@/features/auth/use-user-id';
import { useMyRequests } from '@/features/requests/requester-api';
import { useMyResponses } from '@/features/requests/responses-api';
import { queryKeys } from '@/lib/query/keys';
import { showQuerySkeleton } from '@/lib/query/show-skeleton';
import {
  DEFAULT_HOME_FEED_FILTER,
  homeFeedFilterQueryKey,
  homeFeedServiceFilterLabels,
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
import {
  useBrowseNearbyGistsInfinite,
  useBrowseOpenGistsInfinite,
} from '@/features/gist/gist-browse-api';
import type { PublicGist } from '@/features/gist/gist-public';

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
  const serviceLabels = useMemo(
    () =>
      filter.showRequests ? homeFeedServiceFilterLabels(filter.selectedServices) : [],
    [filter.selectedServices, filter.showRequests],
  );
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
  const gistsBrowseEnabled = activeSearch.length === 0 && filter.showGists;
  const openGists = useBrowseOpenGistsInfinite({
    enabled: gistsBrowseEnabled && sortMode === 'latest',
  });
  const nearbyGists = useBrowseNearbyGistsInfinite(position, {
    enabled: gistsBrowseEnabled && sortMode === 'nearest' && position !== null,
  });
  const gistPages =
    sortMode === 'nearest' && position !== null ? nearbyGists.data?.pages : openGists.data?.pages;
  const gistRowsFromServer = useMemo(
    () => (gistPages ?? []).flat(),
    [gistPages],
  );

  const browseFilterBusy = useMemo(() => {
    if (activeSearch.length > 0) {
      return showQuerySkeleton(search) || search.isFetching;
    }

    const requests =
      requestsBrowseEnabled &&
      (nearbyBrowseEnabled
        ? showQuerySkeleton(nearby) || nearby.isFetching
        : openBrowseEnabled
          ? showQuerySkeleton(open) || open.isFetching
          : false);
    const projects =
      projectsBrowseEnabled && (showQuerySkeleton(openProjects) || openProjects.isFetching);
    const gists =
      gistsBrowseEnabled &&
      (sortMode === 'nearest' && position !== null
        ? showQuerySkeleton(nearbyGists) || nearbyGists.isFetching
        : sortMode === 'latest'
          ? showQuerySkeleton(openGists) || openGists.isFetching
          : false);

    return requests || projects || gists;
  }, [
    activeSearch.length,
    gistsBrowseEnabled,
    nearby,
    nearby.isFetching,
    nearbyBrowseEnabled,
    nearbyGists,
    nearbyGists.isFetching,
    open,
    open.isFetching,
    openBrowseEnabled,
    openGists,
    openGists.isFetching,
    openProjects,
    openProjects.isFetching,
    position,
    projectsBrowseEnabled,
    requestsBrowseEnabled,
    search,
    search.isFetching,
    sortMode,
  ]);

  const filterTransitioning = filterQueryKey !== settledFilterKey;

  useEffect(() => {
    if (filterQueryKey === settledFilterKey) return;

    const browseNeedsLocationNow =
      activeSearch.length === 0 && sortMode === 'nearest' && position === null;
    if (browseNeedsLocationNow && (locating || sortingNearest)) return;

    const anyBrowseEnabled = requestsBrowseEnabled || projectsBrowseEnabled || gistsBrowseEnabled;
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
    filterQueryKey,
    gistsBrowseEnabled,
    locating,
    position,
    projectsBrowseEnabled,
    requestsBrowseEnabled,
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

  const activeQuery =
    activeSearch.length > 0 ? search : nearbyBrowseEnabled ? nearby : openBrowseEnabled ? open : null;

  const projectRows = useMemo(() => {
    if (!projectsBrowseEnabled) return [];
    return (openProjects.data?.pages ?? []).flat();
  }, [openProjects.data?.pages, projectsBrowseEnabled]);

  const rows = useMemo((): HomeBrowseFeedRow[] => {
    if (filterTransitioning) return [];

    const requests = activeQuery?.data?.pages.flat() ?? [];
    const requestRows: HomeBrowseFeedRow[] = filter.showRequests
      ? requests.map((request) => ({
          kind: 'request',
          request,
        }))
      : [];
    const projectFeedRows: HomeBrowseFeedRow[] = filter.showProjects
      ? projectRows.map((project) => ({
          kind: 'project',
          project,
        }))
      : [];

    const gistRows: HomeBrowseFeedRow[] =
      activeSearch.length === 0 && filter.showGists
        ? gistRowsFromServer.map((gist) => ({ kind: 'gist' as const, gist }))
        : [];

    if (requests.length === 0 && projectFeedRows.length === 0 && gistRows.length === 0) return [];

    if (sortMode === 'nearest' && activeSearch.length === 0) {
      const projectsByRecency = [...projectFeedRows].sort((a, b) => {
        if (a.kind !== 'project' || b.kind !== 'project') return 0;
        return (
          new Date(b.project.posted_at ?? 0).getTime() -
          new Date(a.project.posted_at ?? 0).getTime()
        );
      });
      return [...gistRows, ...requestRows, ...projectsByRecency];
    }

    const merged: { at: number; row: HomeBrowseFeedRow }[] = [];
    for (const row of gistRows) {
      if (row.kind !== 'gist') continue;
      merged.push({
        at: row.gist.posted_at ? new Date(row.gist.posted_at).getTime() : 0,
        row,
      });
    }
    for (const row of requestRows) {
      if (row.kind !== 'request') continue;
      merged.push({
        at: row.request.posted_at ? new Date(row.request.posted_at).getTime() : 0,
        row,
      });
    }
    for (const row of projectFeedRows) {
      if (row.kind !== 'project') continue;
      merged.push({
        at: row.project.posted_at ? new Date(row.project.posted_at).getTime() : 0,
        row,
      });
    }
    merged.sort((a, b) => b.at - a.at);
    return merged.map((entry) => entry.row);
  }, [
    activeQuery,
    activeSearch.length,
    filter.showGists,
    filter.showProjects,
    filter.showRequests,
    filterTransitioning,
    gistRowsFromServer,
    projectRows,
    sortMode,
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
    (activeSearch.length > 0
      ? showQuerySkeleton(search)
      : (requestsBrowseEnabled &&
          (nearbyBrowseEnabled
            ? showQuerySkeleton(nearby)
            : openBrowseEnabled
              ? showQuerySkeleton(open)
              : false)) ||
        (projectsBrowseEnabled && showQuerySkeleton(openProjects)) ||
        (gistsBrowseEnabled &&
          (sortMode === 'nearest' && position !== null
            ? showQuerySkeleton(nearbyGists)
            : sortMode === 'latest'
              ? showQuerySkeleton(openGists)
              : false)));

  const refetch = useCallback(async () => {
    const tasks: Promise<unknown>[] = [
      queryClient.invalidateQueries({ queryKey: queryKeys.browseNearbyAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenProjectsAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.requestSearchAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenGistsAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.browseNearbyGistsAll }),
    ];
    if (hasSession) {
      tasks.push(myRequests.refetch(), myResponses.refetch());
    }
    await Promise.all(tasks);
  }, [hasSession, myRequests, myResponses, queryClient]);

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
    filterTransitioning,
    position,
    loading,
    error: activeQuery?.error ?? openProjects.error ?? null,
    isError: activeQuery?.isError ?? openProjects.isError ?? false,
    refetch,
    fetchNextPage,
    hasNextPage: (activeQuery?.hasNextPage ?? false) || (projectsBrowseEnabled && openProjects.hasNextPage),
    isFetchingNextPage:
      (activeQuery?.isFetchingNextPage ?? false) ||
      (projectsBrowseEnabled && openProjects.isFetchingNextPage),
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
