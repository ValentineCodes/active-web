import type { GistPostFeel } from '@/features/gist/gist-post-feel';
import { formatCoarseLocationLabel, formatProximityHome } from '@/lib/format';

/** Feed/public gist — no deadlines (unlike requests). */
export type PublicGist = {
  gist_id: string;
  author_id: string;
  author_display_name: string | null;
  author_avatar_path: string | null;
  title: string;
  summary: string;
  feel: GistPostFeel;
  location_label: string;
  latitude: number;
  longitude: number;
  posted_at: string;
  attachment_path: string | null;
  video_path: string | null;
  video_poster_path: string | null;
  video_duration_ms: number | null;
  distance_m: number | null;
};

export function proximityLabelForGist(gist: PublicGist, isOwnGist: boolean): string {
  if (isOwnGist) return 'Your gist';
  if (gist.distance_m != null) return formatProximityHome(gist.distance_m);
  return formatCoarseLocationLabel(gist.location_label ?? 'Nearby');
}