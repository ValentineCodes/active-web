-- Gist group chat: activate membership on first emoji reaction (same as first send).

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
  v_recent_count integer;
BEGIN
  IF v_emoji = '' OR char_length(v_emoji) > 32 THEN
    RAISE EXCEPTION 'invalid emoji' USING errcode = '22023';
  END IF;

  SELECT count(*)::integer INTO v_recent_count
  FROM public.gist_group_message_emoji_reactions r
  WHERE r.user_id = v_user_id
    AND r.created_at > now() - interval '10 seconds';

  IF v_recent_count >= 40 THEN
    RAISE EXCEPTION 'reaction rate limit exceeded' USING errcode = '22023';
  END IF;

  SELECT m.conversation_id INTO v_conversation_id
  FROM public.gist_group_messages m
  WHERE m.id = p_message_id
    AND m.deleted_at IS NULL;

  IF v_conversation_id IS NULL THEN
    RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
  END IF;

  IF NOT public.request_conversation_is_accessible(v_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
  END IF;

  IF NOT public.conversation_sending_allowed(v_conversation_id) THEN
    RAISE EXCEPTION 'this conversation is read-only' USING errcode = '55000';
  END IF;

  PERFORM public.assert_conversation_users_not_blocked(v_conversation_id, v_user_id);

  IF public.gist_group_conversation_is_previewable(v_conversation_id, v_user_id)
     OR public.gist_group_conversation_is_accessible(v_conversation_id, v_user_id) THEN
    PERFORM public.gist_group_activate_member_for_send(v_conversation_id, v_user_id);
  END IF;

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

  INSERT INTO public.gist_group_message_emoji_reactions (message_id, user_id, emoji, conversation_id)
  VALUES (p_message_id, v_user_id, v_emoji, v_conversation_id)
  ON CONFLICT (message_id, user_id) DO UPDATE
    SET emoji = EXCLUDED.emoji,
        conversation_id = EXCLUDED.conversation_id,
        created_at = now();
END;
$$;