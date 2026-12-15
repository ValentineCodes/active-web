-- One pinned top-level comment per gist; hide gist-owner-like badge from the owner viewer.

WITH ranked_pins AS (
  SELECT
    c.id,
    row_number() OVER (PARTITION BY c.gist_id ORDER BY c.pinned_at DESC NULLS LAST, c.id) AS rn
  FROM public.gist_comments c
  WHERE c.parent_comment_id IS NULL
    AND c.pinned_at IS NOT NULL
)
UPDATE public.gist_comments c
SET pinned_at = NULL,
    updated_at = now()
FROM ranked_pins rp
WHERE c.id = rp.id
  AND rp.rn > 1;

CREATE UNIQUE INDEX gist_comments_one_pinned_per_gist_idx
  ON public.gist_comments (gist_id)
  WHERE parent_comment_id IS NULL AND pinned_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.set_gist_comment_pinned(
  p_gist_id uuid,
  p_comment_id uuid,
  p_pinned boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_gist_author_id uuid;
  v_comment public.gist_comments%ROWTYPE;
BEGIN
  IF p_gist_id IS NULL OR p_comment_id IS NULL THEN
    RAISE EXCEPTION 'comment not found' USING errcode = 'P0002';
  END IF;

  SELECT g.author_id
  INTO v_gist_author_id
  FROM public.gists g
  WHERE g.id = p_gist_id
    AND NOT public.users_block_each_other(v_user_id, g.author_id)
  FOR UPDATE;

  IF NOT FOUND OR v_gist_author_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'forbidden' USING errcode = '42501';
  END IF;

  SELECT *
  INTO v_comment
  FROM public.gist_comments c
  WHERE c.id = p_comment_id
    AND c.gist_id = p_gist_id
    AND c.parent_comment_id IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'comment not found' USING errcode = 'P0002';
  END IF;

  IF p_pinned THEN
    UPDATE public.gist_comments c
    SET pinned_at = NULL,
        updated_at = now()
    WHERE c.gist_id = p_gist_id
      AND c.parent_comment_id IS NULL
      AND c.pinned_at IS NOT NULL
      AND c.id IS DISTINCT FROM p_comment_id;
  END IF;

  UPDATE public.gist_comments c
  SET pinned_at = CASE WHEN p_pinned THEN now() ELSE NULL END,
      updated_at = now()
  WHERE c.id = p_comment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_gist_comment_pinned(uuid, uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_gist_comment_pinned(uuid, uuid, boolean) TO authenticated;

DROP FUNCTION IF EXISTS public.browse_gist_comments(uuid, timestamptz, integer);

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
  pinned_at timestamptz,
  gist_owner_display_name text,
  gist_owner_liked boolean,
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
    SELECT g.id, g.author_id, gp.display_name AS owner_display_name
    FROM public.gists g
    JOIN public.profiles gp ON gp.id = g.author_id
    CROSS JOIN viewer
    WHERE g.id = p_gist_id
      AND (
        viewer.user_id IS NULL
        OR NOT public.users_block_each_other(viewer.user_id, g.author_id)
      )
  ),
  pinned AS (
    SELECT c.*
    FROM public.gist_comments c
    JOIN gist_ok ON gist_ok.id = c.gist_id
    WHERE c.parent_comment_id IS NULL
      AND c.pinned_at IS NOT NULL
      AND p_cursor IS NULL
    ORDER BY c.pinned_at DESC
    LIMIT 1
  ),
  unpinned AS (
    SELECT c.*
    FROM public.gist_comments c
    JOIN gist_ok ON gist_ok.id = c.gist_id
    WHERE c.parent_comment_id IS NULL
      AND c.pinned_at IS NULL
      AND (p_cursor IS NULL OR c.created_at < p_cursor)
    ORDER BY c.created_at DESC
    LIMIT GREATEST(LEAST(COALESCE(p_limit, 20), 50), 1)
  ),
  page AS (
    SELECT * FROM pinned
    UNION ALL
    SELECT * FROM unpinned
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
    c.pinned_at,
    gist_ok.owner_display_name,
    (
      viewer.user_id IS NULL
      OR viewer.user_id IS DISTINCT FROM gist_ok.author_id
    )
    AND EXISTS (
      SELECT 1
      FROM public.gist_comment_reactions gor
      WHERE gor.comment_id = c.id
        AND gor.user_id = gist_ok.author_id
        AND gor.reaction = 'like'::public.gist_viewer_reaction
        AND c.user_id IS DISTINCT FROM gist_ok.author_id
    ),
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
            'created_at', r.created_at,
            'pinned_at', NULL,
            'gist_owner_display_name', gist_ok.owner_display_name,
            'gist_owner_liked', (
              viewer.user_id IS NULL
              OR viewer.user_id IS DISTINCT FROM gist_ok.author_id
            )
            AND EXISTS (
              SELECT 1
              FROM public.gist_comment_reactions rgor
              WHERE rgor.comment_id = r.id
                AND rgor.user_id = gist_ok.author_id
                AND rgor.reaction = 'like'::public.gist_viewer_reaction
                AND r.user_id IS DISTINCT FROM gist_ok.author_id
            )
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
  CROSS JOIN gist_ok
  JOIN public.profiles p ON p.id = c.user_id
  LEFT JOIN public.gist_comment_reactions gcr
    ON gcr.comment_id = c.id
    AND gcr.user_id = viewer.user_id
  ORDER BY (c.pinned_at IS NOT NULL) DESC, COALESCE(c.pinned_at, c.created_at) DESC;
$$;

REVOKE ALL ON FUNCTION public.browse_gist_comments(uuid, timestamptz, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.browse_gist_comments(uuid, timestamptz, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.browse_gist_comments(uuid, timestamptz, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.browse_gist_comments(uuid, timestamptz, integer) TO service_role;