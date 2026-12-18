-- Gist group chat: membership on first send, not on open chat.
-- Non-members may preview the thread; send_request_message activates membership.

CREATE OR REPLACE FUNCTION public.gist_group_conversation_is_previewable(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gist_group_conversations gc
    JOIN public.gists g ON g.id = gc.gist_id
    WHERE gc.id = p_conversation_id
      AND NOT public.users_block_each_other(p_user_id, g.author_id)
      AND NOT EXISTS (
        SELECT 1
        FROM public.gist_group_conversation_members m
        WHERE m.conversation_id = gc.id
          AND m.user_id = p_user_id
          AND m.status = 'removed'::public.gist_chat_member_status
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.gist_group_activate_member_for_send(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.gist_group_conversation_members m
    WHERE m.conversation_id = p_conversation_id
      AND m.user_id = p_user_id
      AND m.status IN (
        'removed'::public.gist_chat_member_status,
        'blocked'::public.gist_chat_member_status
      )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING errcode = '42501';
  END IF;

  IF public.gist_group_active_member(p_conversation_id, p_user_id) THEN
    RETURN;
  END IF;

  INSERT INTO public.gist_group_conversation_members (
    conversation_id,
    user_id,
    status,
    is_owner_admin
  )
  VALUES (
    p_conversation_id,
    p_user_id,
    'active'::public.gist_chat_member_status,
    false
  )
  ON CONFLICT (conversation_id, user_id) DO UPDATE
    SET status = 'active'::public.gist_chat_member_status,
        removed_at = NULL,
        removed_by = NULL,
        blocked_visible_through_message_id = NULL
    WHERE public.gist_group_conversation_members.status IN (
      'left'::public.gist_chat_member_status,
      'pending'::public.gist_chat_member_status
    );

  IF NOT public.gist_group_active_member(p_conversation_id, p_user_id) THEN
    RAISE EXCEPTION 'forbidden' USING errcode = '42501';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_conversation_is_accessible(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT
    public.gist_group_conversation_is_accessible(p_conversation_id, p_user_id)
    OR public.gist_group_conversation_is_previewable(p_conversation_id, p_user_id)
    OR public.project_group_conversation_is_accessible(p_conversation_id, p_user_id)
    OR public.project_conversation_is_accessible(p_conversation_id, p_user_id)
    OR EXISTS (
      SELECT 1
      FROM public.request_conversations c
      JOIN public.request_responses rr ON rr.id = c.response_id
        AND rr.request_id = c.request_id
        AND rr.responder_id = c.selected_user_id
      WHERE c.id = p_conversation_id
        AND p_user_id IN (c.requester_id, c.selected_user_id)
    );
$$;

CREATE OR REPLACE FUNCTION public.conversation_sending_allowed_for_participant(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT
    CASE
      WHEN public.gist_group_active_member(p_conversation_id, p_user_id) THEN
        public.gist_chat_sending_allowed(p_conversation_id)
      WHEN public.gist_group_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        false
      WHEN public.gist_group_conversation_is_previewable(p_conversation_id, p_user_id) THEN
        public.gist_chat_sending_allowed(p_conversation_id)
      WHEN public.project_group_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        true
      WHEN public.project_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        public.project_conversation_sending_allowed_for_participant(p_conversation_id, p_user_id)
      ELSE
        public.conversation_sending_allowed_for_participant_request(p_conversation_id, p_user_id)
    END;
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

  IF public.gist_group_conversation_is_previewable(p_conversation_id, v_user_id)
     OR public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    PERFORM public.gist_group_activate_member_for_send(p_conversation_id, v_user_id);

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
$$;

-- Patch gist attachment send: join on first attachment message.
CREATE OR REPLACE FUNCTION public.begin_request_message_with_attachments(
  p_conversation_id uuid,
  p_body text DEFAULT '',
  p_planned_attachments jsonb DEFAULT '[]'::jsonb,
  p_client_send_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(
  message_id uuid,
  attachment_id uuid,
  storage_path text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_body text := left(btrim(p_body), 2000);
  v_message_id uuid;
  v_item jsonb;
  v_attachment_id uuid;
  v_file_name text;
  v_mime_type text;
  v_file_size bigint;
  v_attachment_type public.conversation_attachment_type;
  v_storage_path text;
  v_count integer := 0;
  v_attachment record;
BEGIN
  IF jsonb_typeof(p_planned_attachments) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
  END IF;

  IF jsonb_array_length(p_planned_attachments) < 1 THEN
    RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
  END IF;

  IF jsonb_array_length(p_planned_attachments) > 10 THEN
    RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
  END IF;

  IF v_body = '' AND jsonb_array_length(p_planned_attachments) < 1 THEN
    RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
  END IF;

  IF NOT public.request_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
  END IF;

  IF NOT public.conversation_sending_allowed(p_conversation_id) THEN
    RAISE EXCEPTION 'this conversation is read-only' USING errcode = '55000';
  END IF;

  IF public.gist_group_conversation_is_previewable(p_conversation_id, v_user_id)
     OR public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    PERFORM public.assert_conversation_users_not_blocked(p_conversation_id, v_user_id);
    PERFORM public.gist_group_activate_member_for_send(p_conversation_id, v_user_id);

    IF p_client_send_id IS NOT NULL THEN
      SELECT m.id
      INTO v_message_id
      FROM public.gist_group_messages m
      WHERE m.conversation_id = p_conversation_id
        AND m.sender_id = v_user_id
        AND m.message_type = 'text'::public.conversation_message_type
        AND m.deleted_at IS NULL
        AND m.metadata @> jsonb_build_object('client_send_id', p_client_send_id::text)
        AND NOT EXISTS (
          SELECT 1
          FROM public.gist_group_message_attachments a
          WHERE a.message_id = m.id
            AND a.uploaded_at IS NOT NULL
        );

      IF v_message_id IS NOT NULL THEN
        FOR v_attachment IN
          SELECT a.id, a.storage_path
          FROM public.gist_group_message_attachments a
          WHERE a.message_id = v_message_id
          ORDER BY a.created_at, a.id
        LOOP
          message_id := v_message_id;
          attachment_id := v_attachment.id;
          storage_path := v_attachment.storage_path;
          RETURN NEXT;
        END LOOP;
        RETURN;
      END IF;
    END IF;

    INSERT INTO public.gist_group_messages (
      conversation_id,
      sender_id,
      message_type,
      body,
      metadata
    )
    VALUES (
      p_conversation_id,
      v_user_id,
      'text'::public.conversation_message_type,
      v_body,
      CASE
        WHEN p_client_send_id IS NULL THEN NULL
        ELSE jsonb_build_object('client_send_id', p_client_send_id::text)
      END
    )
    RETURNING id INTO v_message_id;

    FOR v_item IN
      SELECT value FROM jsonb_array_elements(p_planned_attachments)
    LOOP
      v_file_name := nullif(btrim(v_item ->> 'file_name'), '');
      v_mime_type := nullif(btrim(v_item ->> 'mime_type'), '');
      v_attachment_type := (v_item ->> 'attachment_type')::public.conversation_attachment_type;

      IF v_mime_type IS NULL OR v_attachment_type IS NULL THEN
        RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
      END IF;

      IF v_item ? 'file_size' AND v_item ->> 'file_size' IS NOT NULL THEN
        v_file_size := (v_item ->> 'file_size')::bigint;
      ELSE
        v_file_size := NULL;
      END IF;

      PERFORM public.conversation_attachment_validate_planned(
        v_file_name,
        v_mime_type,
        v_file_size,
        v_attachment_type
      );

      v_attachment_id := gen_random_uuid();
      v_storage_path := public.conversation_chat_storage_path(
        v_user_id,
        p_conversation_id,
        v_message_id,
        v_attachment_id,
        coalesce(v_file_name, 'attachment')
      );

      INSERT INTO public.gist_group_message_attachments (
        id,
        message_id,
        conversation_id,
        sender_id,
        storage_path,
        file_name,
        mime_type,
        file_size,
        attachment_type,
        uploaded_at
      )
      VALUES (
        v_attachment_id,
        v_message_id,
        p_conversation_id,
        v_user_id,
        v_storage_path,
        v_file_name,
        public.conversation_attachment_normalize_mime(v_mime_type),
        v_file_size,
        v_attachment_type,
        NULL
      );

      message_id := v_message_id;
      attachment_id := v_attachment_id;
      storage_path := v_storage_path;
      RETURN NEXT;
      v_count := v_count + 1;
    END LOOP;

    IF v_count < 1 THEN
      RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
    END IF;

    UPDATE public.gist_group_conversations SET updated_at = now() WHERE id = p_conversation_id;

    RETURN;
  END IF;

  PERFORM public.assert_in_app_profile_photo(v_user_id);

  IF public.project_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    INSERT INTO public.project_group_messages (
      conversation_id,
      sender_id,
      message_type,
      body,
      metadata
    )
    VALUES (
      p_conversation_id,
      v_user_id,
      'text'::public.conversation_message_type,
      v_body,
      CASE
        WHEN p_client_send_id IS NULL THEN NULL
        ELSE jsonb_build_object('client_send_id', p_client_send_id::text)
      END
    )
    RETURNING id INTO v_message_id;

    FOR v_item IN
      SELECT value FROM jsonb_array_elements(p_planned_attachments)
    LOOP
      v_file_name := nullif(btrim(v_item ->> 'file_name'), '');
      v_mime_type := nullif(btrim(v_item ->> 'mime_type'), '');
      v_attachment_type := (v_item ->> 'attachment_type')::public.conversation_attachment_type;

      IF v_mime_type IS NULL OR v_attachment_type IS NULL THEN
        RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
      END IF;

      IF v_item ? 'file_size' AND v_item ->> 'file_size' IS NOT NULL THEN
        v_file_size := (v_item ->> 'file_size')::bigint;
      ELSE
        v_file_size := NULL;
      END IF;

      PERFORM public.conversation_attachment_validate_planned(
        v_file_name,
        v_mime_type,
        v_file_size,
        v_attachment_type
      );

      v_attachment_id := gen_random_uuid();
      v_storage_path := public.conversation_chat_storage_path(
        v_user_id,
        p_conversation_id,
        v_message_id,
        v_attachment_id,
        coalesce(v_file_name, 'attachment')
      );

      INSERT INTO public.project_group_message_attachments (
        id,
        message_id,
        conversation_id,
        sender_id,
        storage_path,
        file_name,
        mime_type,
        file_size,
        attachment_type,
        uploaded_at
      )
      VALUES (
        v_attachment_id,
        v_message_id,
        p_conversation_id,
        v_user_id,
        v_storage_path,
        v_file_name,
        public.conversation_attachment_normalize_mime(v_mime_type),
        v_file_size,
        v_attachment_type,
        NULL
      );

      message_id := v_message_id;
      attachment_id := v_attachment_id;
      storage_path := v_storage_path;
      RETURN NEXT;
      v_count := v_count + 1;
    END LOOP;

    IF v_count < 1 THEN
      RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
    END IF;

    RETURN;
  END IF;

  IF p_client_send_id IS NOT NULL THEN
    SELECT m.id
    INTO v_message_id
    FROM public.request_messages m
    WHERE m.conversation_id = p_conversation_id
      AND m.sender_id = v_user_id
      AND m.message_type = 'text'::public.conversation_message_type
      AND m.metadata @> jsonb_build_object('client_send_id', p_client_send_id::text)
      AND NOT EXISTS (
        SELECT 1
        FROM public.request_message_attachments a
        WHERE a.message_id = m.id
          AND a.uploaded_at IS NOT NULL
      );

    IF v_message_id IS NOT NULL THEN
      FOR v_attachment IN
        SELECT a.id, a.storage_path
        FROM public.request_message_attachments a
        WHERE a.message_id = v_message_id
        ORDER BY a.created_at, a.id
      LOOP
        message_id := v_message_id;
        attachment_id := v_attachment.id;
        storage_path := v_attachment.storage_path;
        RETURN NEXT;
      END LOOP;
      RETURN;
    END IF;
  END IF;

  INSERT INTO public.request_messages (
    conversation_id,
    sender_id,
    message_type,
    body,
    metadata
  )
  VALUES (
    p_conversation_id,
    v_user_id,
    'text'::public.conversation_message_type,
    v_body,
    CASE
      WHEN p_client_send_id IS NULL THEN NULL
      ELSE jsonb_build_object('client_send_id', p_client_send_id::text)
    END
  )
  RETURNING id INTO v_message_id;

  FOR v_item IN
    SELECT value FROM jsonb_array_elements(p_planned_attachments)
  LOOP
    v_file_name := nullif(btrim(v_item ->> 'file_name'), '');
    v_mime_type := nullif(btrim(v_item ->> 'mime_type'), '');
    v_attachment_type := (v_item ->> 'attachment_type')::public.conversation_attachment_type;

    IF v_mime_type IS NULL OR v_attachment_type IS NULL THEN
      RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
    END IF;

    IF v_item ? 'file_size' AND v_item ->> 'file_size' IS NOT NULL THEN
      v_file_size := (v_item ->> 'file_size')::bigint;
    ELSE
      v_file_size := NULL;
    END IF;

    PERFORM public.conversation_attachment_validate_planned(
      v_file_name,
      v_mime_type,
      v_file_size,
      v_attachment_type
    );

    v_attachment_id := gen_random_uuid();
    v_storage_path := public.conversation_chat_storage_path(
      v_user_id,
      p_conversation_id,
      v_message_id,
      v_attachment_id,
      coalesce(v_file_name, 'attachment')
    );

    INSERT INTO public.request_message_attachments (
      id,
      message_id,
      conversation_id,
      sender_id,
      storage_path,
      file_name,
      mime_type,
      file_size,
      attachment_type,
      uploaded_at
    )
    VALUES (
      v_attachment_id,
      v_message_id,
      p_conversation_id,
      v_user_id,
      v_storage_path,
      v_file_name,
      public.conversation_attachment_normalize_mime(v_mime_type),
      v_file_size,
      v_attachment_type,
      NULL
    );

    message_id := v_message_id;
    attachment_id := v_attachment_id;
    storage_path := v_storage_path;
    RETURN NEXT;
    v_count := v_count + 1;
  END LOOP;

  IF v_count < 1 THEN
    RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
  END IF;
END;
$$;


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

  IF public.project_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RETURN QUERY
    SELECT
      m.id,
      m.sender_id,
      nullif(btrim(prof.display_name), ''),
      prof.avatar_path,
      m.message_type,
      CASE WHEN m.deleted_at IS NOT NULL THEN '' ELSE m.body END,
      coalesce(m.metadata, '{}'::jsonb),
      '[]'::jsonb,
      m.created_at,
      m.read_at,
      NULL::uuid,
      NULL::jsonb,
      '[]'::jsonb
    FROM public.project_group_messages m
    JOIN public.profiles prof ON prof.id = m.sender_id
    WHERE m.conversation_id = p_conversation_id
      AND (p_before IS NULL OR m.created_at < p_before)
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
  v_cutoff timestamptz;
BEGIN
  IF NOT public.request_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
  END IF;

  IF public.gist_group_conversation_is_previewable(p_conversation_id, v_user_id)
     OR public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    v_cutoff := public.gist_group_viewer_message_cutoff_at(p_conversation_id, v_user_id);

    SELECT m.created_at INTO v_created_at
    FROM public.gist_group_messages m
    WHERE m.id = p_message_id AND m.conversation_id = p_conversation_id;

    IF v_created_at IS NULL THEN
      RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
    END IF;

    IF v_cutoff IS NOT NULL AND v_created_at > v_cutoff THEN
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
        AND (v_cutoff IS NULL OR m.created_at <= v_cutoff)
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
        AND (v_cutoff IS NULL OR m.created_at <= v_cutoff)
      ORDER BY m.created_at ASC
      LIMIT greatest(1, least(p_after, 50))
    ) newer;
    RETURN;
  END IF;

  RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
END;
$$;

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
  gist_feel public.gist_post_feel,
  pinned_message_id uuid,
  chat_access_mode public.gist_chat_access_mode,
  viewer_gist_chat_blocked_at timestamptz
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
  IF public.gist_group_conversation_is_accessible(p_lookup_id, v_user_id)
     OR public.gist_group_conversation_is_previewable(p_lookup_id, v_user_id) THEN
    v_gist_conversation_id := p_lookup_id;
  ELSE
    SELECT c.id INTO v_gist_conversation_id
    FROM public.gist_group_conversations c
    WHERE c.gist_id = p_lookup_id
      AND (
        public.gist_group_conversation_is_accessible(c.id, v_user_id)
        OR public.gist_group_conversation_is_previewable(c.id, v_user_id)
      );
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
      public.conversation_sending_allowed_for_participant(gc.id, v_user_id),
      false,
      g.title,
      coalesce(g.summary, ''),
      g.author_id,
      'Gist chat'::text,
      NULL::text,
      false,
      gc.created_at,
      gc.updated_at,
      'gist_group'::public.message_conversation_kind,
      g.id,
      g.attachment_path,
      g.feel,
      gc.pinned_message_id,
      gc.access_mode,
      public.gist_group_viewer_message_cutoff_at(gc.id, v_user_id)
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
      NULL::public.gist_post_feel,
      NULL::uuid,
      NULL::public.gist_chat_access_mode,
      NULL::timestamptz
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
      NULL::public.gist_post_feel,
      NULL::uuid,
      NULL::public.gist_chat_access_mode,
      NULL::timestamptz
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
    NULL::public.gist_post_feel,
    NULL::uuid,
    c.chat_access_mode,
    NULL::timestamptz
  FROM public.request_conversations c
  JOIN public.requests r ON r.id = c.request_id
  LEFT JOIN public.request_responses rr ON rr.id = c.response_id
  JOIN public.profiles prof ON prof.id = v_counterparty_id
  WHERE c.id = v_conversation_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.gist_group_conversation_is_previewable(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gist_group_activate_member_for_send(uuid, uuid) TO authenticated;