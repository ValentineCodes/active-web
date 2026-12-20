-- Guest gist chat preview: message hydrate + Realtime SELECT for reactions and new messages.

CREATE POLICY gist_group_message_emoji_reactions_marketplace_select
  ON public.gist_group_message_emoji_reactions
  FOR SELECT
  TO anon, authenticated
  USING (
    public.gist_group_conversation_is_previewable(conversation_id, auth.uid())
    OR public.gist_group_conversation_is_accessible(conversation_id, auth.uid())
  );

CREATE POLICY gist_group_messages_marketplace_select
  ON public.gist_group_messages
  FOR SELECT
  TO anon, authenticated
  USING (
    public.gist_group_conversation_is_previewable(conversation_id, auth.uid())
    OR public.gist_group_conversation_is_accessible(conversation_id, auth.uid())
  );

GRANT SELECT ON TABLE public.gist_group_message_emoji_reactions TO anon, authenticated;
GRANT SELECT ON TABLE public.gist_group_messages TO anon, authenticated;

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
  v_user_id uuid := auth.uid();
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.gist_group_messages m
    WHERE m.id = p_message_id
      AND (
        public.gist_group_conversation_is_accessible(m.conversation_id, v_user_id)
        OR public.gist_group_conversation_is_previewable(m.conversation_id, v_user_id)
      )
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

  IF v_user_id IS NULL THEN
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

GRANT EXECUTE ON FUNCTION public.get_request_message_for_viewer(uuid) TO anon;