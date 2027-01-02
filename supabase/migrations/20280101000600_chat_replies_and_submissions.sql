-- Quoted replies in every chat, a submission marker, and change requests in the team chat.
ALTER TABLE public.project_group_messages
  ADD COLUMN IF NOT EXISTS reply_to_message_id uuid REFERENCES public.project_group_messages (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS quote_snapshot jsonb;

CREATE OR REPLACE FUNCTION public.send_request_message(p_conversation_id uuid, p_body text, p_reply_to_message_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_body text := btrim(p_body);
  v_message_id uuid;
  v_quote_snapshot jsonb;
  v_reply public.gist_group_messages%ROWTYPE;
  v_request_reply public.request_messages%ROWTYPE;
  v_project_reply public.project_messages%ROWTYPE;
  v_group_reply public.project_group_messages%ROWTYPE;
  v_sent_at timestamptz := clock_timestamp();
BEGIN
  IF v_body = '' THEN
    RAISE EXCEPTION 'message cannot be empty' USING errcode = '22023';
  END IF;

  IF char_length(v_body) > 2000 THEN
    RAISE EXCEPTION 'message is too long' USING errcode = '22023';
  END IF;

  IF NOT public.request_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
  END IF;

  IF NOT public.conversation_sending_allowed(p_conversation_id) THEN
    RAISE EXCEPTION 'this conversation is read-only' USING errcode = '55000';
  END IF;

  PERFORM public.assert_conversation_users_not_blocked(p_conversation_id, v_user_id);

  IF public.gist_group_conversation_is_previewable(p_conversation_id, v_user_id)
     OR public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    PERFORM public.gist_group_activate_member_for_send(p_conversation_id, v_user_id);

    v_quote_snapshot := NULL;
    IF p_reply_to_message_id IS NOT NULL THEN
      SELECT * INTO v_reply
      FROM public.gist_group_messages m
      WHERE m.id = p_reply_to_message_id
        AND m.conversation_id = p_conversation_id
        AND m.deleted_at IS NULL;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
      END IF;

      SELECT jsonb_build_object(
        'sender_id', v_reply.sender_id,
        'body_excerpt', left(v_reply.body, 160),
        'message_type', v_reply.message_type
      )
      INTO v_quote_snapshot;
    END IF;

    INSERT INTO public.gist_group_messages (
      conversation_id,
      sender_id,
      message_type,
      body,
      reply_to_message_id,
      quote_snapshot,
      created_at,
      updated_at
    )
    VALUES (
      p_conversation_id,
      v_user_id,
      'text'::public.conversation_message_type,
      v_body,
      p_reply_to_message_id,
      v_quote_snapshot,
      v_sent_at,
      v_sent_at
    )
    RETURNING id INTO v_message_id;

    UPDATE public.gist_group_conversations
    SET updated_at = v_sent_at
    WHERE id = p_conversation_id;

    RETURN v_message_id;
  END IF;

  PERFORM public.assert_in_app_profile_photo(v_user_id);

  IF public.project_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    v_quote_snapshot := NULL;
    IF p_reply_to_message_id IS NOT NULL THEN
      SELECT * INTO v_group_reply
      FROM public.project_group_messages AS m
      WHERE m.id = p_reply_to_message_id
        AND m.conversation_id = p_conversation_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'reply target not found' USING errcode = 'P0002';
      END IF;

      v_quote_snapshot := jsonb_build_object(
        'sender_id', v_group_reply.sender_id,
        'body_excerpt', left(coalesce(nullif(btrim(v_group_reply.body), ''), 'Attachment'), 160),
        'message_type', v_group_reply.message_type);
    END IF;

    INSERT INTO public.project_group_messages (
      conversation_id,
      sender_id,
      message_type,
      body,
      reply_to_message_id,
      quote_snapshot
    )
    VALUES (
      p_conversation_id,
      v_user_id,
      'text'::public.conversation_message_type,
      v_body,
      p_reply_to_message_id,
      v_quote_snapshot
    )
    RETURNING id INTO v_message_id;

    UPDATE public.project_group_conversations
    SET updated_at = now()
    WHERE id = p_conversation_id;

    RETURN v_message_id;
  END IF;

  IF public.project_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    v_quote_snapshot := NULL;
    IF p_reply_to_message_id IS NOT NULL THEN
      SELECT * INTO v_project_reply
      FROM public.project_messages m
      WHERE m.id = p_reply_to_message_id
        AND m.conversation_id = p_conversation_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
      END IF;

      SELECT jsonb_build_object(
        'sender_id', v_project_reply.sender_id,
        'body_excerpt', public.project_message_quote_body_excerpt(v_project_reply.body),
        'message_type', v_project_reply.message_type
      )
      INTO v_quote_snapshot;
    END IF;

    INSERT INTO public.project_messages (
      conversation_id,
      sender_id,
      message_type,
      body,
      reply_to_message_id,
      quote_snapshot
    )
    VALUES (
      p_conversation_id,
      v_user_id,
      'text'::public.conversation_message_type,
      v_body,
      p_reply_to_message_id,
      v_quote_snapshot
    )
    RETURNING id INTO v_message_id;

    UPDATE public.project_conversations
    SET updated_at = now()
    WHERE id = p_conversation_id;

    RETURN v_message_id;
  END IF;

  v_quote_snapshot := NULL;
  IF p_reply_to_message_id IS NOT NULL THEN
    SELECT * INTO v_request_reply
    FROM public.request_messages m
    WHERE m.id = p_reply_to_message_id
      AND m.conversation_id = p_conversation_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'message not found' USING errcode = 'P0002';
    END IF;

    SELECT jsonb_build_object(
      'sender_id', v_request_reply.sender_id,
      'body_excerpt', public.request_message_quote_body_excerpt(v_request_reply.body, v_request_reply.id),
      'message_type', v_request_reply.message_type
    )
    INTO v_quote_snapshot;
  END IF;

  INSERT INTO public.request_messages (
    conversation_id,
    sender_id,
    message_type,
    body,
    reply_to_message_id,
    quote_snapshot
  )
  VALUES (
    p_conversation_id,
    v_user_id,
    'text'::public.conversation_message_type,
    v_body,
    p_reply_to_message_id,
    v_quote_snapshot
  )
  RETURNING id INTO v_message_id;

  RETURN v_message_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_request_messages(p_conversation_id uuid, p_limit integer DEFAULT 40, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(message_id uuid, sender_id uuid, sender_display_name text, sender_avatar_path text, message_type conversation_message_type, body text, metadata jsonb, attachments jsonb, created_at timestamp with time zone, read_at timestamp with time zone, reply_to_message_id uuid, quote_snapshot jsonb, reactions jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_limit integer := greatest(1, least(coalesce(p_limit, 40), 100));
BEGIN
  IF public.gist_group_conversation_is_previewable(p_conversation_id, v_user_id)
     OR public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RETURN QUERY
    WITH page AS (
      SELECT
        m.id,
        m.sender_id,
        m.message_type,
        CASE WHEN m.deleted_at IS NOT NULL THEN '' ELSE m.body END AS body,
        coalesce(m.metadata, '{}'::jsonb) AS metadata,
        m.created_at,
        m.read_at,
        m.reply_to_message_id,
        m.quote_snapshot
      FROM public.gist_group_messages m
      WHERE m.conversation_id = p_conversation_id
        AND (p_before IS NULL OR m.created_at < p_before)
        AND public.gist_group_message_visible_to_viewer(m.id, m.created_at, p_conversation_id, v_user_id)
      ORDER BY m.created_at DESC
      LIMIT v_limit
    ),
    reaction_agg AS (
      SELECT
        r.message_id,
        coalesce(
          jsonb_agg(
            jsonb_build_object(
              'user_id', r.user_id,
              'reaction', r.emoji,
              'emoji', r.emoji,
              'created_at', r.created_at
            )
            ORDER BY r.created_at, r.emoji
          ),
          '[]'::jsonb
        ) AS reactions
      FROM public.gist_group_message_emoji_reactions r
      WHERE r.message_id IN (SELECT page.id FROM page)
      GROUP BY r.message_id
    )
    SELECT
      page.id,
      page.sender_id,
      nullif(btrim(prof.display_name), ''),
      prof.avatar_path,
      page.message_type,
      page.body,
      page.metadata,
      public.gist_group_message_attachments_for_row(page.id),
      page.created_at,
      page.read_at,
      page.reply_to_message_id,
      page.quote_snapshot,
      coalesce(reaction_agg.reactions, '[]'::jsonb)
    FROM page
    JOIN public.profiles prof ON prof.id = page.sender_id
    LEFT JOIN reaction_agg ON reaction_agg.message_id = page.id
    ORDER BY page.created_at DESC;
    RETURN;
  END IF;

  IF v_user_id IS NULL THEN
    RETURN;
  END IF;

  IF public.project_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RETURN QUERY
    SELECT
      m.id,
      m.sender_id,
      nullif(btrim(prof.display_name), ''),
      prof.avatar_path,
      m.message_type,
      m.body,
      coalesce(m.metadata, '{}'::jsonb),
      public.project_group_message_attachments_for_row(m.id),
      m.created_at,
      m.read_at,
      m.reply_to_message_id,
      m.quote_snapshot,
      '[]'::jsonb
    FROM public.project_group_messages m
    JOIN public.profiles prof ON prof.id = m.sender_id
    WHERE m.conversation_id = p_conversation_id
      AND (p_before IS NULL OR m.created_at < p_before)
      AND (
        m.sender_id = v_user_id
        OR NOT (
          coalesce(m.metadata->>'draft_submission', '') = 'true'
          AND NOT (m.metadata ? 'submission_id')
        )
      )
    ORDER BY m.created_at DESC
    LIMIT v_limit;
    RETURN;
  END IF;

  IF public.project_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RETURN QUERY
    SELECT
      m.id,
      m.sender_id,
      nullif(btrim(prof.display_name), ''),
      prof.avatar_path,
      m.message_type,
      m.body,
      coalesce(m.metadata, '{}'::jsonb),
      public.project_message_attachments_for_row(m.id),
      m.created_at,
      m.read_at,
      m.reply_to_message_id,
      m.quote_snapshot,
      '[]'::jsonb
    FROM public.project_messages m
    JOIN public.profiles prof ON prof.id = m.sender_id
    WHERE m.conversation_id = p_conversation_id
      AND NOT (
          m.sender_id <> v_user_id
          AND EXISTS (
            SELECT 1 FROM public.project_message_attachments pa
            WHERE pa.message_id = m.id AND pa.uploaded_at IS NULL
          )
        )
      AND (p_before IS NULL OR m.created_at < p_before)
    ORDER BY m.created_at DESC
    LIMIT v_limit;
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    m.id,
    m.sender_id,
    nullif(btrim(prof.display_name), ''),
    prof.avatar_path,
    m.message_type,
    m.body,
    m.metadata,
    public.request_message_attachments_for_row(m.id),
    m.created_at,
    m.read_at,
    m.reply_to_message_id,
    m.quote_snapshot,
    '[]'::jsonb
  FROM public.request_conversations c
  JOIN public.request_messages m ON m.conversation_id = c.id
  JOIN public.profiles prof ON prof.id = m.sender_id
  WHERE c.id = p_conversation_id
    AND public.request_conversation_is_accessible(c.id, v_user_id)
    AND (p_before IS NULL OR m.created_at < p_before)
  ORDER BY m.created_at DESC
  LIMIT v_limit;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_request_message_for_viewer(p_message_id uuid)
 RETURNS TABLE(message_id uuid, sender_id uuid, sender_display_name text, message_type conversation_message_type, body text, metadata jsonb, attachments jsonb, created_at timestamp with time zone, read_at timestamp with time zone, reply_to_message_id uuid, quote_snapshot jsonb, reactions jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      m.reply_to_message_id,
      m.quote_snapshot,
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
      public.project_message_attachments_for_row(m.id),
      m.created_at,
      m.read_at,
      m.reply_to_message_id,
      m.quote_snapshot,
      '[]'::jsonb
    FROM public.project_messages m
    JOIN public.profiles prof ON prof.id = m.sender_id
    WHERE m.id = p_message_id
      AND NOT (
          m.sender_id <> v_user_id
          AND EXISTS (
            SELECT 1 FROM public.project_message_attachments pa
            WHERE pa.message_id = m.id AND pa.uploaded_at IS NULL
          )
        );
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
    m.reply_to_message_id,
    m.quote_snapshot,
    '[]'::jsonb
  FROM public.request_messages m
  JOIN public.request_conversations c ON c.id = m.conversation_id
  JOIN public.profiles prof ON prof.id = m.sender_id
  WHERE m.id = p_message_id
    AND public.request_conversation_is_accessible(c.id, v_user_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_project_assignment_submission(p_message_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := public.assert_authenticated();
  v_conversation uuid;
  v_metadata jsonb;
  v_assignment uuid;
  v_submission uuid;
  v_paths text[];
  v_note text;
  a public.project_assignments%rowtype;
BEGIN
  SELECT conversation_id, metadata, body INTO v_conversation, v_metadata, v_note
  FROM public.project_group_messages WHERE id = p_message_id AND sender_id = v_user FOR UPDATE;
  IF v_conversation IS NULL THEN
    RAISE EXCEPTION 'Could not submit deliverables. Try again.' USING errcode = '42501';
  END IF;
  IF coalesce(v_metadata->>'draft_submission', '') <> 'true' THEN
    SELECT id INTO v_submission FROM public.project_assignment_submissions
    WHERE group_message_id = p_message_id;
    IF v_submission IS NOT NULL THEN
      RETURN v_submission;
    END IF;
    RAISE EXCEPTION 'not a pending assignment submission' USING errcode = '55000';
  END IF;

  v_assignment := (v_metadata->>'assignment_id')::uuid;
  PERFORM public.project_assignment_submission_assert_may_submit(v_assignment, v_user);

  IF EXISTS (SELECT 1 FROM public.project_group_message_attachments
             WHERE message_id = p_message_id AND sender_id = v_user AND uploaded_at IS NULL) THEN
    PERFORM public.complete_request_message_with_attachments(p_message_id);
  END IF;
  SELECT coalesce(array_agg(storage_path ORDER BY created_at), '{}'::text[]) INTO v_paths
  FROM public.project_group_message_attachments
  WHERE message_id = p_message_id AND sender_id = v_user AND uploaded_at IS NOT NULL;
  IF nullif(btrim(v_note), '') IS NULL AND cardinality(v_paths) < 1 THEN
    RAISE EXCEPTION 'Add a message or at least one file' USING errcode = '22023';
  END IF;

  INSERT INTO public.project_assignment_submissions
    (assignment_id, submitted_by, note, evidence_paths, group_message_id)
  VALUES (v_assignment, v_user, nullif(btrim(v_note), ''), v_paths, p_message_id)
  RETURNING id INTO v_submission;

  SELECT * INTO a FROM public.project_assignments WHERE id = v_assignment;
  -- Keep the message marked so the team chat can show it as a submission.
  UPDATE public.project_group_messages SET updated_at = now(), metadata = jsonb_build_object(
    'kind', 'project_assignment_submission', 'submission_id', v_submission::text,
    'assignment_id', v_assignment::text, 'project_id', a.project_id::text,
    'assignment_title', coalesce(
      (SELECT title FROM public.project_assignment_terms WHERE id = a.active_terms_id), ''))
  WHERE id = p_message_id;
  SELECT * INTO a FROM public.project_assignments WHERE id = v_assignment;

  PERFORM public.append_project_group_assignment_system_message(
    v_conversation, 'assignment_submitted:' || v_submission::text,
    format('%s says the work is done', public._project_name(v_user)), v_user,
    jsonb_build_object('submission_id', v_submission::text, 'assignment_id', v_assignment::text,
      'project_id', a.project_id::text,
      'assignment_title', coalesce(
        (SELECT title FROM public.project_assignment_terms WHERE id = a.active_terms_id), '')));
  UPDATE public.project_group_conversations SET updated_at = now() WHERE id = v_conversation;

  PERFORM public._project_log(a.project_id, v_user, 'work_submitted',
    public._project_name(v_user, 'A worker') || ' submitted work', false, v_user,
    jsonb_build_object('assignment_id', a.id, 'submission_id', v_submission));
  PERFORM public._project_notify(a.creator_id, a.project_id, 'project_submission:' || v_submission::text,
    'project_work_update', 'Work submitted',
    public._project_name(v_user, 'Your worker') || ' submitted work for you to review.',
    format('/project/%s/assignment/%s', a.project_id, a.id), v_user);
  RETURN v_submission;
END;
$function$;

CREATE OR REPLACE FUNCTION public.request_project_assignment_revision(p_submission_id uuid, p_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := public.assert_authenticated();
  a public.project_assignments%rowtype;
  v_revision uuid;
  v_conversation uuid;
BEGIN
  SELECT a2.* INTO a FROM public.project_assignments a2
  JOIN public.project_assignment_submissions s ON s.assignment_id = a2.id
  WHERE s.id = p_submission_id AND a2.creator_id = v_user;
  IF a.id IS NULL THEN
    RAISE EXCEPTION 'submission not found' USING errcode = 'P0002';
  END IF;
  PERFORM public._project_lock(a.project_id);
  IF public.project_assignment_pending_submission_id(a.id) IS DISTINCT FROM p_submission_id
     OR public.project_assignment_open_payment_decision_id(a.id) IS NOT NULL THEN
    RAISE EXCEPTION 'this submission can no longer be sent back' USING errcode = '55000';
  END IF;
  IF char_length(coalesce(p_note, '')) > 500 THEN
    RAISE EXCEPTION 'note must be 500 characters or fewer' USING errcode = '22023';
  END IF;
  v_revision := public._project_send_back(p_submission_id, v_user, p_note);

  v_conversation := public.ensure_project_group_conversation(a.project_id);
  INSERT INTO public.project_group_messages (conversation_id, sender_id, message_type, body, metadata)
  VALUES (v_conversation, v_user, 'text',
    coalesce(nullif(btrim(p_note), ''), 'Please update the work and submit again.'),
    jsonb_build_object('kind', 'project_revision_request', 'submission_id', p_submission_id::text,
      'assignment_id', a.id::text, 'project_id', a.project_id::text,
      'assignment_title', coalesce(
        (SELECT title FROM public.project_assignment_terms WHERE id = a.active_terms_id), '')));
  UPDATE public.project_group_conversations SET updated_at = now() WHERE id = v_conversation;
  RETURN v_revision;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_chat_message_reply(p_message_id uuid, p_reply_to_message_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := public.assert_authenticated();
BEGIN
  UPDATE public.project_group_messages AS own SET
    reply_to_message_id = parent.id,
    quote_snapshot = jsonb_build_object('sender_id', parent.sender_id,
      'body_excerpt', left(coalesce(nullif(btrim(parent.body), ''), 'Attachment'), 160),
      'message_type', parent.message_type)
  FROM public.project_group_messages AS parent
  WHERE own.id = p_message_id AND own.sender_id = v_user AND own.reply_to_message_id IS NULL
    AND parent.id = p_reply_to_message_id AND parent.conversation_id = own.conversation_id;
  UPDATE public.project_messages AS own SET
    reply_to_message_id = parent.id,
    quote_snapshot = jsonb_build_object('sender_id', parent.sender_id,
      'body_excerpt', left(coalesce(nullif(btrim(parent.body), ''), 'Attachment'), 160),
      'message_type', parent.message_type)
  FROM public.project_messages AS parent
  WHERE own.id = p_message_id AND own.sender_id = v_user AND own.reply_to_message_id IS NULL
    AND parent.id = p_reply_to_message_id AND parent.conversation_id = own.conversation_id;
  UPDATE public.request_messages AS own SET
    reply_to_message_id = parent.id,
    quote_snapshot = jsonb_build_object('sender_id', parent.sender_id,
      'body_excerpt', left(coalesce(nullif(btrim(parent.body), ''), 'Attachment'), 160),
      'message_type', parent.message_type)
  FROM public.request_messages AS parent
  WHERE own.id = p_message_id AND own.sender_id = v_user AND own.reply_to_message_id IS NULL
    AND parent.id = p_reply_to_message_id AND parent.conversation_id = own.conversation_id;
  UPDATE public.gist_group_messages AS own SET
    reply_to_message_id = parent.id,
    quote_snapshot = jsonb_build_object('sender_id', parent.sender_id,
      'body_excerpt', left(coalesce(nullif(btrim(parent.body), ''), 'Attachment'), 160),
      'message_type', parent.message_type)
  FROM public.gist_group_messages AS parent
  WHERE own.id = p_message_id AND own.sender_id = v_user AND own.reply_to_message_id IS NULL
    AND parent.id = p_reply_to_message_id AND parent.conversation_id = own.conversation_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.set_chat_message_reply(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_chat_message_reply(uuid, uuid) TO authenticated;

-- Mark submissions that were sent before this change.
UPDATE public.project_group_messages m SET metadata = jsonb_build_object(
  'kind', 'project_assignment_submission', 'submission_id', s.id::text,
  'assignment_id', a.id::text, 'project_id', a.project_id::text,
  'assignment_title', coalesce(
    (SELECT title FROM public.project_assignment_terms WHERE id = a.active_terms_id), ''))
FROM public.project_assignment_submissions s
JOIN public.project_assignments a ON a.id = s.assignment_id
WHERE s.group_message_id = m.id AND m.metadata IS NULL;
