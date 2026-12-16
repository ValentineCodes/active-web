-- Expose gist post feel on resolved conversation for group chat avatars.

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
      g.attachment_path,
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