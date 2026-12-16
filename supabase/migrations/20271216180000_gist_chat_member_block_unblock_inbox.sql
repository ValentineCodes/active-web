-- In-app notification_inbox rows for gist group member block / unblock (push unchanged).

ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'gist_chat_member_blocked';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'gist_chat_member_unblocked';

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
  v_removed_at timestamptz;
  v_inbox_body text;
  v_push_body text;
  v_metadata jsonb;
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

  SELECT c.id, g.title, m.removed_at
  INTO v_conversation_id, v_gist_title, v_removed_at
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
    format('gist_chat_blocked:%s:%s:%s', p_gist_id, p_user_id, v_removed_at),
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
    AND m.status = 'removed'::public.gist_chat_member_status;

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
  v_inbox_body := 'You have been unblocked and can rejoin this group';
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