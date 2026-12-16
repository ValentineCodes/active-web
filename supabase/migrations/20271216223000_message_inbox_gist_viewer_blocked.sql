-- Inbox rows: expose whether the viewer is blocked from a gist group chat.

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
  gist_feel public.gist_post_feel,
  viewer_gist_chat_blocked boolean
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
      NULL::public.gist_post_feel,
      false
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
      NULL::public.gist_post_feel,
      false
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
      NULL::public.gist_post_feel,
      false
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
      g.feel,
      (gm.status = 'blocked'::public.gist_chat_member_status)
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
        AND public.gist_group_message_visible_to_viewer(m.id, m.created_at, gc.id, me.user_id)
      ORDER BY m.created_at DESC
      LIMIT 1
    ) latest ON true
  ) rows
  ORDER BY rows.updated_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.list_my_message_conversations() TO authenticated;