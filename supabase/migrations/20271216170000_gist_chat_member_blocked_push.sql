-- Notify removed gist group members via existing chat push delivery (push-only).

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
  v_removed_count integer;
BEGIN
  PERFORM public.assert_gist_group_owner_admin(p_gist_id, v_actor);

  UPDATE public.gist_group_conversation_members m
  SET
    status = 'removed'::public.gist_chat_member_status,
    removed_at = now(),
    removed_by = v_actor
  FROM public.gist_group_conversations c
  WHERE c.gist_id = p_gist_id
    AND m.conversation_id = c.id
    AND m.user_id = p_user_id
    AND m.is_owner_admin IS NOT TRUE;

  GET DIAGNOSTICS v_removed_count = ROW_COUNT;
  IF v_removed_count = 0 THEN
    RETURN;
  END IF;

  SELECT c.id, g.title
  INTO v_conversation_id, v_gist_title
  FROM public.gist_group_conversations c
  JOIN public.gists g ON g.id = c.gist_id
  WHERE c.gist_id = p_gist_id;

  v_gist_title := coalesce(nullif(btrim(v_gist_title), ''), 'this group chat');
  v_url := format('/gist/%s', p_gist_id);

  PERFORM public.deliver_chat_message_push(
    p_user_id,
    format('gist_chat_blocked:%s:%s', p_gist_id, p_user_id),
    v_gist_title,
    format('You have been blocked from %s', v_gist_title),
    v_url,
    jsonb_build_object(
      'gist_id', p_gist_id,
      'conversation_id', v_conversation_id,
      'kind', 'gist_chat_blocked'
    )
  );
END;
$$;