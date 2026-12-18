'use client';

import { useInfiniteQuery } from '@tanstack/react-query';

import type { PublicGist } from '@/features/gist/gist-public';
import { homeFeedServiceFilterLabels } from '@/features/home/home-feed-filter';
import type { HomeFeedFilterState, HomeFeedSortMode } from '@/features/home/home-feed-filter';
import type { PublicProject } from '@/features/projects/project-browse-api';
import {
  HOME_BROWSE_PAGE_SIZE,
  type PublicRequest,
} from '@/features/requests/browse-api';
import type { Position } from '@/lib/geolocation';
import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';

export type BrowseHomeFeedRow = {
  feed_kind: 'request' | 'project' | 'gist';
  entity_id: string;
  posted_at: string;
  distance_m: number | null;
  payload: Record<string, unknown>;
};

export type HomeFeedCursor = {
  postedAt: string;
  kind: BrowseHomeFeedRow['feed_kind'];
  entityId: string;
  distanceM: number | null;
};

function mapPayloadToRequest(payload: Record<string, unknown>): PublicRequest {
  return payload as unknown as PublicRequest;
}

function mapPayloadToProject(payload: Record<string, unknown>): PublicProject {
  return payload as unknown as PublicProject;
}

function mapPayloadToGist(payload: Record<string, unknown>): PublicGist {
  return payload as unknown as PublicGist;
}

export function homeBrowseFeedRowToUnion(row: BrowseHomeFeedRow) {
  if (row.feed_kind === 'gist') {
    return { kind: 'gist' as const, gist: mapPayloadToGist(row.payload) };
  }
  if (row.feed_kind === 'project') {
    return { kind: 'project' as const, project: mapPayloadToProject(row.payload) };
  }
  return { kind: 'request' as const, request: mapPayloadToRequest(row.payload) };
}

function cursorFromRow(row: BrowseHomeFeedRow): HomeFeedCursor {
  return {
    postedAt: row.posted_at,
    kind: row.feed_kind,
    entityId: row.entity_id,
    distanceM: row.distance_m,
  };
}

export function useBrowseHomeFeedInfinite(options: {
  enabled: boolean;
  sortMode: HomeFeedSortMode;
  position: Position | null;
  filter: HomeFeedFilterState;
  activeSearch: string;
}) {
  const { enabled, sortMode, position, filter, activeSearch } = options;
  const serviceLabels = filter.showRequests
    ? homeFeedServiceFilterLabels(filter.selectedServices)
    : [];

  const browseEnabled =
    enabled && activeSearch.length === 0 && (filter.showRequests || filter.showProjects || filter.showGists);

  return useInfiniteQuery({
    queryKey: [
      ...queryKeys.browseHomeFeed,
      sortMode,
      position?.latitude ?? null,
      position?.longitude ?? null,
      filter.showRequests,
      filter.showProjects,
      filter.showGists,
      serviceLabels.join('\0'),
    ],
    enabled: browseEnabled && (sortMode !== 'nearest' || position !== null),
    initialPageParam: null as HomeFeedCursor | null,
    staleTime: 15_000,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase.rpc('browse_home_feed', {
        p_sort: sortMode,
        p_latitude: position?.latitude,
        p_longitude: position?.longitude,
        p_limit: HOME_BROWSE_PAGE_SIZE,
        p_cursor_posted_at: pageParam?.postedAt,
        p_cursor_kind: pageParam?.kind,
        p_cursor_id: pageParam?.entityId,
        p_cursor_distance_m: pageParam?.distanceM ?? undefined,
        p_include_requests: filter.showRequests,
        p_include_projects: filter.showProjects,
        p_include_gists: filter.showGists,
        p_service_labels: serviceLabels.length > 0 ? serviceLabels : undefined,
      });
      if (error) throw error;
      return (data ?? []) as BrowseHomeFeedRow[];
    },
    getNextPageParam: (lastPage) => {
      if (lastPage.length < HOME_BROWSE_PAGE_SIZE) return undefined;
      const last = lastPage[lastPage.length - 1];
      if (!last) return undefined;
      return cursorFromRow(last);
    },
  });
}