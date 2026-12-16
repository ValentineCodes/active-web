-- Expose sender avatar on group (and all) message rows for thread UI.

DROP FUNCTION IF EXISTS public.list_request_messages(uuid, integer, timestamptz);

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
    SELECT
      m.id,
      m.sender_id,
      nullif(btrim(prof.display_name), ''),
      prof.avatar_path,
      m.message_type,
      CASE WHEN m.deleted_at IS NOT NULL THEN '' ELSE m.body END,
      coalesce(m.metadata, '{}'::jsonb),
      public.gist_group_message_attachments_for_row(m.id),
      m.created_at,
      m.read_at,
      m.reply_to_message_id,
      m.quote_snapshot,
      public.gist_group_message_reactions_for_row(m.id)
    FROM public.gist_group_messages m
    JOIN public.profiles prof ON prof.id = m.sender_id
    WHERE m.conversation_id = p_conversation_id
      AND (p_before IS NULL OR m.created_at < p_before)
    ORDER BY m.created_at DESC
    LIMIT v_limit;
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

GRANT EXECUTE ON FUNCTION public.list_request_messages(uuid, integer, timestamptz) TO authenticated;

DROP FUNCTION IF EXISTS public.list_conversation_messages_around(uuid, uuid, integer, integer);

CREATE OR REPLACE FUNCTION public.list_conversation_messages_around(
  p_conversation_id uuid,
  p_message_id uuid,
  p_before integer DEFAULT 20,
  p_after integer DEFAULT 20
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
  v_created_at timestamptz;
BEGIN
  IF NOT public.request_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
  END IF;

  IF public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    SELECT m.created_at INTO v_created_at
    FROM public.gist_group_messages m
    WHERE m.id = p_message_id AND m.conversation_id = p_conversation_id;

    IF v_created_at IS NULL THEN
      RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
    END IF;

    RETURN QUERY
    SELECT *
    FROM (
      SELECT
        m.id,
        m.sender_id,
        nullif(btrim(prof.display_name), ''),
        prof.avatar_path,
        m.message_type,
        CASE WHEN m.deleted_at IS NOT NULL THEN '' ELSE m.body END,
        coalesce(m.metadata, '{}'::jsonb),
        public.gist_group_message_attachments_for_row(m.id),
        m.created_at,
        m.read_at,
        m.reply_to_message_id,
        m.quote_snapshot,
        public.gist_group_message_reactions_for_row(m.id)
      FROM public.gist_group_messages m
      JOIN public.profiles prof ON prof.id = m.sender_id
      WHERE m.conversation_id = p_conversation_id
        AND m.created_at <= v_created_at
      ORDER BY m.created_at DESC
      LIMIT greatest(1, least(p_before, 50))
    ) older
    UNION ALL
    SELECT *
    FROM (
      SELECT
        m.id,
        m.sender_id,
        nullif(btrim(prof.display_name), ''),
        prof.avatar_path,
        m.message_type,
        CASE WHEN m.deleted_at IS NOT NULL THEN '' ELSE m.body END,
        coalesce(m.metadata, '{}'::jsonb),
        public.gist_group_message_attachments_for_row(m.id),
        m.created_at,
        m.read_at,
        m.reply_to_message_id,
        m.quote_snapshot,
        public.gist_group_message_reactions_for_row(m.id)
      FROM public.gist_group_messages m
      JOIN public.profiles prof ON prof.id = m.sender_id
      WHERE m.conversation_id = p_conversation_id
        AND m.created_at > v_created_at
      ORDER BY m.created_at ASC
      LIMIT greatest(1, least(p_after, 50))
    ) newer;
    RETURN;
  END IF;

  RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
END;
$$;

GRANT EXECUTE ON FUNCTION public.list_conversation_messages_around(uuid, uuid, integer, integer) TO authenticated;