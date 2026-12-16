-- Push-only chat alerts, unified inbox, gist messaging branches.

-- ---------------------------------------------------------------------------
-- Push-only delivery (no notification_inbox rows for chat messages)
-- ---------------------------------------------------------------------------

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

REVOKE ALL ON FUNCTION public.deliver_chat_message_push(uuid, text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.deliver_chat_message_push(uuid, text, text, text, text, jsonb) TO service_role;

-- ---------------------------------------------------------------------------
-- Request message push (1:1 / pre-handshake)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.notify_request_message_dispatch(p_message public.request_messages)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_requester_id uuid;
  v_selected_user_id uuid;
  v_request_id uuid;
  v_recipient_id uuid;
  v_sender_name text;
  v_sender_first text;
  v_body text;
  v_url text;
BEGIN
  IF p_message.message_type = 'system'::public.conversation_message_type THEN
    RETURN;
  END IF;

  SELECT c.requester_id, c.selected_user_id, c.request_id
  INTO v_requester_id, v_selected_user_id, v_request_id
  FROM public.request_conversations c
  WHERE c.id = p_message.conversation_id;

  IF v_request_id IS NULL THEN
    RETURN;
  END IF;

  IF p_message.sender_id = v_requester_id THEN
    v_recipient_id := v_selected_user_id;
  ELSIF p_message.sender_id = v_selected_user_id THEN
    v_recipient_id := v_requester_id;
  ELSE
    RETURN;
  END IF;

  IF v_recipient_id IS NULL OR v_recipient_id = p_message.sender_id THEN
    RETURN;
  END IF;

  IF public.recipient_is_viewing_conversation(v_recipient_id, p_message.conversation_id) THEN
    RETURN;
  END IF;

  SELECT p.display_name INTO v_sender_name
  FROM public.profiles p
  WHERE p.id = p_message.sender_id;

  v_sender_first := coalesce(public.display_first_name(v_sender_name), 'Someone');
  v_body := public.new_message_notification_body(p_message.id, p_message.body, v_sender_first);
  v_url := format(
    '/messages/%s?returnTo=%s',
  p_message.conversation_id,
    format('/request/%s', v_request_id)
  );

  PERFORM public.deliver_chat_message_push(
    v_recipient_id,
    'request_message:' || p_message.id::text,
    'New message',
    v_body,
    v_url,
    jsonb_build_object(
      'message_id', p_message.id,
      'conversation_id', p_message.conversation_id,
      'kind', 'request'
    )
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- Project group message push
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.project_group_messages_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_project_id uuid;
  v_project_title text;
  v_recipient record;
  v_sender_name text;
  v_sender_first text;
  v_body text;
  v_url text;
BEGIN
  IF NEW.message_type = 'system'::public.conversation_message_type THEN
    RETURN NEW;
  END IF;

  SELECT c.project_id, p.title
  INTO v_project_id, v_project_title
  FROM public.project_group_conversations c
  JOIN public.projects p ON p.id = c.project_id
  WHERE c.id = NEW.conversation_id;

  IF v_project_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT prof.display_name INTO v_sender_name
  FROM public.profiles prof
  WHERE prof.id = NEW.sender_id;

  v_sender_first := coalesce(public.display_first_name(v_sender_name), 'Someone');
  v_body := left(btrim(NEW.body), 200);
  v_url := format(
    '/messages/%s?returnTo=%s',
    NEW.conversation_id,
    format('/project/%s', v_project_id)
  );

  FOR v_recipient IN
    SELECT m.user_id
    FROM public.project_group_conversation_members m
    WHERE m.conversation_id = NEW.conversation_id
      AND m.user_id <> NEW.sender_id
  LOOP
    IF public.recipient_is_viewing_conversation(v_recipient.user_id, NEW.conversation_id) THEN
      CONTINUE;
    END IF;

    PERFORM public.deliver_chat_message_push(
      v_recipient.user_id,
      'project_group:' || NEW.conversation_id::text || ':msg:' || NEW.id::text,
      v_project_title,
      format('%s: %s', v_sender_first, coalesce(nullif(v_body, ''), 'Sent an attachment')),
      v_url,
      jsonb_build_object(
        'project_id', v_project_id,
        'conversation_id', NEW.conversation_id,
        'kind', 'project_group'
      )
    );
  END LOOP;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- Gist group message push (reply-to recipient only)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.gist_group_messages_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_gist_id uuid;
  v_gist_title text;
  v_recipient_id uuid;
  v_sender_name text;
  v_sender_first text;
  v_body text;
  v_url text;
BEGIN
  IF NEW.message_type = 'system'::public.conversation_message_type THEN
    RETURN NEW;
  END IF;

  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT c.gist_id, g.title
  INTO v_gist_id, v_gist_title
  FROM public.gist_group_conversations c
  JOIN public.gists g ON g.id = c.gist_id
  WHERE c.id = NEW.conversation_id;

  IF v_gist_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.reply_to_message_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT m.sender_id INTO v_recipient_id
  FROM public.gist_group_messages m
  WHERE m.id = NEW.reply_to_message_id
    AND m.conversation_id = NEW.conversation_id
    AND m.deleted_at IS NULL;

  IF v_recipient_id IS NULL
    OR v_recipient_id = NEW.sender_id THEN
    RETURN NEW;
  END IF;

  IF NOT public.gist_group_active_member(NEW.conversation_id, v_recipient_id) THEN
    RETURN NEW;
  END IF;

  IF public.recipient_is_viewing_conversation(v_recipient_id, NEW.conversation_id) THEN
    RETURN NEW;
  END IF;

  SELECT prof.display_name INTO v_sender_name
  FROM public.profiles prof
  WHERE prof.id = NEW.sender_id;

  v_sender_first := coalesce(public.display_first_name(v_sender_name), 'Someone');
  v_body := left(btrim(NEW.body), 200);
  v_url := format(
    '/messages/%s?returnTo=%s',
    NEW.conversation_id,
    format('/gist/%s', v_gist_id)
  );

  PERFORM public.deliver_chat_message_push(
    v_recipient_id,
    'gist_group:' || NEW.id::text || ':reply:' || v_recipient_id::text,
    v_gist_title,
    format('%s replied: %s', v_sender_first, coalesce(nullif(v_body, ''), 'Sent an attachment')),
    v_url,
    jsonb_build_object(
      'gist_id', v_gist_id,
      'conversation_id', NEW.conversation_id,
      'kind', 'gist_group'
    )
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS gist_group_messages_notify ON public.gist_group_messages;
CREATE TRIGGER gist_group_messages_notify
  AFTER INSERT ON public.gist_group_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.gist_group_messages_notify();

ALTER PUBLICATION supabase_realtime ADD TABLE public.gist_group_messages;

-- ---------------------------------------------------------------------------
-- Unified conversation access
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.request_conversation_is_accessible(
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
    public.gist_group_conversation_is_accessible(p_conversation_id, p_user_id)
    OR public.project_group_conversation_is_accessible(p_conversation_id, p_user_id)
    OR public.project_conversation_is_accessible(p_conversation_id, p_user_id)
    OR EXISTS (
      SELECT 1
      FROM public.request_conversations c
      JOIN public.request_responses rr ON rr.id = c.response_id
        AND rr.request_id = c.request_id
        AND rr.responder_id = c.selected_user_id
      WHERE c.id = p_conversation_id
        AND p_user_id IN (c.requester_id, c.selected_user_id)
    );
$$;

CREATE OR REPLACE FUNCTION public.conversation_sending_allowed_for_participant(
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
    CASE
      WHEN public.gist_group_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        public.gist_chat_sending_allowed(p_conversation_id)
      WHEN public.project_group_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        true
      WHEN public.project_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        public.project_conversation_sending_allowed_for_participant(p_conversation_id, p_user_id)
      ELSE
        public.conversation_sending_allowed_for_participant_request(p_conversation_id, p_user_id)
    END;
$$;

-- ---------------------------------------------------------------------------
-- Gist membership RPCs
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.join_gist_chat(p_gist_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_conversation_id uuid;
  v_mode public.gist_chat_access_mode;
  v_author_id uuid;
BEGIN
  SELECT g.author_id INTO v_author_id FROM public.gists g WHERE g.id = p_gist_id;
  IF v_author_id IS NULL THEN
    RAISE EXCEPTION 'gist not found' USING errcode = 'P0002';
  END IF;

  IF public.users_block_each_other(v_user_id, v_author_id) THEN
    RAISE EXCEPTION 'gist not found' USING errcode = 'P0002';
  END IF;

  v_conversation_id := public.ensure_gist_group_conversation(p_gist_id);

  SELECT gc.access_mode INTO v_mode
  FROM public.gist_group_conversations gc
  WHERE gc.id = v_conversation_id;

  IF v_mode = 'closed'::public.gist_chat_access_mode THEN
    RAISE EXCEPTION 'chat is closed' USING errcode = '55000';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.gist_group_conversation_members m
    WHERE m.conversation_id = v_conversation_id
      AND m.user_id = v_user_id
      AND m.status = 'removed'::public.gist_chat_member_status
  ) THEN
    RAISE EXCEPTION 'forbidden' USING errcode = '42501';
  END IF;

  IF v_mode = 'open'::public.gist_chat_access_mode THEN
    INSERT INTO public.gist_group_conversation_members (
      conversation_id,
      user_id,
      status,
      is_owner_admin
    )
    VALUES (
      v_conversation_id,
      v_user_id,
      'active'::public.gist_chat_member_status,
      false
    )
    ON CONFLICT (conversation_id, user_id) DO UPDATE
      SET status = 'active'::public.gist_chat_member_status,
          removed_at = NULL,
          removed_by = NULL
      WHERE public.gist_group_conversation_members.status IN (
        'left'::public.gist_chat_member_status,
        'pending'::public.gist_chat_member_status
      );
    RETURN v_conversation_id;
  END IF;

  INSERT INTO public.gist_group_conversation_members (
    conversation_id,
    user_id,
    status,
    is_owner_admin
  )
  VALUES (
    v_conversation_id,
    v_user_id,
    'pending'::public.gist_chat_member_status,
    false
  )
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN v_conversation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.leave_gist_chat(p_gist_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  UPDATE public.gist_group_conversation_members m
  SET status = 'left'::public.gist_chat_member_status
  FROM public.gist_group_conversations c
  WHERE c.gist_id = p_gist_id
    AND m.conversation_id = c.id
    AND m.user_id = v_user_id
    AND m.status = 'active'::public.gist_chat_member_status;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_gist_chat_access_mode(
  p_gist_id uuid,
  p_mode public.gist_chat_access_mode
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_conversation_id uuid;
  v_current public.gist_chat_access_mode;
BEGIN
  PERFORM public.assert_gist_group_owner_admin(p_gist_id, v_user_id);

  SELECT gc.id, gc.access_mode
  INTO v_conversation_id, v_current
  FROM public.gist_group_conversations gc
  WHERE gc.gist_id = p_gist_id
  FOR UPDATE;

  UPDATE public.gist_group_conversations gc
  SET
    previous_access_mode = CASE
      WHEN p_mode = 'closed'::public.gist_chat_access_mode
        AND gc.access_mode <> 'closed'::public.gist_chat_access_mode
      THEN gc.access_mode
      ELSE gc.previous_access_mode
    END,
    access_mode = p_mode,
    updated_at = now()
  WHERE gc.id = v_conversation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_gist_chat_member(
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
BEGIN
  PERFORM public.assert_gist_group_owner_admin(p_gist_id, v_actor);

  UPDATE public.gist_group_conversation_members m
  SET status = 'active'::public.gist_chat_member_status
  FROM public.gist_group_conversations c
  WHERE c.gist_id = p_gist_id
    AND m.conversation_id = c.id
    AND m.user_id = p_user_id
    AND m.status = 'pending'::public.gist_chat_member_status;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_gist_chat_member(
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
BEGIN
  PERFORM public.assert_gist_group_owner_admin(p_gist_id, v_actor);

  DELETE FROM public.gist_group_conversation_members m
  USING public.gist_group_conversations c
  WHERE c.gist_id = p_gist_id
    AND m.conversation_id = c.id
    AND m.user_id = p_user_id
    AND m.status = 'pending'::public.gist_chat_member_status;
END;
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
END;
$$;

CREATE OR REPLACE FUNCTION public.set_gist_chat_pinned_message(
  p_gist_id uuid,
  p_message_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor uuid := public.assert_authenticated();
  v_conversation_id uuid;
BEGIN
  PERFORM public.assert_gist_group_owner_admin(p_gist_id, v_actor);

  SELECT gc.id INTO v_conversation_id
  FROM public.gist_group_conversations gc
  WHERE gc.gist_id = p_gist_id;

  IF p_message_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.gist_group_messages m
      WHERE m.id = p_message_id
        AND m.conversation_id = v_conversation_id
        AND m.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
    END IF;
  END IF;

  UPDATE public.gist_group_conversations gc
  SET pinned_message_id = p_message_id, updated_at = now()
  WHERE gc.id = v_conversation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_gist_group_message(p_message_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  UPDATE public.gist_group_messages m
  SET deleted_at = now(), body = '', updated_at = now()
  WHERE m.id = p_message_id
    AND m.sender_id = v_user_id
    AND m.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_gist_group_message_reaction(
  p_message_id uuid,
  p_reaction public.gist_viewer_reaction
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_conversation_id uuid;
BEGIN
  SELECT m.conversation_id INTO v_conversation_id
  FROM public.gist_group_messages m
  WHERE m.id = p_message_id
    AND m.deleted_at IS NULL;

  IF NOT public.gist_group_conversation_is_accessible(v_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
  END IF;

  INSERT INTO public.gist_group_message_reactions (message_id, user_id, reaction)
  VALUES (p_message_id, v_user_id, p_reaction)
  ON CONFLICT (message_id, user_id) DO UPDATE
    SET reaction = excluded.reaction;
END;
$$;

REVOKE ALL ON FUNCTION public.join_gist_chat(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_gist_chat(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.leave_gist_chat(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.leave_gist_chat(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.set_gist_chat_access_mode(uuid, public.gist_chat_access_mode) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_gist_chat_access_mode(uuid, public.gist_chat_access_mode) TO authenticated;
REVOKE ALL ON FUNCTION public.approve_gist_chat_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_gist_chat_member(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.reject_gist_chat_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reject_gist_chat_member(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.remove_gist_chat_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_gist_chat_member(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.set_gist_chat_pinned_message(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_gist_chat_pinned_message(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.delete_gist_group_message(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_gist_group_message(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.set_gist_group_message_reaction(uuid, public.gist_viewer_reaction) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_gist_group_message_reaction(uuid, public.gist_viewer_reaction) TO authenticated;