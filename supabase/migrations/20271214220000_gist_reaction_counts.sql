-- Aggregate like/dislike counts on gists (reaction rows/API can update these later).

ALTER TABLE public.gists
  ADD COLUMN IF NOT EXISTS like_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS dislike_count integer NOT NULL DEFAULT 0;

ALTER TABLE public.gists
  ADD CONSTRAINT gists_like_count_non_negative CHECK (like_count >= 0),
  ADD CONSTRAINT gists_dislike_count_non_negative CHECK (dislike_count >= 0);

DROP FUNCTION IF EXISTS public.browse_gist(uuid, double precision, double precision);

CREATE OR REPLACE FUNCTION public.browse_gist(
  p_gist_id uuid,
  p_latitude double precision,
  p_longitude double precision
)
RETURNS TABLE(
  gist_id uuid,
  title text,
  body jsonb,
  summary text,
  feel public.gist_post_feel,
  location_label text,
  latitude double precision,
  longitude double precision,
  distance_m integer,
  author_id uuid,
  author_display_name text,
  author_avatar_path text,
  attachment_path text,
  video_path text,
  video_poster_path text,
  video_duration_ms integer,
  posted_at timestamp with time zone,
  like_count integer,
  dislike_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  WITH viewer AS (
    SELECT
      public.optional_onboarded_viewer_id() AS user_id,
      public.assert_coordinates(p_latitude, p_longitude) AS location
  )
  SELECT
    g.id,
    g.title,
    g.body,
    g.summary,
    g.feel,
    g.location_label,
    extensions.ST_Y(g.location::extensions.geometry),
    extensions.ST_X(g.location::extensions.geometry),
    public.bucket_distance_m(extensions.ST_Distance(g.location, viewer.location)),
    g.author_id,
    p.display_name,
    p.avatar_path,
    g.attachment_path,
    g.video_path,
    g.video_poster_path,
    g.video_duration_ms,
    g.created_at,
    g.like_count,
    g.dislike_count
  FROM viewer
  JOIN public.gists g ON g.id = p_gist_id
  JOIN public.profiles p ON p.id = g.author_id
  WHERE (
    viewer.user_id IS NULL
    OR NOT public.users_block_each_other(viewer.user_id, g.author_id)
  );
$$;

REVOKE ALL ON FUNCTION public.browse_gist(uuid, double precision, double precision) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.browse_gist(uuid, double precision, double precision) TO anon;
GRANT EXECUTE ON FUNCTION public.browse_gist(uuid, double precision, double precision) TO authenticated;
GRANT EXECUTE ON FUNCTION public.browse_gist(uuid, double precision, double precision) TO service_role;