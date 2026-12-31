import { useQuery } from '@tanstack/react-query';

import {
  homeFeedFilterQueryKey,
  homeFeedServiceFilterLabels,
  type HomeFeedFilterState,
} from '@/features/home/home-feed-filter';
import {
  homeBrowseFeedRowToUnion,
  type BrowseHomeFeedRow,
} from '@/features/home/home-browse-feed-api';
import type { Position } from '@/lib/geolocation';
import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';
import type { Database } from '@/lib/supabase/database.types';
import type { Nullable, RpcRow } from '@/lib/supabase/types';

type Functions = Database['public']['Functions'];

export type TopWorker = Nullable<
  RpcRow<Functions['list_top_workers']['Returns']>,
  'avatar_path' | 'rating_average'
>;
export type TopGist = RpcRow<Functions['list_top_gists']['Returns']>;

/** Enough open posts to fill a few service sections. */
const SEARCH_BROWSE_LIMIT = 50;

export function useTopWorkers() {
  return useQuery({
    queryKey: queryKeys.topWorkers,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_top_workers', { p_limit: 10 });
      if (error) throw error;
      return (data ?? []) as TopWorker[];
    },
  });
}

export function useTopGists() {
  return useQuery({
    queryKey: queryKeys.topGists,
    staleTime: 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_top_gists', { p_limit: 3 });
      if (error) throw error;
      return (data ?? []) as TopGist[];
    },
  });
}

/** Open requests and projects behind the service sections, narrowed by the search filter. */
export function useSearchBrowse(filter: HomeFeedFilterState, position: Position | null) {
  const enabled =
    (filter.showRequests || filter.showProjects) &&
    (filter.sort !== 'nearest' || position !== null);

  return useQuery({
    queryKey: queryKeys.searchBrowse(
      homeFeedFilterQueryKey(filter),
      position?.latitude ?? null,
      position?.longitude ?? null,
    ),
    enabled,
    staleTime: 15_000,
    queryFn: async () => {
      const services = homeFeedServiceFilterLabels(filter.selectedServices);
      const { data, error } = await supabase.rpc('browse_home_feed', {
        p_sort: filter.sort,
        p_latitude: position?.latitude,
        p_longitude: position?.longitude,
        p_limit: SEARCH_BROWSE_LIMIT,
        p_include_requests: filter.showRequests,
        p_include_projects: filter.showProjects,
        p_include_gists: false,
        p_service_labels: filter.showRequests && services.length > 0 ? services : undefined,
      });
      if (error) throw error;
      return ((data ?? []) as BrowseHomeFeedRow[]).map(homeBrowseFeedRowToUnion);
    },
  });
}
