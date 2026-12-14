'use client';

import type { JSONContent } from '@tiptap/core';

import type { GistPostFeel } from '@/features/gist/gist-post-feel';
import { supabase } from '@/lib/supabase/client';
import type { Database, Json } from '@/lib/supabase/database.types';

type GistFeelEnum = Database['public']['Enums']['gist_post_feel'];

export async function createGistOnServer({
  title,
  body,
  summary,
  feel,
  latitude,
  longitude,
  locationLabel,
  attachmentPath,
  videoPath,
  videoPosterPath,
  videoDurationMs,
}: {
  title: string;
  body: JSONContent;
  summary: string;
  feel: GistPostFeel;
  latitude: number;
  longitude: number;
  locationLabel: string;
  attachmentPath: string | null;
  videoPath: string | null;
  videoPosterPath: string | null;
  videoDurationMs: number | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc('create_gist', {
    p_title: title,
    p_body: body as Json,
    p_summary: summary,
    p_feel: feel as GistFeelEnum,
    p_latitude: latitude,
    p_longitude: longitude,
    p_location_label: locationLabel,
    p_attachment_path: attachmentPath,
    p_video_path: videoPath,
    p_video_poster_path: videoPosterPath,
    p_video_duration_ms: videoDurationMs,
  });
  if (error) throw error;
  if (typeof data !== 'string') {
    throw new Error('Could not create gist.');
  }
  return data;
}