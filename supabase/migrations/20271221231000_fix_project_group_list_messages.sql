-- list_request_messages: project group branch referenced gist-only deleted_at column.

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
  v_user_id uuid := auth.uid();
  v_limit integer := greatest(1, least(coalesce(p_limit, 40), 100));
BEGIN
  IF public.gist_group_conversation_is_previewable(p_conversation_id, v_user_id)
     OR public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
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

  IF v_user_id IS NULL THEN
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
      NULL::uuid,
      NULL::jsonb,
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
    NULL::uuid,
    NULL::jsonb,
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