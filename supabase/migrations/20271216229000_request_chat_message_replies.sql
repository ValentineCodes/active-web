-- Request / project pre-handshake 1:1 chats: persist and return reply quote snapshots (gist parity).

ALTER TABLE public.request_messages
  ADD COLUMN IF NOT EXISTS reply_to_message_id uuid REFERENCES public.request_messages (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS quote_snapshot jsonb;

ALTER TABLE public.project_messages
  ADD COLUMN IF NOT EXISTS reply_to_message_id uuid REFERENCES public.project_messages (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS quote_snapshot jsonb;

CREATE OR REPLACE FUNCTION public.request_message_quote_body_excerpt(
  p_body text,
  p_message_id uuid
)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT left(
    coalesce(
      nullif(btrim(p_body), ''),
      CASE
        WHEN EXISTS (
          SELECT 1
          FROM public.request_message_attachments a
          WHERE a.message_id = p_message_id
        ) THEN 'Attachment'
        ELSE 'Message'
      END
    ),
    160
  );
$$;

CREATE OR REPLACE FUNCTION public.project_message_quote_body_excerpt(p_body text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$
  SELECT left(coalesce(nullif(btrim(p_body), ''), 'Message'), 160);
$$;

CREATE OR REPLACE FUNCTION public.send_request_message(
  p_conversation_id uuid,
  p_body text,
  p_reply_to_message_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_body text := btrim(p_body);
  v_message_id uuid;
  v_quote_snapshot jsonb;
  v_reply public.gist_group_messages%ROWTYPE;
  v_request_reply public.request_messages%ROWTYPE;
  v_project_reply public.project_messages%ROWTYPE;
  v_sent_at timestamptz := clock_timestamp();
BEGIN
  IF v_body = '' THEN
    RAISE EXCEPTION 'message cannot be empty' USING errcode = '22023';
  END IF;

  IF char_length(v_body) > 2000 THEN
    RAISE EXCEPTION 'message is too long' USING errcode = '22023';
  END IF;

  IF NOT public.request_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
  END IF;

  IF NOT public.conversation_sending_allowed(p_conversation_id) THEN
    RAISE EXCEPTION 'this conversation is read-only' USING errcode = '55000';
  END IF;

  PERFORM public.assert_conversation_users_not_blocked(p_conversation_id, v_user_id);

  IF public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    v_quote_snapshot := NULL;
    IF p_reply_to_message_id IS NOT NULL THEN
      SELECT * INTO v_reply
      FROM public.gist_group_messages m
      WHERE m.id = p_reply_to_message_id
        AND m.conversation_id = p_conversation_id
        AND m.deleted_at IS NULL;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
      END IF;

      SELECT jsonb_build_object(
        'sender_id', v_reply.sender_id,
        'body_excerpt', left(v_reply.body, 160),
        'message_type', v_reply.message_type
      )
      INTO v_quote_snapshot;
    END IF;

    INSERT INTO public.gist_group_messages (
      conversation_id,
      sender_id,
      message_type,
      body,
      reply_to_message_id,
      quote_snapshot,
      created_at,
      updated_at
    )
    VALUES (
      p_conversation_id,
      v_user_id,
      'text'::public.conversation_message_type,
      v_body,
      p_reply_to_message_id,
      v_quote_snapshot,
      v_sent_at,
      v_sent_at
    )
    RETURNING id INTO v_message_id;

    UPDATE public.gist_group_conversations
    SET updated_at = v_sent_at
    WHERE id = p_conversation_id;

    RETURN v_message_id;
  END IF;

  PERFORM public.assert_in_app_profile_photo(v_user_id);

  IF public.project_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    INSERT INTO public.project_group_messages (
      conversation_id,
      sender_id,
      message_type,
      body
    )
    VALUES (
      p_conversation_id,
      v_user_id,
      'text'::public.conversation_message_type,
      v_body
    )
    RETURNING id INTO v_message_id;

    UPDATE public.project_group_conversations
    SET updated_at = now()
    WHERE id = p_conversation_id;

    RETURN v_message_id;
  END IF;

  IF public.project_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    v_quote_snapshot := NULL;
    IF p_reply_to_message_id IS NOT NULL THEN
      SELECT * INTO v_project_reply
      FROM public.project_messages m
      WHERE m.id = p_reply_to_message_id
        AND m.conversation_id = p_conversation_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
      END IF;

      SELECT jsonb_build_object(
        'sender_id', v_project_reply.sender_id,
        'body_excerpt', public.project_message_quote_body_excerpt(v_project_reply.body),
        'message_type', v_project_reply.message_type
      )
      INTO v_quote_snapshot;
    END IF;

    INSERT INTO public.project_messages (
      conversation_id,
      sender_id,
      message_type,
      body,
      reply_to_message_id,
      quote_snapshot
    )
    VALUES (
      p_conversation_id,
      v_user_id,
      'text'::public.conversation_message_type,
      v_body,
      p_reply_to_message_id,
      v_quote_snapshot
    )
    RETURNING id INTO v_message_id;

    UPDATE public.project_conversations
    SET updated_at = now()
    WHERE id = p_conversation_id;

    RETURN v_message_id;
  END IF;

  v_quote_snapshot := NULL;
  IF p_reply_to_message_id IS NOT NULL THEN
    SELECT * INTO v_request_reply
    FROM public.request_messages m
    WHERE m.id = p_reply_to_message_id
      AND m.conversation_id = p_conversation_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
    END IF;

    SELECT jsonb_build_object(
      'sender_id', v_request_reply.sender_id,
      'body_excerpt', public.request_message_quote_body_excerpt(v_request_reply.body, v_request_reply.id),
      'message_type', v_request_reply.message_type
    )
    INTO v_quote_snapshot;
  END IF;

  INSERT INTO public.request_messages (
    conversation_id,
    sender_id,
    message_type,
    body,
    reply_to_message_id,
    quote_snapshot
  )
  VALUES (
    p_conversation_id,
    v_user_id,
    'text'::public.conversation_message_type,
    v_body,
    p_reply_to_message_id,
    v_quote_snapshot
  )
  RETURNING id INTO v_message_id;

  RETURN v_message_id;
END;
$$;CREATE OR REPLACE FUNCTION public.list_request_messages(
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
      AND public.gist_group_message_visible_to_viewer(m.id, m.created_at, p_conversation_id, v_user_id)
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
CREATE OR REPLACE FUNCTION public.get_request_message_for_viewer(p_message_id uuid)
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
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.gist_group_messages m
    WHERE m.id = p_message_id
      AND public.gist_group_conversation_is_accessible(m.conversation_id, v_user_id)
      AND public.gist_group_message_visible_to_viewer(
        m.id,
        m.created_at,
        m.conversation_id,
        v_user_id
      )
  ) THEN
    RETURN QUERY
    SELECT
      m.id,
      m.sender_id,
      nullif(btrim(prof.display_name), ''),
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
    WHERE m.id = p_message_id;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.project_group_messages m
    WHERE m.id = p_message_id
      AND public.project_group_conversation_is_accessible(m.conversation_id, v_user_id)
  ) THEN
    RETURN QUERY
    SELECT
      m.id,
      m.sender_id,
      nullif(btrim(prof.display_name), ''),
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
    WHERE m.id = p_message_id;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.project_messages m
    WHERE m.id = p_message_id
      AND public.project_conversation_is_accessible(m.conversation_id, v_user_id)
  ) THEN
    RETURN QUERY
    SELECT
      m.id,
      m.sender_id,
      nullif(btrim(prof.display_name), ''),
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
    WHERE m.id = p_message_id;
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    m.id,
    m.sender_id,
    nullif(btrim(prof.display_name), ''),
    m.message_type,
    m.body,
    m.metadata,
    public.request_message_attachments_for_row(m.id),
    m.created_at,
    m.read_at,
    m.reply_to_message_id,
    m.quote_snapshot,
    '[]'::jsonb
  FROM public.request_messages m
  JOIN public.request_conversations c ON c.id = m.conversation_id
  JOIN public.profiles prof ON prof.id = m.sender_id
  WHERE m.id = p_message_id
    AND public.request_conversation_is_accessible(c.id, v_user_id);
END;
$$;
