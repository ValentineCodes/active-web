-- Anchor last visible message at block time (transaction-stable ordering).

ALTER TABLE public.gist_group_conversation_members
  ADD COLUMN IF NOT EXISTS blocked_visible_through_message_id uuid
    REFERENCES public.gist_group_messages (id) ON DELETE SET NULL;

UPDATE public.gist_group_conversation_members mem
SET blocked_visible_through_message_id = anchor.id
FROM (
  SELECT DISTINCT ON (m.conversation_id)
    m.conversation_id,
    m.id
  FROM public.gist_group_messages m
  WHERE m.deleted_at IS NULL
  ORDER BY m.conversation_id, m.created_at DESC, m.id DESC
) anchor
WHERE mem.conversation_id = anchor.conversation_id
  AND mem.status = 'blocked'::public.gist_chat_member_status
  AND mem.blocked_visible_through_message_id IS NULL;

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
    AND public.gist_group_message_visible_to_viewer(m.id, m.created_at, p_conversation_id, p_user_id);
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
    removed_at = now(),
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
    removed_by = NULL,
    blocked_visible_through_message_id = NULL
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
      AND m.read_at IS NULL
      AND public.gist_group_message_visible_to_viewer(m.id, m.created_at, p_conversation_id, v_user_id);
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
      AND m.read_at IS NULL
      AND public.gist_group_message_visible_to_viewer(m.id, m.created_at, p_conversation_id, v_user_id);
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