-- Production readiness scaling: reaction Realtime scope, list aggregates, batch hydrate, feed RPC, rate limits.

-- 1) Denormalize conversation_id for scoped Realtime filters
ALTER TABLE public.gist_group_message_emoji_reactions
  ADD COLUMN IF NOT EXISTS conversation_id uuid;

UPDATE public.gist_group_message_emoji_reactions r
SET conversation_id = m.conversation_id
FROM public.gist_group_messages m
WHERE m.id = r.message_id
  AND r.conversation_id IS DISTINCT FROM m.conversation_id;

ALTER TABLE public.gist_group_message_emoji_reactions
  ALTER COLUMN conversation_id SET NOT NULL;

ALTER TABLE public.gist_group_message_emoji_reactions
  ADD CONSTRAINT gist_group_message_emoji_reactions_conversation_id_fkey
  FOREIGN KEY (conversation_id) REFERENCES public.gist_group_conversations (id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS gist_group_message_emoji_reactions_conversation_idx
  ON public.gist_group_message_emoji_reactions (conversation_id);

ALTER TABLE public.gist_group_message_emoji_reactions REPLICA IDENTITY FULL;

-- 2) Rate limit + conversation_id on upsert
CREATE OR REPLACE FUNCTION public.set_gist_group_message_emoji_reaction(
  p_message_id uuid,
  p_emoji text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_conversation_id uuid;
  v_emoji text := btrim(p_emoji);
  v_cutoff timestamptz;
  v_recent_count integer;
BEGIN
  IF v_emoji = '' OR char_length(v_emoji) > 32 THEN
    RAISE EXCEPTION 'invalid emoji' USING errcode = '22023';
  END IF;

  SELECT count(*)::integer INTO v_recent_count
  FROM public.gist_group_message_emoji_reactions r
  WHERE r.user_id = v_user_id
    AND r.created_at > now() - interval '10 seconds';

  IF v_recent_count >= 40 THEN
    RAISE EXCEPTION 'reaction rate limit exceeded' USING errcode = '22023';
  END IF;

  SELECT m.conversation_id INTO v_conversation_id
  FROM public.gist_group_messages m
  WHERE m.id = p_message_id
    AND m.deleted_at IS NULL;

  IF NOT public.gist_group_active_member(v_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
  END IF;

  v_cutoff := public.gist_group_viewer_message_cutoff_at(v_conversation_id, v_user_id);
  IF v_cutoff IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.gist_group_messages m
    WHERE m.id = p_message_id AND m.created_at > v_cutoff
  ) THEN
    RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
  END IF;

  DELETE FROM public.gist_group_message_emoji_reactions r
  WHERE r.message_id = p_message_id
    AND r.user_id = v_user_id
    AND r.emoji = v_emoji;

  IF FOUND THEN
    RETURN;
  END IF;

  INSERT INTO public.gist_group_message_emoji_reactions (message_id, user_id, emoji, conversation_id)
  VALUES (p_message_id, v_user_id, v_emoji, v_conversation_id)
  ON CONFLICT (message_id, user_id) DO UPDATE
    SET emoji = EXCLUDED.emoji,
        conversation_id = EXCLUDED.conversation_id,
        created_at = now();
END;
$$;

-- 3) Batch hydrate
CREATE OR REPLACE FUNCTION public.get_request_messages_for_viewer(p_message_ids uuid[])
RETURNS TABLE(
  message_id uuid,
  sender_id uuid,
  sender_display_name text,
  message_type public.conversation_message_type,
  body text,
  metadata jsonb,
  attachments jsonb,
  created_at timestamptz,
  read_at timestamptz,
  reply_to_message_id uuid,
  quote_snapshot jsonb,
  reactions jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT g.*
  FROM unnest(coalesce(p_message_ids, ARRAY[]::uuid[])) AS mid (message_id)
  CROSS JOIN LATERAL public.get_request_message_for_viewer(mid.message_id) g;
$$;

REVOKE ALL ON FUNCTION public.get_request_messages_for_viewer(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_request_messages_for_viewer(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_request_messages_for_viewer(uuid[]) TO service_role;

-- 4) list_request_messages: aggregate reactions in one pass for gist pages
CREATE OR REPLACE FUNCTION public.list_request_messages(
  p_conversation_id uuid,
  p_limit integer DEFAULT 40,
  p_before timestamptz DEFAULT NULL
)
RETURNS TABLE(
  message_id uuid,
  sender_id uuid,
  sender_display_name text,
  sender_avatar_path text,
  message_type public.conversation_message_type,
  body text,
  metadata jsonb,
  attachments jsonb,
  created_at timestamptz,
  read_at timestamptz,
  reply_to_message_id uuid,
  quote_snapshot jsonb,
  reactions jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_limit integer := greatest(1, least(coalesce(p_limit, 40), 100));
BEGIN
  IF public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RETURN QUERY
    WITH page AS (
      SELECT
        m.id,
        m.sender_id,
        m.message_type,
        CASE WHEN m.deleted_at IS NOT NULL THEN '' ELSE m.body END AS body,
        coalesce(m.metadata, '{}'::jsonb) AS metadata,
        m.created_at,
        m.read_at,
        m.reply_to_message_id,
        m.quote_snapshot
      FROM public.gist_group_messages m
      WHERE m.conversation_id = p_conversation_id
        AND (p_before IS NULL OR m.created_at < p_before)
        AND public.gist_group_message_visible_to_viewer(m.id, m.created_at, p_conversation_id, v_user_id)
      ORDER BY m.created_at DESC
      LIMIT v_limit
    ),
    reaction_agg AS (
      SELECT
        r.message_id,
        coalesce(
          jsonb_agg(
            jsonb_build_object(
              'user_id', r.user_id,
              'reaction', r.emoji,
              'emoji', r.emoji,
              'created_at', r.created_at
            )
            ORDER BY r.created_at, r.emoji
          ),
          '[]'::jsonb
        ) AS reactions
      FROM public.gist_group_message_emoji_reactions r
      WHERE r.message_id IN (SELECT page.id FROM page)
      GROUP BY r.message_id
    )
    SELECT
      page.id,
      page.sender_id,
      nullif(btrim(prof.display_name), ''),
      prof.avatar_path,
      page.message_type,
      page.body,
      page.metadata,
      public.gist_group_message_attachments_for_row(page.id),
      page.created_at,
      page.read_at,
      page.reply_to_message_id,
      page.quote_snapshot,
      coalesce(reaction_agg.reactions, '[]'::jsonb)
    FROM page
    JOIN public.profiles prof ON prof.id = page.sender_id
    LEFT JOIN reaction_agg ON reaction_agg.message_id = page.id
    ORDER BY page.created_at DESC;
    RETURN;
  END IF;

  IF public.project_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RETURN QUERY
    SELECT
      m.id,
      m.sender_id,
      nullif(btrim(prof.display_name), ''),
      prof.avatar_path,
      m.message_type,
      m.body,
      coalesce(m.metadata, '{}'::jsonb),
      public.project_group_message_attachments_for_row(m.id),
      m.created_at,
      m.read_at,
      NULL::uuid,
      NULL::jsonb,
      '[]'::jsonb
    FROM public.project_group_messages m
    JOIN public.profiles prof ON prof.id = m.sender_id
    WHERE m.conversation_id = p_conversation_id
      AND (p_before IS NULL OR m.created_at < p_before)
      AND (
        m.sender_id = v_user_id
        OR NOT (
          coalesce(m.metadata->>'draft_submission', '') = 'true'
          AND NOT (m.metadata ? 'submission_id')
        )
      )
    ORDER BY m.created_at DESC
    LIMIT v_limit;
    RETURN;
  END IF;

  IF public.project_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RETURN QUERY
    SELECT
      m.id,
      m.sender_id,
      nullif(btrim(prof.display_name), ''),
      prof.avatar_path,
      m.message_type,
      m.body,
      coalesce(m.metadata, '{}'::jsonb),
      '[]'::jsonb,
      m.created_at,
      m.read_at,
      m.reply_to_message_id,
      m.quote_snapshot,
      '[]'::jsonb
    FROM public.project_messages m
    JOIN public.profiles prof ON prof.id = m.sender_id
    WHERE m.conversation_id = p_conversation_id
      AND (p_before IS NULL OR m.created_at < p_before)
    ORDER BY m.created_at DESC
    LIMIT v_limit;
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    m.id,
    m.sender_id,
    nullif(btrim(prof.display_name), ''),
    prof.avatar_path,
    m.message_type,
    m.body,
    m.metadata,
    public.request_message_attachments_for_row(m.id),
    m.created_at,
    m.read_at,
    m.reply_to_message_id,
    m.quote_snapshot,
    '[]'::jsonb
  FROM public.request_conversations c
  JOIN public.request_messages m ON m.conversation_id = c.id
  JOIN public.profiles prof ON prof.id = m.sender_id
  WHERE c.id = p_conversation_id
    AND public.request_conversation_is_accessible(c.id, v_user_id)
    AND (p_before IS NULL OR m.created_at < p_before)
  ORDER BY m.created_at DESC
  LIMIT v_limit;
END;
$$;

-- 5) Unified home browse feed (reuses browse RPC bodies; cursor pagination)
CREATE OR REPLACE FUNCTION public.browse_home_feed(
  p_sort text DEFAULT 'latest',
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_limit integer DEFAULT 10,
  p_cursor_posted_at timestamptz DEFAULT NULL,
  p_cursor_kind text DEFAULT NULL,
  p_cursor_id uuid DEFAULT NULL,
  p_cursor_distance_m integer DEFAULT NULL,
  p_include_requests boolean DEFAULT true,
  p_include_projects boolean DEFAULT true,
  p_include_gists boolean DEFAULT true,
  p_service_labels text[] DEFAULT NULL
)
RETURNS TABLE(
  feed_kind text,
  entity_id uuid,
  posted_at timestamptz,
  distance_m integer,
  payload jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_limit integer := greatest(1, least(coalesce(p_limit, 10), 50));
  v_sort text := lower(coalesce(p_sort, 'latest'));
BEGIN
  IF v_sort NOT IN ('latest', 'nearest') THEN
    RAISE EXCEPTION 'invalid sort' USING errcode = '22023';
  END IF;

  IF v_sort = 'nearest' AND (p_latitude IS NULL OR p_longitude IS NULL) THEN
    RAISE EXCEPTION 'coordinates required for nearest sort' USING errcode = '22023';
  END IF;

  RETURN QUERY
  WITH
  request_rows AS (
    SELECT
      'request'::text AS feed_kind,
      b.request_id AS entity_id,
      b.posted_at,
      b.distance_m,
      to_jsonb(b.*) AS payload
    FROM (
      SELECT *
      FROM public.browse_nearby_requests(
        p_latitude,
        p_longitude,
        1000,
        0,
        p_service_labels
      )
      WHERE v_sort = 'nearest' AND p_include_requests
      UNION ALL
      SELECT *
      FROM public.browse_open_requests(1000, 0, p_service_labels)
      WHERE v_sort = 'latest' AND p_include_requests
    ) b
  ),
  project_rows AS (
    SELECT
      'project'::text AS feed_kind,
      pr.project_id AS entity_id,
      pr.posted_at,
      NULL::integer AS distance_m,
      to_jsonb(pr.*) AS payload
    FROM public.browse_open_projects(1000, 0) pr
    WHERE p_include_projects
  ),
  gist_rows AS (
    SELECT
      'gist'::text AS feed_kind,
      g.gist_id AS entity_id,
      g.posted_at,
      g.distance_m,
      to_jsonb(g.*) AS payload
    FROM (
      SELECT *
      FROM public.browse_nearby_gists(p_latitude, p_longitude, 1000, 0)
      WHERE v_sort = 'nearest' AND p_include_gists
      UNION ALL
      SELECT *
      FROM public.browse_open_gists(1000, 0)
      WHERE v_sort = 'latest' AND p_include_gists
    ) g
  ),
  combined AS (
    SELECT * FROM request_rows
    UNION ALL
    SELECT * FROM project_rows
    UNION ALL
    SELECT * FROM gist_rows
  ),
  filtered AS (
    SELECT c.*
    FROM combined c
    WHERE
      p_cursor_posted_at IS NULL
      OR p_cursor_id IS NULL
      OR p_cursor_kind IS NULL
      OR (
        v_sort = 'latest'
        AND (c.posted_at, c.feed_kind, c.entity_id) < (p_cursor_posted_at, p_cursor_kind, p_cursor_id)
      )
      OR (
        v_sort = 'nearest'
        AND (
          coalesce(c.distance_m, 2147483647),
          c.posted_at,
          c.feed_kind,
          c.entity_id
        ) > (
          coalesce(p_cursor_distance_m, 2147483647),
          p_cursor_posted_at,
          p_cursor_kind,
          p_cursor_id
        )
      )
  )
  SELECT f.feed_kind, f.entity_id, f.posted_at, f.distance_m, f.payload
  FROM filtered f
  ORDER BY
    CASE WHEN v_sort = 'nearest' THEN coalesce(f.distance_m, 2147483647) END ASC NULLS LAST,
    f.posted_at DESC,
    f.feed_kind,
    f.entity_id
  LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.browse_home_feed(
  text,
  double precision,
  double precision,
  integer,
  timestamptz,
  text,
  uuid,
  integer,
  boolean,
  boolean,
  boolean,
  text[]
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.browse_home_feed(
  text,
  double precision,
  double precision,
  integer,
  timestamptz,
  text,
  uuid,
  integer,
  boolean,
  boolean,
  boolean,
  text[]
) TO anon;
GRANT EXECUTE ON FUNCTION public.browse_home_feed(
  text,
  double precision,
  double precision,
  integer,
  timestamptz,
  text,
  uuid,
  integer,
  boolean,
  boolean,
  boolean,
  text[]
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.browse_home_feed(
  text,
  double precision,
  double precision,
  integer,
  timestamptz,
  text,
  uuid,
  integer,
  boolean,
  boolean,
  boolean,
  text[]
) TO service_role;