-- Submitting work with files.
-- 1. An upload that may overwrite (a retry) needs to read its own reserved file, which was only
--    readable once finished, so every submission upload was refused.
ALTER POLICY "read conversation media when allowed" ON storage.objects
  USING (bucket_id = 'conversation-media'
    AND (public.can_read_conversation_media(name) OR public.can_write_conversation_media(name)));

-- 2. The draft row that holds the files while they upload must not show anywhere as a message.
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
      -- An unfinished submission is not a message yet, not even for its sender.
      AND NOT (coalesce(m.metadata->>'draft_submission', '') = 'true' AND NOT (coalesce(m.metadata, '{}'::jsonb) ? 'submission_id'))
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
    WHERE m.id = p_message_id
      AND NOT (coalesce(m.metadata->>'draft_submission', '') = 'true' AND NOT (coalesce(m.metadata, '{}'::jsonb) ? 'submission_id'));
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

CREATE OR REPLACE FUNCTION public.list_my_message_conversations()
 RETURNS TABLE(conversation_id uuid, conversation_kind message_conversation_kind, context_id uuid, title text, thumbnail_path text, counterparty_display_name text, counterparty_avatar_path text, counterparty_avatar_captured_in_app boolean, counterparty_identity_verified boolean, latest_message_body text, latest_message_at timestamp with time zone, latest_message_sender_id uuid, latest_message_sender_display_name text, unread_count integer, messaging_enabled boolean, updated_at timestamp with time zone, gist_feel gist_post_feel, viewer_gist_chat_blocked boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        AND NOT (coalesce(m.metadata->>'draft_submission', '') = 'true' AND NOT (coalesce(m.metadata, '{}'::jsonb) ? 'submission_id'))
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
$function$;

CREATE OR REPLACE FUNCTION public.project_group_unread_count(p_conversation_id uuid, p_user_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT count(*)::integer
  FROM public.project_group_messages m
  WHERE m.conversation_id = p_conversation_id
    AND m.sender_id <> p_user_id
    AND m.read_at IS NULL
    AND NOT (coalesce(m.metadata->>'draft_submission', '') = 'true' AND NOT (coalesce(m.metadata, '{}'::jsonb) ? 'submission_id'))
    AND public.project_group_conversation_is_accessible(p_conversation_id, p_user_id);
$function$;

-- 3. Clearing an abandoned draft must remove its file rows first, or a retry is refused.
CREATE OR REPLACE FUNCTION public.discard_project_assignment_submission_drafts(p_assignment_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := public.assert_onboarded();
  v_drafts uuid[];
BEGIN
  SELECT coalesce(array_agg(m.id), '{}'::uuid[]) INTO v_drafts
  FROM public.project_group_messages m
  JOIN public.project_group_conversations g ON g.id = m.conversation_id
  JOIN public.project_assignments a ON a.project_id = g.project_id
  WHERE a.id = p_assignment_id AND a.worker_id = v_user AND m.sender_id = v_user
    AND m.metadata->>'draft_submission' = 'true' AND NOT (m.metadata ? 'submission_id')
    AND (m.metadata->>'assignment_id')::uuid = p_assignment_id;

  DELETE FROM public.project_group_message_attachments WHERE message_id = ANY (v_drafts);
  DELETE FROM public.project_group_messages WHERE id = ANY (v_drafts);
END;
$function$;
