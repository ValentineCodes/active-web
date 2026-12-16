-- Block cutoff uses clock_timestamp(); gist sends stamp clock_timestamp() so post-block rows stay hidden in tests and live traffic.

CREATE OR REPLACE FUNCTION public.gist_group_message_visible_to_viewer(
  p_message_id uuid,
  p_message_created_at timestamptz,
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  WITH blocked AS (
    SELECT
      mem.blocked_visible_through_message_id,
      mem.removed_at
    FROM public.gist_group_conversation_members mem
    WHERE mem.conversation_id = p_conversation_id
      AND mem.user_id = p_user_id
      AND mem.status = 'blocked'::public.gist_chat_member_status
  )
  SELECT
    NOT EXISTS (SELECT 1 FROM blocked)
    OR coalesce(
      (
        SELECT
          (blocked.removed_at IS NOT NULL AND p_message_created_at < blocked.removed_at)
          OR (
            blocked.blocked_visible_through_message_id IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public.gist_group_messages a
              WHERE a.id = blocked.blocked_visible_through_message_id
                AND row(p_message_created_at, p_message_id) <= row(a.created_at, a.id)
            )
          )
        FROM blocked
      ),
      false
    );
$$;

CREATE OR REPLACE FUNCTION public.remove_gist_chat_member(
  p_gist_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor uuid := public.assert_authenticated();
  v_conversation_id uuid;
  v_gist_title text;
  v_url text;
  v_blocked_count integer;
  v_blocked_at timestamptz;
  v_anchor_message_id uuid;
  v_inbox_body text;
  v_push_body text;
  v_metadata jsonb;
BEGIN
  PERFORM public.assert_gist_group_owner_admin(p_gist_id, v_actor);

  SELECT gc.id INTO v_conversation_id
  FROM public.gist_group_conversations gc
  WHERE gc.gist_id = p_gist_id;

  SELECT m.id INTO v_anchor_message_id
  FROM public.gist_group_messages m
  WHERE m.conversation_id = v_conversation_id
    AND m.deleted_at IS NULL
  ORDER BY m.created_at DESC, m.id DESC
  LIMIT 1;

  UPDATE public.gist_group_conversation_members m
  SET
    status = 'blocked'::public.gist_chat_member_status,
    removed_at = clock_timestamp(),
    removed_by = v_actor,
    blocked_visible_through_message_id = v_anchor_message_id
  FROM public.gist_group_conversations c
  WHERE c.gist_id = p_gist_id
    AND m.conversation_id = c.id
    AND m.user_id = p_user_id
    AND m.is_owner_admin IS NOT TRUE
    AND m.status = 'active'::public.gist_chat_member_status;

  GET DIAGNOSTICS v_blocked_count = ROW_COUNT;
  IF v_blocked_count = 0 THEN
    RETURN;
  END IF;

  SELECT g.title, m.removed_at
  INTO v_gist_title, v_blocked_at
  FROM public.gist_group_conversations c
  JOIN public.gists g ON g.id = c.gist_id
  JOIN public.gist_group_conversation_members m
    ON m.conversation_id = c.id AND m.user_id = p_user_id
  WHERE c.gist_id = p_gist_id;

  v_gist_title := coalesce(nullif(btrim(v_gist_title), ''), 'this group chat');
  v_url := format('/gist/%s', p_gist_id);
  v_inbox_body := 'You have been blocked from this group';
  v_push_body := format('You have been blocked from %s', v_gist_title);
  v_metadata := jsonb_build_object(
    'gist_id', p_gist_id,
    'conversation_id', v_conversation_id,
    'kind', 'gist_chat_blocked',
    'icon', 'ban-outline'
  );

  PERFORM public.create_notification(
    p_user_id,
    format('gist_chat_blocked:%s:%s:%s', p_gist_id, p_user_id, v_blocked_at),
    'gist_chat_member_blocked'::public.notification_type,
    left(v_gist_title, 120),
    v_inbox_body,
    v_url,
    NULL,
    NULL,
    NULL,
    NULL,
    v_actor,
    v_metadata,
    false
  );

  PERFORM public.deliver_chat_message_push(
    p_user_id,
    format('gist_chat_blocked:%s:%s', p_gist_id, p_user_id),
    v_gist_title,
    v_push_body,
    v_url,
    v_metadata
  );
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