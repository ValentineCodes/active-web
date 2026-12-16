-- send/list/resolve/read/inbox + gist attachment begin path.

DROP FUNCTION IF EXISTS public.send_request_message(uuid, text);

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
BEGIN
  PERFORM public.assert_in_app_profile_photo(v_user_id);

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

    UPDATE public.gist_group_conversations
    SET updated_at = now()
    WHERE id = p_conversation_id;

    RETURN v_message_id;
  END IF;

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
    INSERT INTO public.project_messages (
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

    UPDATE public.project_conversations
    SET updated_at = now()
    WHERE id = p_conversation_id;

    RETURN v_message_id;
  END IF;

  INSERT INTO public.request_messages (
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

  RETURN v_message_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.send_request_message(uuid, text, uuid) TO authenticated;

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

CREATE OR REPLACE FUNCTION public.mark_request_conversation_read(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  IF NOT public.request_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
  END IF;

  IF public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    UPDATE public.gist_group_messages m
    SET read_at = coalesce(m.read_at, now())
    WHERE m.conversation_id = p_conversation_id
      AND m.sender_id <> v_user_id
      AND m.read_at IS NULL;
    RETURN;
  END IF;

  IF public.project_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    UPDATE public.project_group_messages m
    SET read_at = coalesce(m.read_at, now())
    WHERE m.conversation_id = p_conversation_id
      AND m.sender_id <> v_user_id
      AND m.read_at IS NULL;
    RETURN;
  END IF;

  IF public.project_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    UPDATE public.project_messages m
    SET read_at = coalesce(m.read_at, now())
    WHERE m.conversation_id = p_conversation_id
      AND m.sender_id <> v_user_id
      AND m.read_at IS NULL;
    RETURN;
  END IF;

  UPDATE public.request_messages m
  SET read_at = coalesce(m.read_at, now())
  WHERE m.conversation_id = p_conversation_id
    AND m.sender_id <> v_user_id
    AND m.read_at IS NULL;
END;
$$;

DROP FUNCTION IF EXISTS public.resolve_request_conversation_for_viewer(uuid);

CREATE OR REPLACE FUNCTION public.resolve_request_conversation_for_viewer(p_lookup_id uuid)
RETURNS TABLE(
  conversation_id uuid,
  request_id uuid,
  requester_id uuid,
  selected_user_id uuid,
  response_id uuid,
  request_status public.request_status,
  messaging_enabled boolean,
  is_pre_handshake boolean,
  request_title text,
  request_description text,
  counterparty_id uuid,
  counterparty_display_name text,
  counterparty_avatar_path text,
  counterparty_identity_verified boolean,
  created_at timestamptz,
  updated_at timestamptz,
  conversation_kind public.message_conversation_kind,
  gist_id uuid,
  gist_attachment_path text,
  pinned_message_id uuid,
  chat_access_mode public.gist_chat_access_mode
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_conversation_id uuid;
  v_counterparty_id uuid;
  v_group_conversation_id uuid;
  v_gist_conversation_id uuid;
BEGIN
  IF public.gist_group_conversation_is_accessible(p_lookup_id, v_user_id) THEN
    v_gist_conversation_id := p_lookup_id;
  ELSE
    SELECT c.id INTO v_gist_conversation_id
    FROM public.gist_group_conversations c
    WHERE c.gist_id = p_lookup_id
      AND public.gist_group_conversation_is_accessible(c.id, v_user_id);
  END IF;

  IF v_gist_conversation_id IS NOT NULL THEN
    RETURN QUERY
    SELECT
      gc.id,
      g.id,
      g.author_id,
      g.author_id,
      NULL::uuid,
      'posted'::public.request_status,
      public.gist_chat_sending_allowed(gc.id),
      false,
      g.title,
      coalesce(g.summary, ''),
      g.author_id,
      'Gist chat'::text,
      g.attachment_path,
      false,
      gc.created_at,
      gc.updated_at,
      'gist_group'::public.message_conversation_kind,
      g.id,
      g.attachment_path,
      gc.pinned_message_id,
      gc.access_mode
    FROM public.gist_group_conversations gc
    JOIN public.gists g ON g.id = gc.gist_id
    WHERE gc.id = v_gist_conversation_id;
    RETURN;
  END IF;

  IF public.project_group_conversation_is_accessible(p_lookup_id, v_user_id) THEN
    v_group_conversation_id := p_lookup_id;
  ELSE
    v_group_conversation_id := public.project_group_conversation_for_project(p_lookup_id, v_user_id);
  END IF;

  IF v_group_conversation_id IS NOT NULL THEN
    RETURN QUERY
    SELECT
      gc.id,
      p.id,
      p.creator_id,
      p.creator_id,
      NULL::uuid,
      'posted'::public.request_status,
      true,
      false,
      p.title,
      coalesce(p.description, ''),
      p.creator_id,
      'Project team'::text,
      NULL::text,
      false,
      gc.created_at,
      gc.updated_at,
      'project_group'::public.message_conversation_kind,
      NULL::uuid,
      NULL::text,
      NULL::uuid,
      NULL::public.gist_chat_access_mode
    FROM public.project_group_conversations gc
    JOIN public.projects p ON p.id = gc.project_id
    WHERE gc.id = v_group_conversation_id;
    RETURN;
  END IF;

  IF public.project_conversation_is_accessible(p_lookup_id, v_user_id) THEN
    SELECT
      CASE WHEN v_user_id = c.creator_id THEN c.worker_id ELSE c.creator_id END
    INTO v_counterparty_id
    FROM public.project_conversations c
    WHERE c.id = p_lookup_id;

    RETURN QUERY
    SELECT
      c.id,
      c.project_id,
      c.creator_id,
      c.worker_id,
      c.assignment_id,
      'posted'::public.request_status,
      public.project_conversation_sending_allowed_for_participant(c.id, v_user_id),
      a.status IN (
        'offered'::public.project_assignment_status,
        'terms_negotiation'::public.project_assignment_status
      ),
      p.title,
      coalesce(p.description, ''),
      v_counterparty_id,
      prof.display_name,
      prof.avatar_path,
      public.user_marketplace_identity_verified(v_counterparty_id),
      c.created_at,
      c.updated_at,
      'project_prehandshake'::public.message_conversation_kind,
      NULL::uuid,
      NULL::text,
      NULL::uuid,
      NULL::public.gist_chat_access_mode
    FROM public.project_conversations c
    JOIN public.project_assignments a ON a.id = c.assignment_id
    JOIN public.projects p ON p.id = c.project_id
    JOIN public.profiles prof ON prof.id = v_counterparty_id
    WHERE c.id = p_lookup_id;
    RETURN;
  END IF;

  IF public.request_conversation_is_accessible(p_lookup_id, v_user_id) THEN
    v_conversation_id := p_lookup_id;
  ELSE
    SELECT c.id INTO v_conversation_id
    FROM public.request_conversations c
    JOIN public.requests r ON r.id = c.request_id
    JOIN public.handshakes h
      ON h.request_id = c.request_id
     AND h.requester_id = c.requester_id
     AND h.selected_user_id = c.selected_user_id
    WHERE c.request_id = p_lookup_id
      AND v_user_id IN (c.requester_id, c.selected_user_id)
      AND r.selected_user_id = c.selected_user_id;
  END IF;

  IF v_conversation_id IS NULL THEN
    RETURN;
  END IF;

  SELECT
    CASE WHEN v_user_id = c.requester_id THEN c.selected_user_id ELSE c.requester_id END
  INTO v_counterparty_id
  FROM public.request_conversations c
  WHERE c.id = v_conversation_id;

  RETURN QUERY
  SELECT
    c.id,
    c.request_id,
    c.requester_id,
    c.selected_user_id,
    c.response_id,
    r.status,
    public.conversation_sending_allowed_for_participant(c.id, v_user_id),
    rr.id IS NOT NULL AND r.status = 'posted'::public.request_status,
    r.title,
    coalesce(r.description, ''),
    v_counterparty_id,
    prof.display_name,
    prof.avatar_path,
    public.user_marketplace_identity_verified(v_counterparty_id),
    c.created_at,
    c.updated_at,
    'request'::public.message_conversation_kind,
    NULL::uuid,
    NULL::text,
    NULL::uuid,
    NULL::public.gist_chat_access_mode
  FROM public.request_conversations c
  JOIN public.requests r ON r.id = c.request_id
  LEFT JOIN public.request_responses rr ON rr.id = c.response_id
  JOIN public.profiles prof ON prof.id = v_counterparty_id
  WHERE c.id = v_conversation_id;
END;
$$;

DROP FUNCTION IF EXISTS public.list_my_request_conversations();

CREATE OR REPLACE FUNCTION public.list_my_message_conversations()
RETURNS TABLE(
  conversation_id uuid,
  conversation_kind public.message_conversation_kind,
  context_id uuid,
  title text,
  thumbnail_path text,
  counterparty_display_name text,
  counterparty_avatar_path text,
  counterparty_avatar_captured_in_app boolean,
  counterparty_identity_verified boolean,
  latest_message_body text,
  latest_message_at timestamptz,
  latest_message_sender_id uuid,
  unread_count integer,
  messaging_enabled boolean,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  WITH me AS (SELECT public.assert_authenticated() AS user_id)
  SELECT *
  FROM (
    SELECT
      c.id,
      'request'::public.message_conversation_kind,
      c.request_id,
      r.title,
      NULL::text,
      p.display_name,
      p.avatar_path,
      p.avatar_captured_in_app,
      public.user_marketplace_identity_verified(p.id),
      latest.body,
      latest.created_at,
      latest.sender_id,
      coalesce(unread.count, 0),
      public.conversation_sending_allowed_for_participant(c.id, me.user_id),
      c.updated_at
    FROM me
    JOIN public.request_conversations c
      ON me.user_id IN (c.requester_id, c.selected_user_id)
     AND public.request_conversation_is_accessible(c.id, me.user_id)
    JOIN public.requests r ON r.id = c.request_id
    JOIN public.profiles p ON p.id = CASE
      WHEN me.user_id = c.requester_id THEN c.selected_user_id
      ELSE c.requester_id
    END
    LEFT JOIN LATERAL (
      SELECT m.body, m.created_at, m.sender_id
      FROM public.request_messages m
      WHERE m.conversation_id = c.id
      ORDER BY m.created_at DESC
      LIMIT 1
    ) latest ON true
    LEFT JOIN LATERAL (
      SELECT count(*)::integer AS count
      FROM public.request_messages m
      WHERE m.conversation_id = c.id
        AND m.sender_id <> me.user_id
        AND m.read_at IS NULL
    ) unread ON true

    UNION ALL

    SELECT
      c.id,
      'project_prehandshake'::public.message_conversation_kind,
      c.project_id,
      p.title,
      NULL::text,
      prof.display_name,
      prof.avatar_path,
      prof.avatar_captured_in_app,
      public.user_marketplace_identity_verified(prof.id),
      latest.body,
      latest.created_at,
      latest.sender_id,
      coalesce(unread.count, 0),
      public.conversation_sending_allowed_for_participant(c.id, me.user_id),
      c.updated_at
    FROM me
    JOIN public.project_conversations c
      ON me.user_id IN (c.creator_id, c.worker_id)
     AND public.project_conversation_is_accessible(c.id, me.user_id)
    JOIN public.projects p ON p.id = c.project_id
    JOIN public.profiles prof ON prof.id = CASE
      WHEN me.user_id = c.creator_id THEN c.worker_id
      ELSE c.creator_id
    END
    LEFT JOIN LATERAL (
      SELECT m.body, m.created_at, m.sender_id
      FROM public.project_messages m
      WHERE m.conversation_id = c.id
      ORDER BY m.created_at DESC
      LIMIT 1
    ) latest ON true
    LEFT JOIN LATERAL (
      SELECT count(*)::integer AS count
      FROM public.project_messages m
      WHERE m.conversation_id = c.id
        AND m.sender_id <> me.user_id
        AND m.read_at IS NULL
    ) unread ON true

    UNION ALL

    SELECT
      gc.id,
      'project_group'::public.message_conversation_kind,
      gc.project_id,
      p.title,
      NULL::text,
      'Project team'::text,
      NULL::text,
      false,
      false,
      latest.body,
      latest.created_at,
      latest.sender_id,
      public.project_group_unread_count(gc.id, me.user_id),
      public.conversation_sending_allowed_for_participant(gc.id, me.user_id),
      gc.updated_at
    FROM me
    JOIN public.project_group_conversation_members gm
      ON gm.user_id = me.user_id
    JOIN public.project_group_conversations gc ON gc.id = gm.conversation_id
    JOIN public.projects p ON p.id = gc.project_id
    LEFT JOIN LATERAL (
      SELECT m.body, m.created_at, m.sender_id
      FROM public.project_group_messages m
      WHERE m.conversation_id = gc.id
      ORDER BY m.created_at DESC
      LIMIT 1
    ) latest ON true

    UNION ALL

    SELECT
      gc.id,
      'gist_group'::public.message_conversation_kind,
      gc.gist_id,
      g.title,
      g.attachment_path,
      g.title,
      NULL::text,
      false,
      false,
      latest.body,
      latest.created_at,
      latest.sender_id,
      public.gist_group_unread_count(gc.id, me.user_id),
      public.gist_chat_sending_allowed(gc.id),
      gc.updated_at
    FROM me
    JOIN public.gist_group_conversation_members gm
      ON gm.user_id = me.user_id
     AND gm.status = 'active'::public.gist_chat_member_status
    JOIN public.gist_group_conversations gc ON gc.id = gm.conversation_id
    JOIN public.gists g ON g.id = gc.gist_id
    LEFT JOIN LATERAL (
      SELECT m.body, m.created_at, m.sender_id
      FROM public.gist_group_messages m
      WHERE m.conversation_id = gc.id
        AND m.deleted_at IS NULL
      ORDER BY m.created_at DESC
      LIMIT 1
    ) latest ON true
  ) rows
  ORDER BY rows.updated_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.list_my_message_conversations() TO authenticated;

CREATE OR REPLACE FUNCTION public.marketplace_content_subject_is_reportable(
  p_subject_type public.marketplace_content_subject_type,
  p_subject_id uuid,
  OUT author_id uuid,
  OUT title text
)
RETURNS record
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  IF p_subject_type = 'gist'::public.marketplace_content_subject_type THEN
    SELECT g.author_id, g.title
    INTO author_id, title
    FROM public.gists g
    WHERE g.id = p_subject_id;
    RETURN;
  END IF;

  IF p_subject_type = 'gist_chat_message'::public.marketplace_content_subject_type THEN
    SELECT m.sender_id, left(m.body, 80)
    INTO author_id, title
    FROM public.gist_group_messages m
    WHERE m.id = p_subject_id
      AND m.deleted_at IS NULL;
    RETURN;
  END IF;

  IF p_subject_type = 'request'::public.marketplace_content_subject_type THEN
    SELECT r.requester_id, r.title
    INTO author_id, title
    FROM public.requests r
    WHERE r.id = p_subject_id
      AND r.status = 'posted'::public.request_status
      AND r.expires_at > now()
      AND r.offered_amount IS NOT NULL
      AND r.offered_amount > 0
      AND r.payment_status IN (
        'not_required'::public.payment_status,
        'locked'::public.payment_status
      );
    RETURN;
  END IF;

  SELECT pr.creator_id, pr.title
  INTO author_id, title
  FROM public.projects pr
  WHERE pr.id = p_subject_id
    AND pr.status = 'live'::public.project_status
    AND pr.funding_visibility = 'public'::public.project_funding_visibility
    AND pr.funding_status IN (
      'open'::public.project_funding_status,
      'target_met'::public.project_funding_status,
      'fully_funded'::public.project_funding_status
    );
END;
$$;