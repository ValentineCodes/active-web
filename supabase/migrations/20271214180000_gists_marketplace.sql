-- Server-side gists: table, create RPC, browse feed RPCs, storage read helpers.

CREATE TYPE public.gist_post_feel AS ENUM (
  'info',
  'angry',
  'laugh',
  'love',
  'wow'
);

ALTER TYPE public.marketplace_content_subject_type ADD VALUE IF NOT EXISTS 'gist';

CREATE TABLE public.gists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  title text NOT NULL,
  body jsonb NOT NULL DEFAULT '{}'::jsonb,
  summary text NOT NULL DEFAULT '',
  feel public.gist_post_feel NOT NULL DEFAULT 'info'::public.gist_post_feel,
  location_label text NOT NULL,
  location extensions.geography (Point, 4326) NOT NULL,
  attachment_path text,
  video_path text,
  video_poster_path text,
  video_duration_ms integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gists_title_length CHECK (char_length(btrim(title)) BETWEEN 3 AND 120),
  CONSTRAINT gists_summary_length CHECK (char_length(summary) BETWEEN 0 AND 4000),
  CONSTRAINT gists_location_label_length CHECK (
    char_length(btrim(location_label)) BETWEEN 2 AND 120
  ),
  CONSTRAINT gists_video_duration_cap CHECK (
    video_duration_ms IS NULL
    OR (video_duration_ms >= 1 AND video_duration_ms <= 10000)
  )
);

CREATE INDEX gists_author_created_idx ON public.gists (author_id, created_at DESC);
CREATE INDEX gists_created_idx ON public.gists (created_at DESC);
CREATE INDEX gists_location_idx ON public.gists USING gist (location);

ALTER TABLE public.gists ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.assert_gist_published_media_path(
  p_user_id uuid,
  p_path text
) RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $$
BEGIN
  IF p_path IS NULL OR btrim(p_path) = '' THEN
    RETURN;
  END IF;
  IF split_part(p_path, '/', 1) <> p_user_id::text
     OR split_part(p_path, '/', 2) <> 'gists' THEN
    RAISE EXCEPTION 'invalid gist media path' USING errcode = '22023';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_gist_post_video_input(
  p_user_id uuid,
  p_video_path text,
  p_video_poster_path text,
  p_video_duration_ms integer
) RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $$
BEGIN
  IF p_video_path IS NULL OR btrim(p_video_path) = '' THEN
    IF p_video_poster_path IS NOT NULL OR p_video_duration_ms IS NOT NULL THEN
      RAISE EXCEPTION 'video metadata requires a video path' USING errcode = '22023';
    END IF;
    RETURN;
  END IF;

  PERFORM public.assert_gist_published_media_path(p_user_id, p_video_path);

  IF p_video_duration_ms IS NULL
     OR p_video_duration_ms < 1
     OR p_video_duration_ms > 10000 THEN
    RAISE EXCEPTION 'gist feed video must be between 1ms and 10 seconds' USING errcode = '22023';
  END IF;

  IF p_video_poster_path IS NOT NULL AND btrim(p_video_poster_path) <> '' THEN
    PERFORM public.assert_gist_published_media_path(p_user_id, p_video_poster_path);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.gist_media_is_published(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gists g
    WHERE g.attachment_path = p_name
       OR g.video_path = p_name
       OR g.video_poster_path = p_name
  );
$$;

CREATE OR REPLACE FUNCTION public.guest_can_read_marketplace_media(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.requests r
    WHERE (r.attachment_path = p_name OR r.video_path = p_name OR r.video_poster_path = p_name)
      AND r.status = 'posted'::public.request_status
      AND r.expires_at > now()
      AND r.offered_amount IS NOT NULL
      AND r.offered_amount > 0
      AND r.payment_status IN (
        'not_required'::public.payment_status,
        'locked'::public.payment_status
      )
  )
  OR EXISTS (
    SELECT 1
    FROM public.projects pr
    WHERE (pr.attachment_path = p_name OR pr.video_path = p_name OR pr.video_poster_path = p_name)
      AND pr.status = 'live'::public.project_status
      AND pr.funding_visibility = 'public'::public.project_funding_visibility
      AND pr.funding_status IN (
        'open'::public.project_funding_status,
        'target_met'::public.project_funding_status,
        'fully_funded'::public.project_funding_status
      )
  )
  OR public.gist_media_is_published(p_name);
$$;

CREATE OR REPLACE FUNCTION public.can_read_request_media(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT
    (storage.foldername(p_name))[1] = (SELECT auth.uid())::text
    OR public.request_media_visible_to_party((SELECT auth.uid()), p_name)
    OR public.project_media_visible_to_party((SELECT auth.uid()), p_name)
    OR public.gist_media_is_published(p_name)
    OR (
      coalesce((public.get_my_admin_permissions()->>'reports')::boolean, false)
      AND EXISTS (
        SELECT 1
        FROM public.service_problems sp
        WHERE p_name = ANY (sp.evidence_paths)
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.create_gist(
  p_title text,
  p_body jsonb,
  p_summary text,
  p_feel public.gist_post_feel,
  p_latitude double precision,
  p_longitude double precision,
  p_location_label text,
  p_attachment_path text DEFAULT NULL,
  p_video_path text DEFAULT NULL,
  p_video_poster_path text DEFAULT NULL,
  p_video_duration_ms integer DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_location extensions.geography := public.assert_coordinates(p_latitude, p_longitude);
  v_title text := btrim(p_title);
  v_summary text := coalesce(p_summary, '');
  v_gist_id uuid;
BEGIN
  IF char_length(v_title) < 3 OR char_length(v_title) > 120 THEN
    RAISE EXCEPTION 'title must be between 3 and 120 characters' USING errcode = '22023';
  END IF;

  IF char_length(v_summary) > 4000 THEN
    RAISE EXCEPTION 'summary is too long' USING errcode = '22023';
  END IF;

  IF p_body IS NULL OR jsonb_typeof(p_body) <> 'object' THEN
    RAISE EXCEPTION 'body must be a json object' USING errcode = '22023';
  END IF;

  IF p_attachment_path IS NOT NULL AND btrim(p_attachment_path) <> '' THEN
    PERFORM public.assert_request_media_draft_path(v_user_id, p_attachment_path);
  END IF;

  PERFORM public.assert_gist_post_video_input(
    v_user_id,
    p_video_path,
    p_video_poster_path,
    p_video_duration_ms
  );

  IF p_location_label IS NULL OR char_length(btrim(p_location_label)) < 2 THEN
    RAISE EXCEPTION 'location label is required' USING errcode = '22023';
  END IF;

  INSERT INTO public.gists (
    author_id,
    title,
    body,
    summary,
    feel,
    location_label,
    location,
    attachment_path,
    video_path,
    video_poster_path,
    video_duration_ms
  )
  VALUES (
    v_user_id,
    v_title,
    p_body,
    v_summary,
    p_feel,
    btrim(p_location_label),
    v_location,
    nullif(btrim(p_attachment_path), ''),
    nullif(btrim(p_video_path), ''),
    nullif(btrim(p_video_poster_path), ''),
    p_video_duration_ms
  )
  RETURNING id INTO v_gist_id;

  RETURN v_gist_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.browse_open_gists(
  p_limit integer DEFAULT NULL,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  gist_id uuid,
  title text,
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
  posted_at timestamp with time zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  WITH viewer AS (
    SELECT public.optional_onboarded_viewer_id() AS user_id
  )
  SELECT
    g.id,
    g.title,
    g.summary,
    g.feel,
    g.location_label,
    extensions.ST_Y(g.location::extensions.geometry),
    extensions.ST_X(g.location::extensions.geometry),
    NULL::integer,
    g.author_id,
    p.display_name,
    p.avatar_path,
    g.attachment_path,
    g.video_path,
    g.video_poster_path,
    g.video_duration_ms,
    g.created_at
  FROM viewer
  JOIN public.gists g ON TRUE
  JOIN public.profiles p ON p.id = g.author_id
  WHERE (
    viewer.user_id IS NULL
    OR NOT public.users_block_each_other(viewer.user_id, g.author_id)
  )
  ORDER BY g.created_at DESC
  LIMIT COALESCE(p_limit, 2147483647)
  OFFSET GREATEST(p_offset, 0);
$$;

CREATE OR REPLACE FUNCTION public.browse_nearby_gists(
  p_latitude double precision,
  p_longitude double precision,
  p_limit integer DEFAULT NULL,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  gist_id uuid,
  title text,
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
  posted_at timestamp with time zone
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
    g.created_at
  FROM viewer
  JOIN public.gists g ON TRUE
  JOIN public.profiles p ON p.id = g.author_id
  WHERE (
    viewer.user_id IS NULL
    OR NOT public.users_block_each_other(viewer.user_id, g.author_id)
  )
  ORDER BY extensions.ST_Distance(g.location, viewer.location) ASC, g.created_at DESC
  LIMIT COALESCE(p_limit, 2147483647)
  OFFSET GREATEST(p_offset, 0);
$$;

REVOKE ALL ON FUNCTION public.assert_gist_published_media_path(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assert_gist_published_media_path(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assert_gist_published_media_path(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.assert_gist_post_video_input(uuid, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assert_gist_post_video_input(uuid, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assert_gist_post_video_input(uuid, text, text, integer) TO service_role;

REVOKE ALL ON FUNCTION public.gist_media_is_published(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gist_media_is_published(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gist_media_is_published(text) TO anon;
GRANT EXECUTE ON FUNCTION public.gist_media_is_published(text) TO service_role;

REVOKE ALL ON FUNCTION public.create_gist(
  text,
  jsonb,
  text,
  public.gist_post_feel,
  double precision,
  double precision,
  text,
  text,
  text,
  text,
  integer
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_gist(
  text,
  jsonb,
  text,
  public.gist_post_feel,
  double precision,
  double precision,
  text,
  text,
  text,
  text,
  integer
) TO authenticated;

REVOKE ALL ON FUNCTION public.browse_open_gists(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.browse_open_gists(integer, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.browse_open_gists(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.browse_open_gists(integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.browse_nearby_gists(double precision, double precision, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.browse_nearby_gists(double precision, double precision, integer, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.browse_nearby_gists(double precision, double precision, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.browse_nearby_gists(double precision, double precision, integer, integer) TO service_role;

GRANT SELECT ON TABLE public.gists TO service_role;