-- Gist comments (one-level replies), per-comment reactions, and browse APIs.

CREATE TABLE public.gist_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gist_id uuid NOT NULL REFERENCES public.gists (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  parent_comment_id uuid REFERENCES public.gist_comments (id) ON DELETE CASCADE,
  body text NOT NULL,
  like_count integer NOT NULL DEFAULT 0,
  dislike_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gist_comments_body_length CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  CONSTRAINT gist_comments_like_count_non_negative CHECK (like_count >= 0),
  CONSTRAINT gist_comments_dislike_count_non_negative CHECK (dislike_count >= 0)
);

CREATE INDEX gist_comments_gist_top_created_idx
  ON public.gist_comments (gist_id, created_at DESC)
  WHERE parent_comment_id IS NULL;

CREATE INDEX gist_comments_parent_created_idx
  ON public.gist_comments (parent_comment_id, created_at ASC)
  WHERE parent_comment_id IS NOT NULL;

CREATE INDEX gist_comments_user_created_idx ON public.gist_comments (user_id, created_at DESC);

ALTER TABLE public.gist_comments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.gist_comments FROM PUBLIC, anon;
GRANT SELECT, INSERT ON TABLE public.gist_comments TO authenticated;
GRANT ALL ON TABLE public.gist_comments TO service_role;

CREATE POLICY gist_comments_select_authenticated
  ON public.gist_comments
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY gist_comments_insert_own
  ON public.gist_comments
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE TABLE public.gist_comment_reactions (
  comment_id uuid NOT NULL REFERENCES public.gist_comments (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  reaction public.gist_viewer_reaction NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);

CREATE INDEX gist_comment_reactions_user_idx
  ON public.gist_comment_reactions (user_id, created_at DESC);

ALTER TABLE public.gist_comment_reactions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.gist_comment_reactions FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.gist_comment_reactions TO service_role;

CREATE OR REPLACE FUNCTION public.create_gist_comment(
  p_gist_id uuid,
  p_body text,
  p_parent_comment_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_body text := btrim(p_body);
  v_parent public.gist_comments%ROWTYPE;
  v_comment_id uuid;
BEGIN
  IF p_gist_id IS NULL OR v_body = '' OR char_length(v_body) > 2000 THEN
    RAISE EXCEPTION 'invalid comment' USING errcode = '22023';
  END IF;

  PERFORM 1
  FROM public.gists g
  WHERE g.id = p_gist_id
    AND NOT public.users_block_each_other(v_user_id, g.author_id)
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'gist not found' USING errcode = 'P0002';
  END IF;

  IF p_parent_comment_id IS NOT NULL THEN
    SELECT *
    INTO v_parent
    FROM public.gist_comments c
    WHERE c.id = p_parent_comment_id
      AND c.gist_id = p_gist_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'parent comment not found' USING errcode = 'P0002';
    END IF;

    IF v_parent.parent_comment_id IS NOT NULL THEN
      RAISE EXCEPTION 'replies are limited to one level' USING errcode = '22023';
    END IF;
  END IF;

  INSERT INTO public.gist_comments (
    gist_id,
    user_id,
    parent_comment_id,
    body
  )
  VALUES (
    p_gist_id,
    v_user_id,
    p_parent_comment_id,
    v_body
  )
  RETURNING id INTO v_comment_id;

  RETURN v_comment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_gist_comment(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_gist_comment(uuid, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_gist_comment_viewer_reaction(
  p_comment_id uuid,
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
  IF p_comment_id IS NULL THEN
    RAISE EXCEPTION 'comment not found' USING errcode = 'P0002';
  END IF;

  PERFORM 1
  FROM public.gist_comments c
  JOIN public.gists g ON g.id = c.gist_id
  WHERE c.id = p_comment_id
    AND NOT public.users_block_each_other(v_user_id, g.author_id)
  FOR UPDATE OF c;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'comment not found' USING errcode = 'P0002';
  END IF;

  SELECT gcr.reaction
  INTO v_current
  FROM public.gist_comment_reactions gcr
  WHERE gcr.comment_id = p_comment_id
    AND gcr.user_id = v_user_id
  FOR UPDATE;

  IF v_current IS NOT NULL AND v_current = p_pressed THEN
    DELETE FROM public.gist_comment_reactions gcr
    WHERE gcr.comment_id = p_comment_id
      AND gcr.user_id = v_user_id;

    IF p_pressed = 'like'::public.gist_viewer_reaction THEN
      UPDATE public.gist_comments c
      SET like_count = GREATEST(c.like_count - 1, 0), updated_at = now()
      WHERE c.id = p_comment_id;
    ELSE
      UPDATE public.gist_comments c
      SET dislike_count = GREATEST(c.dislike_count - 1, 0), updated_at = now()
      WHERE c.id = p_comment_id;
    END IF;

    v_current := NULL;
  ELSIF v_current IS NOT NULL THEN
    UPDATE public.gist_comment_reactions gcr
    SET reaction = p_pressed
    WHERE gcr.comment_id = p_comment_id
      AND gcr.user_id = v_user_id;

    IF v_current = 'like'::public.gist_viewer_reaction THEN
      UPDATE public.gist_comments c
      SET
        like_count = GREATEST(c.like_count - 1, 0),
        dislike_count = c.dislike_count + 1,
        updated_at = now()
      WHERE c.id = p_comment_id;
    ELSE
      UPDATE public.gist_comments c
      SET
        dislike_count = GREATEST(c.dislike_count - 1, 0),
        like_count = c.like_count + 1,
        updated_at = now()
      WHERE c.id = p_comment_id;
    END IF;

    v_current := p_pressed;
  ELSE
    INSERT INTO public.gist_comment_reactions (comment_id, user_id, reaction)
    VALUES (p_comment_id, v_user_id, p_pressed);

    IF p_pressed = 'like'::public.gist_viewer_reaction THEN
      UPDATE public.gist_comments c
      SET like_count = c.like_count + 1, updated_at = now()
      WHERE c.id = p_comment_id;
    ELSE
      UPDATE public.gist_comments c
      SET dislike_count = c.dislike_count + 1, updated_at = now()
      WHERE c.id = p_comment_id;
    END IF;

    v_current := p_pressed;
  END IF;

  SELECT c.like_count, c.dislike_count
  INTO v_like, v_dislike
  FROM public.gist_comments c
  WHERE c.id = p_comment_id;

  RETURN QUERY
  SELECT v_current, v_like, v_dislike;
END;
$$;

REVOKE ALL ON FUNCTION public.set_gist_comment_viewer_reaction(uuid, public.gist_viewer_reaction) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_gist_comment_viewer_reaction(uuid, public.gist_viewer_reaction) TO authenticated;

CREATE OR REPLACE FUNCTION public.browse_gist_comments(
  p_gist_id uuid,
  p_cursor timestamptz DEFAULT NULL,
  p_limit integer DEFAULT 20
)
RETURNS TABLE (
  comment_id uuid,
  gist_id uuid,
  parent_comment_id uuid,
  user_id uuid,
  author_display_name text,
  author_avatar_path text,
  body text,
  like_count integer,
  dislike_count integer,
  viewer_reaction public.gist_viewer_reaction,
  created_at timestamptz,
  replies jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  WITH viewer AS (
    SELECT public.optional_onboarded_viewer_id() AS user_id
  ),
  gist_ok AS (
    SELECT g.id
    FROM public.gists g
    CROSS JOIN viewer
    WHERE g.id = p_gist_id
      AND (
        viewer.user_id IS NULL
        OR NOT public.users_block_each_other(viewer.user_id, g.author_id)
      )
  ),
  page AS (
    SELECT c.*
    FROM public.gist_comments c
    JOIN gist_ok ON gist_ok.id = c.gist_id
    WHERE c.parent_comment_id IS NULL
      AND (p_cursor IS NULL OR c.created_at < p_cursor)
    ORDER BY c.created_at DESC
    LIMIT GREATEST(LEAST(COALESCE(p_limit, 20), 50), 1)
  )
  SELECT
    c.id,
    c.gist_id,
    c.parent_comment_id,
    c.user_id,
    p.display_name,
    p.avatar_path,
    c.body,
    c.like_count,
    c.dislike_count,
    gcr.reaction,
    c.created_at,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'comment_id', r.id,
            'gist_id', r.gist_id,
            'parent_comment_id', r.parent_comment_id,
            'user_id', r.user_id,
            'author_display_name', rp.display_name,
            'author_avatar_path', rp.avatar_path,
            'body', r.body,
            'like_count', r.like_count,
            'dislike_count', r.dislike_count,
            'viewer_reaction', rgr.reaction,
            'created_at', r.created_at
          )
          ORDER BY r.created_at ASC
        )
        FROM public.gist_comments r
        JOIN public.profiles rp ON rp.id = r.user_id
        LEFT JOIN public.gist_comment_reactions rgr
          ON rgr.comment_id = r.id
          AND rgr.user_id = viewer.user_id
        WHERE r.parent_comment_id = c.id
      ),
      '[]'::jsonb
    )
  FROM page c
  CROSS JOIN viewer
  JOIN public.profiles p ON p.id = c.user_id
  LEFT JOIN public.gist_comment_reactions gcr
    ON gcr.comment_id = c.id
    AND gcr.user_id = viewer.user_id
  ORDER BY c.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.browse_gist_comments(uuid, timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.browse_gist_comments(uuid, timestamptz, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.browse_gist_comments(uuid, timestamptz, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.browse_gist_comments(uuid, timestamptz, integer) TO service_role;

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
  viewer_reaction public.gist_viewer_reaction,
  comment_count integer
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
    gr.reaction,
    COALESCE((
      SELECT count(*)::integer
      FROM public.gist_comments gc
      WHERE gc.gist_id = g.id
    ), 0)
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