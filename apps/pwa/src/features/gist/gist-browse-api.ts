'use client';

import { keepPreviousData, useInfiniteQuery, useQuery, type QueryClient } from '@tanstack/react-query';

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

export async function fetchBrowseGistAtReference(gistId: string): Promise<GistDetail | null> {
  const { latitude, longitude } = MARKET.guestBrowseReference;
  const { data, error } = await supabase.rpc('browse_gist', {
    p_gist_id: gistId,
    p_latitude: latitude,
    p_longitude: longitude,
  });
  if (error) throw error;
  const row = (data?.[0] ?? null) as BrowseGistDetailRow | null;
  return row ? gistDetailFromBrowseRow({ ...row, feel: row.feel as GistPostFeel }) : null;
}

export function useBrowseGistAtReference(gistId: string, options?: { enabled?: boolean }) {
  const id = gistId.trim();
  return useQuery({
    queryKey: queryKeys.browseGistReference(id),
    enabled: (options?.enabled ?? true) && id.length > 0,
    staleTime: 15_000,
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
  const enabled = (options?.enabled ?? true) && id.length > 0 && position !== null;

  return useQuery({
    queryKey: queryKeys.browseGist(id, latitude, longitude),
    enabled,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<GistDetail | null> => {
      if (!position) throw new Error('Location is required to open this gist.');
      const { data, error } = await supabase.rpc('browse_gist', {
        p_gist_id: id,
        p_latitude: position.latitude,
        p_longitude: position.longitude,
      });
      if (error) throw error;
      const row = (data?.[0] ?? null) as BrowseGistDetailRow | null;
      return row ? gistDetailFromBrowseRow({ ...row, feel: row.feel as GistPostFeel }) : null;
    },
  });
}

export function seedBrowseGistFromFeed(
  client: QueryClient,
  gist: PublicGist,
  position: Position | null,
) {
  const partial = gistDetailPreviewFromFeed(gist);
  client.setQueryData(queryKeys.browseGistReference(gist.gist_id), partial);
  if (!position) return;
  const latitude = roundCoordinate(position.latitude);
  const longitude = roundCoordinate(position.longitude);
  client.setQueryData(queryKeys.browseGist(gist.gist_id, latitude, longitude), partial);
}