-- Inbox gist rows: expose gist feel for fill avatars (emoji / info / cover photo).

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
      public.gist_chat_sending_allowed(gc.id),
      gc.updated_at,
      g.feel
    FROM me
    JOIN public.gist_group_conversation_members gm
      ON gm.user_id = me.user_id
     AND gm.status = 'active'::public.gist_chat_member_status
    JOIN public.gist_group_conversations gc ON gc.id = gm.conversation_id
    JOIN public.gists g ON g.id = gc.gist_id
    LEFT JOIN LATERAL (
      SELECT m.body, m.created_at, m.sender_id, sp.display_name AS sender_display_name
      FROM public.gist_group_messages m
      LEFT JOIN public.profiles sp ON sp.id = m.sender_id
      WHERE m.conversation_id = gc.id
        AND m.deleted_at IS NULL
      ORDER BY m.created_at DESC
      LIMIT 1
    ) latest ON true
  ) rows
  ORDER BY rows.updated_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.list_my_message_conversations() TO authenticated;

-- Gist resolve: counterparty avatar is not a profile path (fill uses gist_feel / gist_attachment_path).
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
      NULL::text,
      false,
      gc.created_at,
      gc.updated_at,
      'gist_group'::public.message_conversation_kind,
      g.id,
      g.attachment_path,
      g.feel,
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
      NULL::public.gist_post_feel,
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
      NULL::public.gist_post_feel,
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
    NULL::public.gist_post_feel,
    NULL::uuid,
    NULL::public.gist_chat_access_mode
  FROM public.request_conversations c
  JOIN public.requests r ON r.id = c.request_id
  LEFT JOIN public.request_responses rr ON rr.id = c.response_id
  JOIN public.profiles prof ON prof.id = v_counterparty_id
  WHERE c.id = v_conversation_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.resolve_request_conversation_for_viewer(uuid) TO authenticated;