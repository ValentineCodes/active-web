-- Per-user gist reactions with aggregate counts on public.gists.

CREATE TYPE public.gist_viewer_reaction AS ENUM ('like', 'dislike');

CREATE TABLE public.gist_reactions (
  gist_id uuid NOT NULL REFERENCES public.gists (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  reaction public.gist_viewer_reaction NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (gist_id, user_id)
);

CREATE INDEX gist_reactions_user_idx ON public.gist_reactions (user_id, created_at DESC);

ALTER TABLE public.gist_reactions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.gist_reactions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.gist_reactions TO service_role;

CREATE OR REPLACE FUNCTION public.set_gist_viewer_reaction(
  p_gist_id uuid,
  p_pressed public.gist_viewer_reaction
)
RETURNS TABLE (
  viewer_reaction public.gist_viewer_reaction,
  like_count integer,
  dislike_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_current public.gist_viewer_reaction;
  v_like integer;
  v_dislike integer;
BEGIN
  IF p_gist_id IS NULL THEN
    RAISE EXCEPTION 'gist not found' USING errcode = 'P0002';
  END IF;

  PERFORM 1
  FROM public.gists g
  WHERE g.id = p_gist_id
    AND NOT public.users_block_each_other(v_user_id, g.author_id)
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'gist not found' USING errcode = 'P0002';
  END IF;

  SELECT gr.reaction
  INTO v_current
  FROM public.gist_reactions gr
  WHERE gr.gist_id = p_gist_id
    AND gr.user_id = v_user_id
  FOR UPDATE;

  IF v_current IS NOT NULL AND v_current = p_pressed THEN
    DELETE FROM public.gist_reactions gr
    WHERE gr.gist_id = p_gist_id
      AND gr.user_id = v_user_id;

    IF p_pressed = 'like'::public.gist_viewer_reaction THEN
      UPDATE public.gists g
      SET like_count = GREATEST(g.like_count - 1, 0)
      WHERE g.id = p_gist_id;
    ELSE
      UPDATE public.gists g
      SET dislike_count = GREATEST(g.dislike_count - 1, 0)
      WHERE g.id = p_gist_id;
    END IF;

    v_current := NULL;
  ELSIF v_current IS NOT NULL THEN
    UPDATE public.gist_reactions gr
    SET reaction = p_pressed
    WHERE gr.gist_id = p_gist_id
      AND gr.user_id = v_user_id;

    IF v_current = 'like'::public.gist_viewer_reaction THEN
      UPDATE public.gists g
      SET
        like_count = GREATEST(g.like_count - 1, 0),
        dislike_count = g.dislike_count + 1
      WHERE g.id = p_gist_id;
    ELSE
      UPDATE public.gists g
      SET
        dislike_count = GREATEST(g.dislike_count - 1, 0),
        like_count = g.like_count + 1
      WHERE g.id = p_gist_id;
    END IF;

    v_current := p_pressed;
  ELSE
    INSERT INTO public.gist_reactions (gist_id, user_id, reaction)
    VALUES (p_gist_id, v_user_id, p_pressed);

    IF p_pressed = 'like'::public.gist_viewer_reaction THEN
      UPDATE public.gists g
      SET like_count = g.like_count + 1
      WHERE g.id = p_gist_id;
    ELSE
      UPDATE public.gists g
      SET dislike_count = g.dislike_count + 1
      WHERE g.id = p_gist_id;
    END IF;

    v_current := p_pressed;
  END IF;

  SELECT g.like_count, g.dislike_count
  INTO v_like, v_dislike
  FROM public.gists g
  WHERE g.id = p_gist_id;

  RETURN QUERY
  SELECT v_current, v_like, v_dislike;
END;
$$;

REVOKE ALL ON FUNCTION public.set_gist_viewer_reaction(uuid, public.gist_viewer_reaction) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_gist_viewer_reaction(uuid, public.gist_viewer_reaction) TO authenticated;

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
  dislike_count integer,
  viewer_reaction public.gist_viewer_reaction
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
    g.dislike_count,
    gr.reaction
  FROM viewer
  JOIN public.gists g ON g.id = p_gist_id
  JOIN public.profiles p ON p.id = g.author_id
  LEFT JOIN public.gist_reactions gr
    ON gr.gist_id = g.id
    AND gr.user_id = viewer.user_id
  WHERE (
    viewer.user_id IS NULL
    OR NOT public.users_block_each_other(viewer.user_id, g.author_id)
  );
$$;

REVOKE ALL ON FUNCTION public.browse_gist(uuid, double precision, double precision) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.browse_gist(uuid, double precision, double precision) TO anon;
GRANT EXECUTE ON FUNCTION public.browse_gist(uuid, double precision, double precision) TO authenticated;
GRANT EXECUTE ON FUNCTION public.browse_gist(uuid, double precision, double precision) TO service_role;