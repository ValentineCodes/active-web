-- Per-user chat mutes. Conversation ids span several tables, so there is no conversation FK.
CREATE TABLE public.conversation_mutes (
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, conversation_id)
);

ALTER TABLE public.conversation_mutes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.conversation_mutes FROM anon, authenticated;
GRANT SELECT ON public.conversation_mutes TO authenticated;

CREATE POLICY conversation_mutes_select_own ON public.conversation_mutes
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.set_conversation_muted(
  p_conversation_id uuid,
  p_muted boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING errcode = '42501';
  END IF;

  IF NOT p_muted THEN
    DELETE FROM public.conversation_mutes
    WHERE user_id = v_user_id AND conversation_id = p_conversation_id;
    RETURN;
  END IF;

  IF NOT public.request_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'Chat not available' USING errcode = '42501';
  END IF;

  INSERT INTO public.conversation_mutes (user_id, conversation_id)
  VALUES (v_user_id, p_conversation_id)
  ON CONFLICT DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.set_conversation_muted(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_conversation_muted(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.deliver_chat_message_push(
  p_recipient_user_id uuid,
  p_event_key text,
  p_title text,
  p_body text,
  p_url text,
  p_metadata jsonb DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  IF p_recipient_user_id IS NULL THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.conversation_mutes m
    WHERE m.user_id = p_recipient_user_id
      AND m.conversation_id = (p_metadata ->> 'conversation_id')::uuid
  ) THEN
    RETURN;
  END IF;

  IF NOT public.notification_type_should_push('new_message'::public.notification_type) THEN
    RETURN;
  END IF;

  IF NOT public.user_push_delivery_allowed(
    p_recipient_user_id,
    'new_message'::public.notification_type
  ) THEN
    RETURN;
  END IF;

  PERFORM public.deliver_expo_push(
    p_recipient_user_id,
    p_title,
    p_body,
    p_url,
    'new_message'::public.notification_type,
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    p_metadata
  );

  PERFORM public.deliver_web_push(
    p_recipient_user_id,
    p_title,
    p_body,
    p_url,
    'new_message'::public.notification_type,
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    p_metadata
  );
END;
$$;
