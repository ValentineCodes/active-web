-- Gist group chat: owner block is read-only membership (not removal). Blocked viewers see history up to block time.

UPDATE public.gist_group_conversation_members
SET status = 'blocked'::public.gist_chat_member_status
WHERE status = 'removed'::public.gist_chat_member_status;

ALTER TABLE public.gist_group_conversation_members
  ADD COLUMN IF NOT EXISTS blocked_visible_through_message_id uuid
    REFERENCES public.gist_group_messages (id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.gist_group_viewer_message_cutoff_at(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT m.removed_at
  FROM public.gist_group_conversation_members m
  WHERE m.conversation_id = p_conversation_id
    AND m.user_id = p_user_id
    AND m.status = 'blocked'::public.gist_chat_member_status
  LIMIT 1;
$$;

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
        SELECT CASE
          WHEN blocked.blocked_visible_through_message_id IS NOT NULL THEN
            EXISTS (
              SELECT 1
              FROM public.gist_group_messages a
              WHERE a.id = blocked.blocked_visible_through_message_id
                AND row(p_message_created_at, p_message_id) <= row(a.created_at, a.id)
            )
          WHEN blocked.removed_at IS NOT NULL THEN
            p_message_created_at <= blocked.removed_at
          ELSE
            true
        END
        FROM blocked
      ),
      true
    );
$$;

CREATE OR REPLACE FUNCTION public.gist_group_conversation_is_accessible(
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
    FROM public.gist_group_conversation_members m
    WHERE m.conversation_id = p_conversation_id
      AND m.user_id = p_user_id
      AND m.status IN (
        'active'::public.gist_chat_member_status,
        'blocked'::public.gist_chat_member_status
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.gist_group_unread_count(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT count(*)::integer
  FROM public.gist_group_messages m
  WHERE m.conversation_id = p_conversation_id
    AND m.sender_id <> p_user_id
    AND m.read_at IS NULL
    AND m.deleted_at IS NULL
    AND public.gist_group_conversation_is_accessible(p_conversation_id, p_user_id)
    AND (
      public.gist_group_viewer_message_cutoff_at(p_conversation_id, p_user_id) IS NULL
      OR m.created_at <= public.gist_group_viewer_message_cutoff_at(p_conversation_id, p_user_id)
    );
$$;

CREATE OR REPLACE FUNCTION public.gist_chat_viewer_membership_for_gist(
  p_gist_id uuid,
  p_user_id uuid
)
RETURNS public.gist_chat_viewer_membership
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_status public.gist_chat_member_status;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN 'none'::public.gist_chat_viewer_membership;
  END IF;

  SELECT m.status
  INTO v_status
  FROM public.gist_group_conversations c
  JOIN public.gist_group_conversation_members m
    ON m.conversation_id = c.id
   AND m.user_id = p_user_id
  WHERE c.gist_id = p_gist_id;

  IF NOT FOUND THEN
    RETURN 'none'::public.gist_chat_viewer_membership;
  END IF;

  RETURN CASE v_status
    WHEN 'active'::public.gist_chat_member_status THEN 'active'::public.gist_chat_viewer_membership
    WHEN 'blocked'::public.gist_chat_member_status THEN 'blocked'::public.gist_chat_viewer_membership
    WHEN 'pending'::public.gist_chat_member_status THEN 'pending'::public.gist_chat_viewer_membership
    WHEN 'removed'::public.gist_chat_member_status THEN 'removed'::public.gist_chat_viewer_membership
    ELSE 'none'::public.gist_chat_viewer_membership
  END;
END;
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
      WHEN public.project_group_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        true
      WHEN public.project_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        public.project_conversation_sending_allowed_for_participant(p_conversation_id, p_user_id)
      ELSE
        public.conversation_sending_allowed_for_participant_request(p_conversation_id, p_user_id)
    END;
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
  v_inbox_body text;
  v_push_body text;
  v_metadata jsonb;
BEGIN
  PERFORM public.assert_gist_group_owner_admin(p_gist_id, v_actor);

  UPDATE public.gist_group_conversation_members m
  SET
    status = 'blocked'::public.gist_chat_member_status,
    removed_at = now(),
    removed_by = v_actor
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

  SELECT c.id, g.title, m.removed_at
  INTO v_conversation_id, v_gist_title, v_blocked_at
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

CREATE OR REPLACE FUNCTION public.restore_gist_chat_member(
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
  v_restored_count integer;
  v_inbox_body text;
  v_metadata jsonb;
  v_event_at timestamptz := clock_timestamp();
BEGIN
  PERFORM public.assert_gist_group_owner_admin(p_gist_id, v_actor);

  UPDATE public.gist_group_conversation_members m
  SET
    status = 'active'::public.gist_chat_member_status,
    removed_at = NULL,
    removed_by = NULL
  FROM public.gist_group_conversations c
  WHERE c.gist_id = p_gist_id
    AND m.conversation_id = c.id
    AND m.user_id = p_user_id
    AND m.is_owner_admin IS NOT TRUE
    AND m.status IN (
      'blocked'::public.gist_chat_member_status,
      'removed'::public.gist_chat_member_status
    );

  GET DIAGNOSTICS v_restored_count = ROW_COUNT;
  IF v_restored_count = 0 THEN
    RETURN;
  END IF;

  SELECT c.id, g.title
  INTO v_conversation_id, v_gist_title
  FROM public.gist_group_conversations c
  JOIN public.gists g ON g.id = c.gist_id
  WHERE c.gist_id = p_gist_id;

  v_gist_title := coalesce(nullif(btrim(v_gist_title), ''), 'this group chat');
  v_url := format('/gist/%s', p_gist_id);
  v_inbox_body := 'You have been unblocked and can send messages again';
  v_metadata := jsonb_build_object(
    'gist_id', p_gist_id,
    'conversation_id', v_conversation_id,
    'kind', 'gist_chat_unblocked',
    'icon', 'checkmark-circle'
  );

  PERFORM public.create_notification(
    p_user_id,
    format('gist_chat_unblocked:%s:%s:%s', p_gist_id, p_user_id, v_event_at),
    'gist_chat_member_unblocked'::public.notification_type,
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
END;
$$;

CREATE OR REPLACE FUNCTION public.join_gist_chat(p_gist_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_conversation_id uuid;
  v_mode public.gist_chat_access_mode;
  v_author_id uuid;
BEGIN
  SELECT g.author_id INTO v_author_id FROM public.gists g WHERE g.id = p_gist_id;
  IF v_author_id IS NULL THEN
    RAISE EXCEPTION 'gist not found' USING errcode = 'P0002';
  END IF;

  IF public.users_block_each_other(v_user_id, v_author_id) THEN
    RAISE EXCEPTION 'gist not found' USING errcode = 'P0002';
  END IF;

  v_conversation_id := public.ensure_gist_group_conversation(p_gist_id);

  SELECT gc.access_mode INTO v_mode
  FROM public.gist_group_conversations gc
  WHERE gc.id = v_conversation_id;

  IF v_mode = 'closed'::public.gist_chat_access_mode THEN
    RAISE EXCEPTION 'chat is closed' USING errcode = '55000';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.gist_group_conversation_members m
    WHERE m.conversation_id = v_conversation_id
      AND m.user_id = v_user_id
      AND m.status IN (
        'removed'::public.gist_chat_member_status,
        'blocked'::public.gist_chat_member_status
      )
  ) THEN
    RAISE EXCEPTION 'forbidden' USING errcode = '42501';
  END IF;

  IF v_mode = 'open'::public.gist_chat_access_mode THEN
    INSERT INTO public.gist_group_conversation_members (
      conversation_id,
      user_id,
      status,
      is_owner_admin
    )
    VALUES (
      v_conversation_id,
      v_user_id,
      'active'::public.gist_chat_member_status,
      false
    )
    ON CONFLICT (conversation_id, user_id) DO UPDATE
      SET status = 'active'::public.gist_chat_member_status,
          removed_at = NULL,
          removed_by = NULL
      WHERE public.gist_group_conversation_members.status IN (
        'left'::public.gist_chat_member_status,
        'pending'::public.gist_chat_member_status
      );
    RETURN v_conversation_id;
  END IF;

  INSERT INTO public.gist_group_conversation_members (
    conversation_id,
    user_id,
    status,
    is_owner_admin
  )
  VALUES (
    v_conversation_id,
    v_user_id,
    'pending'::public.gist_chat_member_status,
    false
  )
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN v_conversation_id;
END;
$$;

-- list_request_messages (gist rows respect viewer block cutoff)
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
  v_cutoff timestamptz;
BEGIN
  IF public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    v_cutoff := public.gist_group_viewer_message_cutoff_at(p_conversation_id, v_user_id);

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
      AND (v_cutoff IS NULL OR m.created_at <= v_cutoff)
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

  IF public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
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

CREATE OR REPLACE FUNCTION public.mark_request_conversation_read(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_cutoff timestamptz;
BEGIN
  IF NOT public.request_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
  END IF;

  IF public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    v_cutoff := public.gist_group_viewer_message_cutoff_at(p_conversation_id, v_user_id);

    UPDATE public.gist_group_messages m
    SET read_at = coalesce(m.read_at, now())
    WHERE m.conversation_id = p_conversation_id
      AND m.sender_id <> v_user_id
      AND m.read_at IS NULL
      AND (v_cutoff IS NULL OR m.created_at <= v_cutoff);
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
  FROM public.request_conversations c
  WHERE m.conversation_id = c.id
    AND c.id = p_conversation_id
    AND m.sender_id <> v_user_id
    AND m.read_at IS NULL;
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
      AND (
        public.gist_group_viewer_message_cutoff_at(m.conversation_id, v_user_id) IS NULL
        OR m.created_at <= public.gist_group_viewer_message_cutoff_at(m.conversation_id, v_user_id)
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
      NULL::uuid,
      NULL::jsonb,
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
    NULL::uuid,
    NULL::jsonb,
    '[]'::jsonb
  FROM public.request_messages m
  JOIN public.request_conversations c ON c.id = m.conversation_id
  JOIN public.profiles prof ON prof.id = m.sender_id
  WHERE m.id = p_message_id
    AND public.request_conversation_is_accessible(c.id, v_user_id);
END;
$$;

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
BEGIN
  IF v_emoji = '' OR char_length(v_emoji) > 32 THEN
    RAISE EXCEPTION 'invalid emoji' USING errcode = '22023';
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

  INSERT INTO public.gist_group_message_emoji_reactions (message_id, user_id, emoji)
  VALUES (p_message_id, v_user_id, v_emoji);
END;
$$;

DROP FUNCTION IF EXISTS public.list_my_message_conversations();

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
  latest_message_sender_display_name text,
  unread_count integer,
  messaging_enabled boolean,
  updated_at timestamptz,
  gist_feel public.gist_post_feel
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
      latest.sender_display_name,
      coalesce(unread.count, 0),
      public.conversation_sending_allowed_for_participant(c.id, me.user_id),
      c.updated_at,
      NULL::public.gist_post_feel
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
      SELECT m.body, m.created_at, m.sender_id, sp.display_name AS sender_display_name
      FROM public.request_messages m
      LEFT JOIN public.profiles sp ON sp.id = m.sender_id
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
      latest.sender_display_name,
      coalesce(unread.count, 0),
      public.conversation_sending_allowed_for_participant(c.id, me.user_id),
      c.updated_at,
      NULL::public.gist_post_feel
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
      SELECT m.body, m.created_at, m.sender_id, sp.display_name AS sender_display_name
      FROM public.project_messages m
      LEFT JOIN public.profiles sp ON sp.id = m.sender_id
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
      latest.sender_display_name,
      public.project_group_unread_count(gc.id, me.user_id),
      public.conversation_sending_allowed_for_participant(gc.id, me.user_id),
      gc.updated_at,
      NULL::public.gist_post_feel
    FROM me
    JOIN public.project_group_conversation_members gm
      ON gm.user_id = me.user_id
    JOIN public.project_group_conversations gc ON gc.id = gm.conversation_id
    JOIN public.projects p ON p.id = gc.project_id
    LEFT JOIN LATERAL (
      SELECT m.body, m.created_at, m.sender_id, sp.display_name AS sender_display_name
      FROM public.project_group_messages m
      LEFT JOIN public.profiles sp ON sp.id = m.sender_id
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
      'Gist chat'::text,
      NULL::text,
      false,
      false,
      latest.body,
      latest.created_at,
      latest.sender_id,
      latest.sender_display_name,
      public.gist_group_unread_count(gc.id, me.user_id),
      public.conversation_sending_allowed_for_participant(gc.id, me.user_id),
      gc.updated_at,
      g.feel
    FROM me
    JOIN public.gist_group_conversation_members gm
      ON gm.user_id = me.user_id
     AND gm.status IN (
       'active'::public.gist_chat_member_status,
       'blocked'::public.gist_chat_member_status
     )
    JOIN public.gist_group_conversations gc ON gc.id = gm.conversation_id
    JOIN public.gists g ON g.id = gc.gist_id
    LEFT JOIN LATERAL (
      SELECT m.body, m.created_at, m.sender_id, sp.display_name AS sender_display_name
      FROM public.gist_group_messages m
      LEFT JOIN public.profiles sp ON sp.id = m.sender_id
      WHERE m.conversation_id = gc.id
        AND m.deleted_at IS NULL
        AND (
          public.gist_group_viewer_message_cutoff_at(gc.id, me.user_id) IS NULL
          OR m.created_at <= public.gist_group_viewer_message_cutoff_at(gc.id, me.user_id)
        )
      ORDER BY m.created_at DESC
      LIMIT 1
    ) latest ON true
  ) rows
  ORDER BY rows.updated_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.list_my_message_conversations() TO authenticated;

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
    NULL::public.gist_chat_access_mode,
    NULL::timestamptz
  FROM public.request_conversations c
  JOIN public.requests r ON r.id = c.request_id
  LEFT JOIN public.request_responses rr ON rr.id = c.response_id
  JOIN public.profiles prof ON prof.id = v_counterparty_id
  WHERE c.id = v_conversation_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_request_conversation_for_viewer(uuid) TO authenticated;