'use client';

import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  type QueryClient,
} from '@tanstack/react-query';

import { useSession } from '@/features/auth/use-session';

import {
  gistDetailFromBrowseRow,
  gistDetailPreviewFromFeed,
  type GistDetail,
} from '@/features/gist/gist-detail';
import type { GistPostFeel } from '@/features/gist/gist-post-feel';
import type { PublicGist } from '@/features/gist/gist-public';
import { HOME_BROWSE_PAGE_SIZE } from '@/features/requests/browse-api';
import { MARKET } from '@/config';
import type { Position } from '@/lib/geolocation';
import { queryKeys } from '@/lib/query/keys';
import { supabase } from '@/lib/supabase/client';
import type { GistViewerReaction } from '@/features/gist/gist-viewer-reaction';
import type { Database } from '@/lib/supabase/database.types';
import type { Nullable, RpcRow } from '@/lib/supabase/types';

type Functions = Database['public']['Functions'];

export type BrowseGistDetailRow = Nullable<
  RpcRow<Functions['browse_gist']['Returns']>,
  | 'summary'
  | 'author_display_name'
  | 'author_avatar_path'
  | 'attachment_path'
  | 'video_path'
  | 'video_poster_path'
  | 'video_duration_ms'
  | 'distance_m'
  | 'posted_at'
  | 'viewer_reaction'
>;

export type BrowseGistRow = Nullable<
  RpcRow<Functions['browse_open_gists']['Returns']>,
  | 'summary'
  | 'author_display_name'
  | 'author_avatar_path'
  | 'attachment_path'
  | 'video_path'
  | 'video_poster_path'
  | 'video_duration_ms'
  | 'distance_m'
  | 'posted_at'
>;

function roundCoordinate(value: number) {
  return Math.round(value * 1000) / 1000;
}

function toPublicGist(row: BrowseGistRow): PublicGist {
  return {
    gist_id: row.gist_id,
    author_id: row.author_id,
    author_display_name: row.author_display_name,
    author_avatar_path: row.author_avatar_path,
    title: row.title,
    summary: row.summary ?? '',
    feel: row.feel as GistPostFeel,
    location_label: row.location_label,
    latitude: row.latitude,
    longitude: row.longitude,
    posted_at: row.posted_at ?? '',
    attachment_path: row.attachment_path,
    video_path: row.video_path,
    video_poster_path: row.video_poster_path,
    video_duration_ms: row.video_duration_ms,
    distance_m: row.distance_m,
  };
}

function nextBrowseOffset(lastPage: PublicGist[], pageParam: number) {
  if (lastPage.length < HOME_BROWSE_PAGE_SIZE) return undefined;
  return pageParam + HOME_BROWSE_PAGE_SIZE;
}

export function useBrowseOpenGistsInfinite(options?: { enabled?: boolean }) {
  const enabled = options?.enabled ?? true;

  return useInfiniteQuery({
    queryKey: [...queryKeys.browseOpenGists, 'pages'],
    enabled,
    initialPageParam: 0,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase.rpc('browse_open_gists', {
        p_limit: HOME_BROWSE_PAGE_SIZE,
        p_offset: pageParam,
      });
      if (error) throw error;
      return ((data ?? []) as BrowseGistRow[]).map(toPublicGist);
    },
    getNextPageParam: (lastPage, _pages, pageParam) => nextBrowseOffset(lastPage, pageParam),
  });
}

export function useBrowseNearbyGistsInfinite(
  position: Position | null,
  options?: { enabled?: boolean },
) {
  const latitude = position ? roundCoordinate(position.latitude) : null;
  const longitude = position ? roundCoordinate(position.longitude) : null;
  const enabled = (options?.enabled ?? true) && latitude !== null && longitude !== null;

  return useInfiniteQuery({
    queryKey: [...queryKeys.browseNearbyGists, latitude, longitude, 'pages'],
    enabled,
    initialPageParam: 0,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase.rpc('browse_nearby_gists', {
        p_latitude: latitude!,
        p_longitude: longitude!,
        p_limit: HOME_BROWSE_PAGE_SIZE,
        p_offset: pageParam,
      });
      if (error) throw error;
      return ((data ?? []) as BrowseGistRow[]).map(toPublicGist);
    },
    getNextPageParam: (lastPage, _pages, pageParam) => nextBrowseOffset(lastPage, pageParam),
  });
}

function browseGistDetailFromRpcRow(row: BrowseGistDetailRow): GistDetail {
  return gistDetailFromBrowseRow({ ...row, feel: row.feel as GistPostFeel });
}

function logBrowseGistReactionCounts(gistId: string, detail: GistDetail) {
  if (!import.meta.env.DEV) return;
  console.debug('[browse_gist] reaction counts', {
    gistId,
    like_count: detail.like_count,
    dislike_count: detail.dislike_count,
    reactionCountsReady: detail.reactionCountsReady,
    viewer_reaction: detail.viewer_reaction ?? null,
  });
}

/** Ensures Supabase client has loaded session from storage before browse_gist (JWT when signed in). */
export async function waitForSupabaseAuthReady(): Promise<void> {
  const { error } = await supabase.auth.getSession();
  if (error) throw error;
}

export async function fetchBrowseGistAtReference(gistId: string): Promise<GistDetail | null> {
  await waitForSupabaseAuthReady();
  const { latitude, longitude } = MARKET.guestBrowseReference;
  const { data, error } = await supabase.rpc('browse_gist', {
    p_gist_id: gistId,
    p_latitude: latitude,
    p_longitude: longitude,
  });
  if (error) throw error;
  const row = (data?.[0] ?? null) as BrowseGistDetailRow | null;
  if (!row) return null;
  const detail = browseGistDetailFromRpcRow(row);
  logBrowseGistReactionCounts(gistId, detail);
  return detail;
}

export function useBrowseGistAtReference(gistId: string, options?: { enabled?: boolean }) {
  const id = gistId.trim();
  const { session, isAuthHydrated } = useSession();
  const viewerUserId = session?.user.id ?? null;
  return useQuery({
    queryKey: queryKeys.browseGistReference(id, viewerUserId),
    enabled: (options?.enabled ?? true) && id.length > 0 && isAuthHydrated,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: () => fetchBrowseGistAtReference(id),
  });
}

export function useBrowseGist(
  gistId: string,
  position: Position | null,
  options?: { enabled?: boolean },
) {
  const latitude = position ? roundCoordinate(position.latitude) : null;
  const longitude = position ? roundCoordinate(position.longitude) : null;
  const id = gistId.trim();
  const { session, isAuthHydrated } = useSession();
  const viewerUserId = session?.user.id ?? null;
  const enabled =
    (options?.enabled ?? true) && id.length > 0 && position !== null && isAuthHydrated;

  return useQuery({
    queryKey: queryKeys.browseGist(id, latitude, longitude, viewerUserId),
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async (): Promise<GistDetail | null> => {
      if (!position) throw new Error('Location is required to open this gist.');
      await waitForSupabaseAuthReady();
      const { data, error } = await supabase.rpc('browse_gist', {
        p_gist_id: id,
        p_latitude: position.latitude,
        p_longitude: position.longitude,
      });
      if (error) throw error;
      const row = (data?.[0] ?? null) as BrowseGistDetailRow | null;
      if (!row) return null;
      const detail = browseGistDetailFromRpcRow(row);
      logBrowseGistReactionCounts(id, detail);
      return detail;
    },
  });
}

export function patchBrowseGistReactionCounts(
  client: QueryClient,
  gistId: string,
  patch: {
    like_count: number;
    dislike_count: number;
    viewer_reaction: GistViewerReaction | null;
  },
  position: Position | null,
  viewerUserId: string | null,
) {
  const apply = (old: GistDetail | null | undefined) => {
    if (!old || old.gist_id !== gistId) return old;
    return {
      ...old,
      like_count: patch.like_count,
      dislike_count: patch.dislike_count,
      viewer_reaction: patch.viewer_reaction,
      reactionCountsReady: true as const,
    };
  };

  client.setQueryData(queryKeys.browseGistReference(gistId, viewerUserId), apply);
  if (!position) return;
  const latitude = roundCoordinate(position.latitude);
  const longitude = roundCoordinate(position.longitude);
  client.setQueryData(queryKeys.browseGist(gistId, latitude, longitude, viewerUserId), apply);
}

export function seedBrowseGistFromFeed(
  client: QueryClient,
  gist: PublicGist,
  position: Position | null,
  viewerUserId: string | null,
) {
  const partial = gistDetailPreviewFromFeed(gist);
  client.setQueryData(queryKeys.browseGistReference(gist.gist_id, viewerUserId), partial);
  if (!position) return;
  const latitude = roundCoordinate(position.latitude);
  const longitude = roundCoordinate(position.longitude);
  client.setQueryData(queryKeys.browseGist(gist.gist_id, latitude, longitude, viewerUserId), partial);
}