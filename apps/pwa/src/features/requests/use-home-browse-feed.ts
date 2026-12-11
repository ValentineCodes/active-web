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
import type { HomeFeedSortMode } from '@/features/home/home-feed-filter';
import {
  readForegroundPermission,
  readPositionIfPermitted,
  requestPosition,
  type ForegroundPermission,
  type Position,
} from '@/lib/geolocation';

const OPEN_REQUEST_STATUSES = new Set(['posted', 'searching']);

export function useHomeBrowseFeed(
  searchQuery: string,
  screenFocused = true,
  options?: { sortMode?: HomeFeedSortMode; seedPosition?: Position | null },
) {
  const sortMode = options?.sortMode ?? 'latest';
  const seedPosition = options?.seedPosition ?? null;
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

  const openBrowseEnabled = sortMode === 'latest' && activeSearch.length === 0;
  const nearbyBrowseEnabled = sortMode === 'nearest' && position !== null && activeSearch.length === 0;
  const open = useBrowseOpenRequestsInfinite({ enabled: openBrowseEnabled });
  const nearby = useBrowseNearbyRequestsInfinite(position);
  const search = useSearchRequestsInfinite(activeSearch, position);
  const projectsBrowseEnabled = activeSearch.length === 0;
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
    if (!activeQuery) return [];
    const requests = activeQuery.data?.pages.flat() ?? [];
    const requestRows: HomeBrowseFeedRow[] = requests.map((request) => ({
      kind: 'request',
      request,
    }));
    const projectFeedRows: HomeBrowseFeedRow[] = projectRows.map((project) => ({
      kind: 'project',
      project,
    }));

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
      : nearbyBrowseEnabled
        ? showQuerySkeleton(nearby) ||
          (projectsBrowseEnabled && showQuerySkeleton(openProjects))
        : openBrowseEnabled &&
          (showQuerySkeleton(open) || (projectsBrowseEnabled && showQuerySkeleton(openProjects))));

  const refetch = useCallback(async () => {
    const tasks: Promise<unknown>[] = [
      queryClient.invalidateQueries({ queryKey: queryKeys.browseNearbyAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.browseOpenProjectsAll }),
      queryClient.invalidateQueries({ queryKey: queryKeys.requestSearchAll }),
    ];
    if (hasSession) {
      tasks.push(myRequests.refetch(), myResponses.refetch());
    }
    await Promise.all(tasks);
  }, [hasSession, myRequests, myResponses, queryClient]);

  const fetchNextPage = useCallback(() => {
    if (!activeQuery?.hasNextPage || activeQuery.isFetchingNextPage) return;
    void activeQuery.fetchNextPage();
  }, [activeQuery]);

  return {
    rows,
    position,
    loading,
    error: activeQuery?.error ?? null,
    isError: activeQuery?.isError ?? false,
    refetch,
    fetchNextPage,
    hasNextPage: activeQuery?.hasNextPage ?? false,
    isFetchingNextPage: activeQuery?.isFetchingNextPage ?? false,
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
  | { kind: 'project'; project: PublicProject };
