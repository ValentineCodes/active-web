-- Per-user inbox hide for request / project chats (gist group continues to use leave_gist_chat).

CREATE TABLE public.user_message_conversation_inbox_hidden (
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  hidden_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, conversation_id)
);

CREATE INDEX user_message_conversation_inbox_hidden_conversation_idx
  ON public.user_message_conversation_inbox_hidden (conversation_id);

ALTER TABLE public.user_message_conversation_inbox_hidden OWNER TO postgres;

COMMENT ON TABLE public.user_message_conversation_inbox_hidden IS
  'Soft inbox dismissal for marketplace request/project conversations. Does not delete threads.';

ALTER TABLE public.user_message_conversation_inbox_hidden ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_message_conversation_inbox_hidden_select_own
  ON public.user_message_conversation_inbox_hidden
  FOR SELECT TO authenticated
  USING (user_id = public.assert_authenticated());

CREATE POLICY user_message_conversation_inbox_hidden_insert_own
  ON public.user_message_conversation_inbox_hidden
  FOR INSERT TO authenticated
  WITH CHECK (user_id = public.assert_authenticated());

CREATE POLICY user_message_conversation_inbox_hidden_delete_own
  ON public.user_message_conversation_inbox_hidden
  FOR DELETE TO authenticated
  USING (user_id = public.assert_authenticated());

REVOKE ALL ON TABLE public.user_message_conversation_inbox_hidden FROM PUBLIC;
GRANT SELECT, INSERT, DELETE ON TABLE public.user_message_conversation_inbox_hidden TO authenticated;
GRANT ALL ON TABLE public.user_message_conversation_inbox_hidden TO service_role;

CREATE OR REPLACE FUNCTION public.message_conversation_inbox_hide_allowed(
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
    public.request_conversation_is_accessible(p_conversation_id, p_user_id)
    AND NOT public.gist_group_conversation_is_accessible(p_conversation_id, p_user_id)
    AND (
      EXISTS (
        SELECT 1
        FROM public.request_conversations c
        WHERE c.id = p_conversation_id
          AND p_user_id IN (c.requester_id, c.selected_user_id)
      )
      OR public.project_conversation_is_accessible(p_conversation_id, p_user_id)
      OR public.project_group_conversation_is_accessible(p_conversation_id, p_user_id)
    );
$$;

CREATE OR REPLACE FUNCTION public.hide_message_conversation_from_inbox(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  IF NOT public.message_conversation_inbox_hide_allowed(p_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'forbidden' USING errcode = '42501';
  END IF;

  INSERT INTO public.user_message_conversation_inbox_hidden (user_id, conversation_id)
  VALUES (v_user_id, p_conversation_id)
  ON CONFLICT (user_id, conversation_id) DO UPDATE
    SET hidden_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_message_conversation_inbox_hidden(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  DELETE FROM public.user_message_conversation_inbox_hidden h
  WHERE h.user_id = v_user_id
    AND h.conversation_id = p_conversation_id;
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
  gist_feel public.gist_post_feel,
  viewer_gist_chat_blocked boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  WITH me AS (SELECT public.assert_authenticated() AS user_id)
  SELECT rows.*
  FROM (
    SELECT
      c.id AS conversation_id,
      'request'::public.message_conversation_kind AS conversation_kind,
      c.request_id AS context_id,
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
      c.id AS conversation_id,
      'project_prehandshake'::public.message_conversation_kind AS conversation_kind,
      c.project_id AS context_id,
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
      gc.id AS conversation_id,
      'project_group'::public.message_conversation_kind AS conversation_kind,
      gc.project_id AS context_id,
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
      gc.id AS conversation_id,
      'gist_group'::public.message_conversation_kind AS conversation_kind,
      gc.gist_id AS context_id,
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
  CROSS JOIN me
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.user_message_conversation_inbox_hidden h
    WHERE h.user_id = me.user_id
      AND h.conversation_id = rows.conversation_id
      AND rows.conversation_kind <> 'gist_group'::public.message_conversation_kind
  )
  ORDER BY rows.updated_at DESC;
$$;

REVOKE ALL ON FUNCTION public.message_conversation_inbox_hide_allowed(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.message_conversation_inbox_hide_allowed(uuid, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.hide_message_conversation_from_inbox(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hide_message_conversation_from_inbox(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.clear_message_conversation_inbox_hidden(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clear_message_conversation_inbox_hidden(uuid) TO authenticated;

GRANT EXECUTE ON FUNCTION public.list_my_message_conversations() TO authenticated;