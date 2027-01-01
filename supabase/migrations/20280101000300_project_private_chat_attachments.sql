-- File sharing in private project chats, which had no attachment storage at all:
-- every upload was refused. Also accepts WebM, which in-browser video compression
-- produces where MP4 recording is unavailable.

create table public.project_message_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.project_messages (id) on delete cascade,
  conversation_id uuid not null references public.project_conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  storage_path text not null unique,
  file_name text,
  mime_type text not null,
  file_size bigint,
  attachment_type public.conversation_attachment_type not null,
  uploaded_at timestamptz,
  created_at timestamptz not null default now()
);

create index project_message_attachments_message_idx on public.project_message_attachments (message_id);
create index project_message_attachments_conversation_idx on public.project_message_attachments (conversation_id);

alter table public.project_message_attachments enable row level security;
revoke all on public.project_message_attachments from anon, authenticated;
grant select on public.project_message_attachments to authenticated;

create policy project_message_attachments_select_participant
  on public.project_message_attachments for select to authenticated
  using (
    public.project_conversation_is_accessible(conversation_id, (select auth.uid()))
    and (uploaded_at is not null or sender_id = (select auth.uid()))
  );

alter publication supabase_realtime add table public.project_message_attachments;

update storage.buckets
set allowed_mime_types = array_append(allowed_mime_types, 'video/webm')
where id = 'conversation-media' and not ('video/webm' = any (allowed_mime_types));

create or replace function public.project_message_attachments_for_row(p_message_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'storage_path', a.storage_path,
        'file_name', a.file_name,
        'mime_type', a.mime_type,
        'file_size', a.file_size,
        'attachment_type', a.attachment_type,
        'created_at', coalesce(a.uploaded_at, a.created_at)
      )
      order by a.created_at, a.id
    ),
    '[]'::jsonb
  )
  from public.project_message_attachments a
  where a.message_id = p_message_id
    and (a.uploaded_at is not null or a.sender_id = (select auth.uid()))
    and public.project_conversation_is_accessible(a.conversation_id, (select auth.uid()));
$$;

revoke all on function public.project_message_attachments_for_row(uuid) from public, anon;

CREATE OR REPLACE FUNCTION public.conversation_attachment_mime_kind(p_mime text)
 RETURNS conversation_attachment_type
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case public.conversation_attachment_normalize_mime(p_mime)
    when 'image/jpeg' then 'image'::public.conversation_attachment_type
    when 'image/png' then 'image'::public.conversation_attachment_type
    when 'image/webp' then 'image'::public.conversation_attachment_type
    when 'image/heic' then 'image'::public.conversation_attachment_type
    when 'image/heif' then 'image'::public.conversation_attachment_type
    when 'video/mp4' then 'video'::public.conversation_attachment_type
    when 'video/quicktime' then 'video'::public.conversation_attachment_type
    when 'video/3gpp' then 'video'::public.conversation_attachment_type
    when 'video/webm' then 'video'::public.conversation_attachment_type
    when 'video/3gpp2' then 'video'::public.conversation_attachment_type
    when 'application/pdf' then 'file'::public.conversation_attachment_type
    when 'text/plain' then 'file'::public.conversation_attachment_type
    when 'text/csv' then 'file'::public.conversation_attachment_type
    when 'application/msword' then 'file'::public.conversation_attachment_type
    when 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' then 'file'::public.conversation_attachment_type
    when 'application/vnd.ms-excel' then 'file'::public.conversation_attachment_type
    when 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' then 'file'::public.conversation_attachment_type
    when 'application/rtf' then 'file'::public.conversation_attachment_type
    when 'application/vnd.oasis.opendocument.text' then 'file'::public.conversation_attachment_type
    when 'application/vnd.oasis.opendocument.spreadsheet' then 'file'::public.conversation_attachment_type
    else null
  end;
$function$;

CREATE OR REPLACE FUNCTION public.begin_request_message_with_attachments(p_conversation_id uuid, p_body text DEFAULT ''::text, p_planned_attachments jsonb DEFAULT '[]'::jsonb, p_client_send_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(message_id uuid, attachment_id uuid, storage_path text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_body text := left(btrim(p_body), 2000);
  v_message_id uuid;
  v_item jsonb;
  v_attachment_id uuid;
  v_file_name text;
  v_mime_type text;
  v_file_size bigint;
  v_attachment_type public.conversation_attachment_type;
  v_storage_path text;
  v_count integer := 0;
  v_attachment record;
BEGIN
  IF jsonb_typeof(p_planned_attachments) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
  END IF;

  IF jsonb_array_length(p_planned_attachments) < 1 THEN
    RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
  END IF;

  IF jsonb_array_length(p_planned_attachments) > 10 THEN
    RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
  END IF;

  IF v_body = '' AND jsonb_array_length(p_planned_attachments) < 1 THEN
    RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
  END IF;

  IF NOT public.request_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
  END IF;

  IF NOT public.conversation_sending_allowed(p_conversation_id) THEN
    RAISE EXCEPTION 'this conversation is read-only' USING errcode = '55000';
  END IF;

  IF public.gist_group_conversation_is_previewable(p_conversation_id, v_user_id)
     OR public.gist_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    PERFORM public.assert_conversation_users_not_blocked(p_conversation_id, v_user_id);
    PERFORM public.gist_group_activate_member_for_send(p_conversation_id, v_user_id);

    IF p_client_send_id IS NOT NULL THEN
      SELECT m.id
      INTO v_message_id
      FROM public.gist_group_messages m
      WHERE m.conversation_id = p_conversation_id
        AND m.sender_id = v_user_id
        AND m.message_type = 'text'::public.conversation_message_type
        AND m.deleted_at IS NULL
        AND m.metadata @> jsonb_build_object('client_send_id', p_client_send_id::text)
        AND NOT EXISTS (
          SELECT 1
          FROM public.gist_group_message_attachments a
          WHERE a.message_id = m.id
            AND a.uploaded_at IS NOT NULL
        );

      IF v_message_id IS NOT NULL THEN
        FOR v_attachment IN
          SELECT a.id, a.storage_path
          FROM public.gist_group_message_attachments a
          WHERE a.message_id = v_message_id
          ORDER BY a.created_at, a.id
        LOOP
          message_id := v_message_id;
          attachment_id := v_attachment.id;
          storage_path := v_attachment.storage_path;
          RETURN NEXT;
        END LOOP;
        RETURN;
      END IF;
    END IF;

    INSERT INTO public.gist_group_messages (
      conversation_id,
      sender_id,
      message_type,
      body,
      metadata
    )
    VALUES (
      p_conversation_id,
      v_user_id,
      'text'::public.conversation_message_type,
      v_body,
      CASE
        WHEN p_client_send_id IS NULL THEN NULL
        ELSE jsonb_build_object('client_send_id', p_client_send_id::text)
      END
    )
    RETURNING id INTO v_message_id;

    FOR v_item IN
      SELECT value FROM jsonb_array_elements(p_planned_attachments)
    LOOP
      v_file_name := nullif(btrim(v_item ->> 'file_name'), '');
      v_mime_type := nullif(btrim(v_item ->> 'mime_type'), '');
      v_attachment_type := (v_item ->> 'attachment_type')::public.conversation_attachment_type;

      IF v_mime_type IS NULL OR v_attachment_type IS NULL THEN
        RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
      END IF;

      IF v_item ? 'file_size' AND v_item ->> 'file_size' IS NOT NULL THEN
        v_file_size := (v_item ->> 'file_size')::bigint;
      ELSE
        v_file_size := NULL;
      END IF;

      PERFORM public.conversation_attachment_validate_planned(
        v_file_name,
        v_mime_type,
        v_file_size,
        v_attachment_type
      );

      v_attachment_id := gen_random_uuid();
      v_storage_path := public.conversation_chat_storage_path(
        v_user_id,
        p_conversation_id,
        v_message_id,
        v_attachment_id,
        coalesce(v_file_name, 'attachment')
      );

      INSERT INTO public.gist_group_message_attachments (
        id,
        message_id,
        conversation_id,
        sender_id,
        storage_path,
        file_name,
        mime_type,
        file_size,
        attachment_type,
        uploaded_at
      )
      VALUES (
        v_attachment_id,
        v_message_id,
        p_conversation_id,
        v_user_id,
        v_storage_path,
        v_file_name,
        public.conversation_attachment_normalize_mime(v_mime_type),
        v_file_size,
        v_attachment_type,
        NULL
      );

      message_id := v_message_id;
      attachment_id := v_attachment_id;
      storage_path := v_storage_path;
      RETURN NEXT;
      v_count := v_count + 1;
    END LOOP;

    IF v_count < 1 THEN
      RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
    END IF;

    UPDATE public.gist_group_conversations SET updated_at = now() WHERE id = p_conversation_id;

    RETURN;
  END IF;

  PERFORM public.assert_in_app_profile_photo(v_user_id);

  IF public.project_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    INSERT INTO public.project_group_messages (
      conversation_id,
      sender_id,
      message_type,
      body,
      metadata
    )
    VALUES (
      p_conversation_id,
      v_user_id,
      'text'::public.conversation_message_type,
      v_body,
      CASE
        WHEN p_client_send_id IS NULL THEN NULL
        ELSE jsonb_build_object('client_send_id', p_client_send_id::text)
      END
    )
    RETURNING id INTO v_message_id;

    FOR v_item IN
      SELECT value FROM jsonb_array_elements(p_planned_attachments)
    LOOP
      v_file_name := nullif(btrim(v_item ->> 'file_name'), '');
      v_mime_type := nullif(btrim(v_item ->> 'mime_type'), '');
      v_attachment_type := (v_item ->> 'attachment_type')::public.conversation_attachment_type;

      IF v_mime_type IS NULL OR v_attachment_type IS NULL THEN
        RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
      END IF;

      IF v_item ? 'file_size' AND v_item ->> 'file_size' IS NOT NULL THEN
        v_file_size := (v_item ->> 'file_size')::bigint;
      ELSE
        v_file_size := NULL;
      END IF;

      PERFORM public.conversation_attachment_validate_planned(
        v_file_name,
        v_mime_type,
        v_file_size,
        v_attachment_type
      );

      v_attachment_id := gen_random_uuid();
      v_storage_path := public.conversation_chat_storage_path(
        v_user_id,
        p_conversation_id,
        v_message_id,
        v_attachment_id,
        coalesce(v_file_name, 'attachment')
      );

      INSERT INTO public.project_group_message_attachments (
        id,
        message_id,
        conversation_id,
        sender_id,
        storage_path,
        file_name,
        mime_type,
        file_size,
        attachment_type,
        uploaded_at
      )
      VALUES (
        v_attachment_id,
        v_message_id,
        p_conversation_id,
        v_user_id,
        v_storage_path,
        v_file_name,
        public.conversation_attachment_normalize_mime(v_mime_type),
        v_file_size,
        v_attachment_type,
        NULL
      );

      message_id := v_message_id;
      attachment_id := v_attachment_id;
      storage_path := v_storage_path;
      RETURN NEXT;
      v_count := v_count + 1;
    END LOOP;

    IF v_count < 1 THEN
      RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
    END IF;

    RETURN;
  END IF;

  IF public.project_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    IF NOT public.conversation_sending_allowed_for_participant(p_conversation_id, v_user_id) THEN
      RAISE EXCEPTION 'this conversation is read-only' USING errcode = '55000';
    END IF;

    IF p_client_send_id IS NOT NULL THEN
      SELECT m.id INTO v_message_id
      FROM public.project_messages m
      WHERE m.conversation_id = p_conversation_id
        AND m.sender_id = v_user_id
        AND m.metadata @> jsonb_build_object('client_send_id', p_client_send_id::text)
        AND NOT EXISTS (
          SELECT 1 FROM public.project_message_attachments a
          WHERE a.message_id = m.id AND a.uploaded_at IS NOT NULL
        );

      IF v_message_id IS NOT NULL THEN
        FOR v_attachment IN
          SELECT a.id, a.storage_path FROM public.project_message_attachments a
          WHERE a.message_id = v_message_id
          ORDER BY a.created_at, a.id
        LOOP
          message_id := v_message_id;
          attachment_id := v_attachment.id;
          storage_path := v_attachment.storage_path;
          RETURN NEXT;
        END LOOP;
        RETURN;
      END IF;
    END IF;

    INSERT INTO public.project_messages (conversation_id, sender_id, message_type, body, metadata)
    VALUES (
      p_conversation_id,
      v_user_id,
      'text'::public.conversation_message_type,
      v_body,
      CASE
        WHEN p_client_send_id IS NULL THEN NULL
        ELSE jsonb_build_object('client_send_id', p_client_send_id::text)
      END
    )
    RETURNING id INTO v_message_id;

    FOR v_item IN
      SELECT value FROM jsonb_array_elements(p_planned_attachments)
    LOOP
      v_file_name := nullif(btrim(v_item ->> 'file_name'), '');
      v_mime_type := nullif(btrim(v_item ->> 'mime_type'), '');
      v_attachment_type := (v_item ->> 'attachment_type')::public.conversation_attachment_type;

      IF v_mime_type IS NULL OR v_attachment_type IS NULL THEN
        RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
      END IF;

      IF v_item ? 'file_size' AND v_item ->> 'file_size' IS NOT NULL THEN
        v_file_size := (v_item ->> 'file_size')::bigint;
      ELSE
        v_file_size := NULL;
      END IF;

      PERFORM public.conversation_attachment_validate_planned(
        v_file_name,
        v_mime_type,
        v_file_size,
        v_attachment_type
      );

      v_attachment_id := gen_random_uuid();
      v_storage_path := public.conversation_chat_storage_path(
        v_user_id,
        p_conversation_id,
        v_message_id,
        v_attachment_id,
        coalesce(v_file_name, 'attachment')
      );

      INSERT INTO public.project_message_attachments (
        id,
        message_id,
        conversation_id,
        sender_id,
        storage_path,
        file_name,
        mime_type,
        file_size,
        attachment_type,
        uploaded_at
      )
      VALUES (
        v_attachment_id,
        v_message_id,
        p_conversation_id,
        v_user_id,
        v_storage_path,
        v_file_name,
        public.conversation_attachment_normalize_mime(v_mime_type),
        v_file_size,
        v_attachment_type,
        NULL
      );

      message_id := v_message_id;
      attachment_id := v_attachment_id;
      storage_path := v_storage_path;
      RETURN NEXT;
      v_count := v_count + 1;
    END LOOP;

    IF v_count < 1 THEN
      RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
    END IF;
    UPDATE public.project_conversations SET updated_at = now() WHERE id = p_conversation_id;
    RETURN;
  END IF;

  IF p_client_send_id IS NOT NULL THEN
    SELECT m.id
    INTO v_message_id
    FROM public.request_messages m
    WHERE m.conversation_id = p_conversation_id
      AND m.sender_id = v_user_id
      AND m.message_type = 'text'::public.conversation_message_type
      AND m.metadata @> jsonb_build_object('client_send_id', p_client_send_id::text)
      AND NOT EXISTS (
        SELECT 1
        FROM public.request_message_attachments a
        WHERE a.message_id = m.id
          AND a.uploaded_at IS NOT NULL
      );

    IF v_message_id IS NOT NULL THEN
      FOR v_attachment IN
        SELECT a.id, a.storage_path
        FROM public.request_message_attachments a
        WHERE a.message_id = v_message_id
        ORDER BY a.created_at, a.id
      LOOP
        message_id := v_message_id;
        attachment_id := v_attachment.id;
        storage_path := v_attachment.storage_path;
        RETURN NEXT;
      END LOOP;
      RETURN;
    END IF;
  END IF;

  INSERT INTO public.request_messages (
    conversation_id,
    sender_id,
    message_type,
    body,
    metadata
  )
  VALUES (
    p_conversation_id,
    v_user_id,
    'text'::public.conversation_message_type,
    v_body,
    CASE
      WHEN p_client_send_id IS NULL THEN NULL
      ELSE jsonb_build_object('client_send_id', p_client_send_id::text)
    END
  )
  RETURNING id INTO v_message_id;

  FOR v_item IN
    SELECT value FROM jsonb_array_elements(p_planned_attachments)
  LOOP
    v_file_name := nullif(btrim(v_item ->> 'file_name'), '');
    v_mime_type := nullif(btrim(v_item ->> 'mime_type'), '');
    v_attachment_type := (v_item ->> 'attachment_type')::public.conversation_attachment_type;

    IF v_mime_type IS NULL OR v_attachment_type IS NULL THEN
      RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
    END IF;

    IF v_item ? 'file_size' AND v_item ->> 'file_size' IS NOT NULL THEN
      v_file_size := (v_item ->> 'file_size')::bigint;
    ELSE
      v_file_size := NULL;
    END IF;

    PERFORM public.conversation_attachment_validate_planned(
      v_file_name,
      v_mime_type,
      v_file_size,
      v_attachment_type
    );

    v_attachment_id := gen_random_uuid();
    v_storage_path := public.conversation_chat_storage_path(
      v_user_id,
      p_conversation_id,
      v_message_id,
      v_attachment_id,
      coalesce(v_file_name, 'attachment')
    );

    INSERT INTO public.request_message_attachments (
      id,
      message_id,
      conversation_id,
      sender_id,
      storage_path,
      file_name,
      mime_type,
      file_size,
      attachment_type,
      uploaded_at
    )
    VALUES (
      v_attachment_id,
      v_message_id,
      p_conversation_id,
      v_user_id,
      v_storage_path,
      v_file_name,
      public.conversation_attachment_normalize_mime(v_mime_type),
      v_file_size,
      v_attachment_type,
      NULL
    );

    message_id := v_message_id;
    attachment_id := v_attachment_id;
    storage_path := v_storage_path;
    RETURN NEXT;
    v_count := v_count + 1;
  END LOOP;

  IF v_count < 1 THEN
    RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_request_message_with_attachments(p_message_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_conversation_id uuid;
  v_attachment record;
  v_storage_mime text;
  v_storage_size bigint;
  v_kind public.conversation_attachment_type;
BEGIN
  SELECT m.conversation_id
  INTO v_conversation_id
  FROM public.gist_group_messages m
  WHERE m.id = p_message_id
    AND m.sender_id = v_user_id
    AND m.deleted_at IS NULL;

  IF v_conversation_id IS NOT NULL THEN
    IF NOT public.request_conversation_is_accessible(v_conversation_id, v_user_id) THEN
      RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.gist_group_message_attachments a
      WHERE a.message_id = p_message_id
        AND a.sender_id = v_user_id
        AND a.uploaded_at IS NULL
    ) THEN
      UPDATE public.gist_group_conversations SET updated_at = now() WHERE id = v_conversation_id;
      RETURN;
    END IF;

    FOR v_attachment IN
      SELECT a.id, a.storage_path, a.mime_type, a.attachment_type, a.file_size
      FROM public.gist_group_message_attachments a
      WHERE a.message_id = p_message_id
        AND a.sender_id = v_user_id
        AND a.uploaded_at IS NULL
    LOOP
      SELECT
        coalesce(
          nullif(btrim(o.metadata ->> 'mimetype'), ''),
          nullif(btrim(o.metadata ->> 'contentType'), '')
        ),
        coalesce(
          nullif(btrim(o.metadata ->> 'size'), '')::bigint,
          nullif(btrim(o.metadata ->> 'contentLength'), '')::bigint
        )
      INTO v_storage_mime, v_storage_size
      FROM storage.objects o
      WHERE o.bucket_id = 'conversation-media'
        AND o.name = v_attachment.storage_path;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
      END IF;

      v_storage_mime := coalesce(
        v_storage_mime,
        nullif(btrim(v_attachment.mime_type), '')
      );

      IF v_storage_mime IS NULL THEN
        RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
      END IF;

      v_storage_size := coalesce(v_storage_size, v_attachment.file_size);
      v_kind := public.conversation_attachment_validate_stored(
        v_storage_mime,
        v_storage_size,
        v_attachment.attachment_type
      );

      UPDATE public.gist_group_message_attachments a
      SET
        uploaded_at = now(),
        mime_type = public.conversation_attachment_normalize_mime(v_storage_mime),
        attachment_type = v_kind,
        file_size = v_storage_size
      WHERE a.id = v_attachment.id;
    END LOOP;

    UPDATE public.gist_group_conversations SET updated_at = now() WHERE id = v_conversation_id;
    RETURN;
  END IF;

  SELECT m.conversation_id
  INTO v_conversation_id
  FROM public.project_group_messages m
  WHERE m.id = p_message_id
    AND m.sender_id = v_user_id;

  IF v_conversation_id IS NOT NULL THEN
    IF NOT public.request_conversation_is_accessible(v_conversation_id, v_user_id) THEN
      RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.project_group_message_attachments a
      WHERE a.message_id = p_message_id
        AND a.sender_id = v_user_id
        AND a.uploaded_at IS NULL
    ) THEN
      UPDATE public.project_group_conversations SET updated_at = now() WHERE id = v_conversation_id;
      RETURN;
    END IF;

    FOR v_attachment IN
      SELECT a.id, a.storage_path, a.mime_type, a.attachment_type, a.file_size
      FROM public.project_group_message_attachments a
      WHERE a.message_id = p_message_id
        AND a.sender_id = v_user_id
        AND a.uploaded_at IS NULL
    LOOP
      SELECT
        coalesce(
          nullif(btrim(o.metadata ->> 'mimetype'), ''),
          nullif(btrim(o.metadata ->> 'contentType'), '')
        ),
        coalesce(
          nullif(btrim(o.metadata ->> 'size'), '')::bigint,
          nullif(btrim(o.metadata ->> 'contentLength'), '')::bigint
        )
      INTO v_storage_mime, v_storage_size
      FROM storage.objects o
      WHERE o.bucket_id = 'conversation-media'
        AND o.name = v_attachment.storage_path;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
      END IF;

      v_storage_mime := coalesce(
        v_storage_mime,
        nullif(btrim(v_attachment.mime_type), '')
      );

      IF v_storage_mime IS NULL THEN
        RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
      END IF;

      v_storage_size := coalesce(v_storage_size, v_attachment.file_size);
      v_kind := public.conversation_attachment_validate_stored(
        v_storage_mime,
        v_storage_size,
        v_attachment.attachment_type
      );

      UPDATE public.project_group_message_attachments a
      SET
        uploaded_at = now(),
        mime_type = public.conversation_attachment_normalize_mime(v_storage_mime),
        attachment_type = v_kind,
        file_size = v_storage_size
      WHERE a.id = v_attachment.id;
    END LOOP;

    UPDATE public.project_group_conversations SET updated_at = now() WHERE id = v_conversation_id;
    RETURN;
  END IF;

  SELECT m.conversation_id
  INTO v_conversation_id
  FROM public.project_messages m
  WHERE m.id = p_message_id
    AND m.sender_id = v_user_id;

  IF v_conversation_id IS NOT NULL THEN
    IF NOT public.request_conversation_is_accessible(v_conversation_id, v_user_id) THEN
      RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.project_message_attachments a
      WHERE a.message_id = p_message_id
        AND a.sender_id = v_user_id
        AND a.uploaded_at IS NULL
    ) THEN
      UPDATE public.project_conversations SET updated_at = now() WHERE id = v_conversation_id;
      RETURN;
    END IF;

    FOR v_attachment IN
      SELECT a.id, a.storage_path, a.mime_type, a.attachment_type, a.file_size
      FROM public.project_message_attachments a
      WHERE a.message_id = p_message_id
        AND a.sender_id = v_user_id
        AND a.uploaded_at IS NULL
    LOOP
      SELECT
        coalesce(
          nullif(btrim(o.metadata ->> 'mimetype'), ''),
          nullif(btrim(o.metadata ->> 'contentType'), '')
        ),
        coalesce(
          nullif(btrim(o.metadata ->> 'size'), '')::bigint,
          nullif(btrim(o.metadata ->> 'contentLength'), '')::bigint
        )
      INTO v_storage_mime, v_storage_size
      FROM storage.objects o
      WHERE o.bucket_id = 'conversation-media'
        AND o.name = v_attachment.storage_path;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
      END IF;

      v_storage_mime := coalesce(
        v_storage_mime,
        nullif(btrim(v_attachment.mime_type), '')
      );

      IF v_storage_mime IS NULL THEN
        RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
      END IF;

      v_storage_size := coalesce(v_storage_size, v_attachment.file_size);
      v_kind := public.conversation_attachment_validate_stored(
        v_storage_mime,
        v_storage_size,
        v_attachment.attachment_type
      );

      UPDATE public.project_message_attachments a
      SET
        uploaded_at = now(),
        mime_type = public.conversation_attachment_normalize_mime(v_storage_mime),
        attachment_type = v_kind,
        file_size = v_storage_size
      WHERE a.id = v_attachment.id;
    END LOOP;

    UPDATE public.project_conversations SET updated_at = now() WHERE id = v_conversation_id;
    RETURN;
  END IF;

  SELECT m.conversation_id
  INTO v_conversation_id
  FROM public.request_messages m
  WHERE m.id = p_message_id
    AND m.sender_id = v_user_id
    AND m.message_type = 'text'::public.conversation_message_type;

  IF v_conversation_id IS NULL THEN
    RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '42501';
  END IF;

  IF NOT public.request_conversation_is_accessible(v_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.request_message_attachments a
    WHERE a.message_id = p_message_id
      AND a.uploaded_at IS NULL
  ) THEN
    RETURN;
  END IF;

  FOR v_attachment IN
    SELECT a.id, a.storage_path, a.mime_type, a.attachment_type, a.file_size
    FROM public.request_message_attachments a
    WHERE a.message_id = p_message_id
      AND a.sender_id = v_user_id
      AND a.uploaded_at IS NULL
  LOOP
    SELECT
      coalesce(
        nullif(btrim(o.metadata ->> 'mimetype'), ''),
        nullif(btrim(o.metadata ->> 'contentType'), '')
      ),
      coalesce(
        nullif(btrim(o.metadata ->> 'size'), '')::bigint,
        nullif(btrim(o.metadata ->> 'contentLength'), '')::bigint
      )
    INTO v_storage_mime, v_storage_size
    FROM storage.objects o
    WHERE o.bucket_id = 'conversation-media'
      AND o.name = v_attachment.storage_path;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
    END IF;

    v_storage_mime := coalesce(
      v_storage_mime,
      nullif(btrim(v_attachment.mime_type), '')
    );

    IF v_storage_mime IS NULL THEN
      RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
    END IF;

    v_storage_size := coalesce(v_storage_size, v_attachment.file_size);

    v_kind := public.conversation_attachment_validate_stored(
      v_storage_mime,
      v_storage_size,
      v_attachment.attachment_type
    );

    UPDATE public.request_message_attachments a
    SET
      uploaded_at = now(),
      mime_type = public.conversation_attachment_normalize_mime(v_storage_mime),
      attachment_type = v_kind,
      file_size = v_storage_size
    WHERE a.id = v_attachment.id;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.abort_request_message_with_attachments(p_message_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_conversation_id uuid;
  v_metadata jsonb;
BEGIN
  SELECT m.conversation_id
  INTO v_conversation_id
  FROM public.gist_group_messages m
  WHERE m.id = p_message_id
    AND m.sender_id = v_user_id
    AND m.deleted_at IS NULL;

  IF v_conversation_id IS NOT NULL THEN
    IF NOT public.request_conversation_is_accessible(v_conversation_id, v_user_id) THEN
      RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.gist_group_message_attachments a
      WHERE a.message_id = p_message_id
        AND a.uploaded_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
    END IF;

    DELETE FROM public.gist_group_message_attachments a
    WHERE a.message_id = p_message_id
      AND a.sender_id = v_user_id;

    DELETE FROM public.gist_group_messages m
    WHERE m.id = p_message_id
      AND m.sender_id = v_user_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.gist_group_message_attachments a
        WHERE a.message_id = p_message_id
      );

    RETURN;
  END IF;

  SELECT m.conversation_id, coalesce(m.metadata, '{}'::jsonb)
  INTO v_conversation_id, v_metadata
  FROM public.project_group_messages m
  WHERE m.id = p_message_id
    AND m.sender_id = v_user_id;

  IF v_conversation_id IS NOT NULL THEN
    IF NOT public.request_conversation_is_accessible(v_conversation_id, v_user_id) THEN
      RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
    END IF;

    IF coalesce(v_metadata->>'draft_submission', '') = 'true'
       AND NOT (v_metadata ? 'submission_id') THEN
      DELETE FROM public.project_group_message_attachments a
      WHERE a.message_id = p_message_id
        AND a.sender_id = v_user_id;

      DELETE FROM public.project_group_messages m
      WHERE m.id = p_message_id
        AND m.sender_id = v_user_id;

      RETURN;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.project_group_message_attachments a
      WHERE a.message_id = p_message_id
        AND a.uploaded_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
    END IF;

    DELETE FROM public.project_group_message_attachments a
    WHERE a.message_id = p_message_id
      AND a.sender_id = v_user_id;

    DELETE FROM public.project_group_messages m
    WHERE m.id = p_message_id
      AND m.sender_id = v_user_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.project_group_message_attachments a
        WHERE a.message_id = p_message_id
      );

    RETURN;
  END IF;

  SELECT m.conversation_id INTO v_conversation_id
  FROM public.project_messages m
  WHERE m.id = p_message_id AND m.sender_id = v_user_id;

  IF v_conversation_id IS NOT NULL THEN
    IF NOT public.request_conversation_is_accessible(v_conversation_id, v_user_id) THEN
      RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.project_message_attachments a
      WHERE a.message_id = p_message_id AND a.uploaded_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
    END IF;

    -- Only a message that was waiting on files; never a sent text message.
    DELETE FROM public.project_messages m
    WHERE m.id = p_message_id
      AND m.sender_id = v_user_id
      AND EXISTS (SELECT 1 FROM public.project_message_attachments a WHERE a.message_id = m.id);

    RETURN;
  END IF;

  SELECT m.conversation_id
  INTO v_conversation_id
  FROM public.request_messages m
  WHERE m.id = p_message_id
    AND m.sender_id = v_user_id
    AND m.message_type = 'text'::public.conversation_message_type;

  IF v_conversation_id IS NULL THEN
    RETURN;
  END IF;

  IF NOT public.request_conversation_is_accessible(v_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.request_message_attachments a
    WHERE a.message_id = p_message_id
      AND a.uploaded_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
  END IF;

  DELETE FROM public.request_message_attachments a
  WHERE a.message_id = p_message_id;

  DELETE FROM public.request_messages m
  WHERE m.id = p_message_id
    AND m.sender_id = v_user_id
    AND NOT EXISTS (
      SELECT 1 FROM public.request_message_attachments a WHERE a.message_id = p_message_id
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.can_read_conversation_media(p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT exists (
    SELECT 1
    FROM public.request_message_attachments a
    WHERE a.storage_path = p_name
      AND a.uploaded_at IS NOT NULL
      AND public.request_conversation_is_accessible(a.conversation_id, (SELECT auth.uid()))
  )
  OR exists (
    SELECT 1
    FROM public.project_group_message_attachments a
    WHERE a.storage_path = p_name
      AND a.uploaded_at IS NOT NULL
      AND public.project_group_conversation_is_accessible(a.conversation_id, (SELECT auth.uid()))
  )
  OR exists (
    SELECT 1
    FROM public.project_message_attachments a
    WHERE a.storage_path = p_name
      AND a.uploaded_at IS NOT NULL
      AND public.project_conversation_is_accessible(a.conversation_id, (SELECT auth.uid()))
  )
  OR exists (
    SELECT 1
    FROM public.gist_group_message_attachments a
    WHERE a.storage_path = p_name
      AND a.uploaded_at IS NOT NULL
      AND (
        public.gist_group_conversation_is_accessible(a.conversation_id, (SELECT auth.uid()))
        OR public.gist_group_conversation_is_previewable(a.conversation_id, (SELECT auth.uid()))
      )
  )
  OR (
    (storage.foldername(p_name))[2] = 'conversations'
    AND public.request_conversation_is_accessible(
      ((storage.foldername(p_name))[3])::uuid,
      (SELECT auth.uid())
    )
  );
$function$;

CREATE OR REPLACE FUNCTION public.can_write_conversation_media(p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT exists (
    SELECT 1
    FROM public.request_message_attachments a
    WHERE a.storage_path = p_name
      AND a.sender_id = (SELECT auth.uid())
      AND a.uploaded_at IS NULL
      AND public.request_conversation_is_accessible(a.conversation_id, (SELECT auth.uid()))
      AND split_part(p_name, '/', 1) = a.sender_id::text
      AND split_part(p_name, '/', 2) = 'chat'
      AND split_part(p_name, '/', 3) = a.conversation_id::text
      AND split_part(p_name, '/', 4) = a.message_id::text
      AND split_part(p_name, '/', 5) LIKE a.id::text || '-%'
  )
  OR exists (
    SELECT 1
    FROM public.project_group_message_attachments a
    WHERE a.storage_path = p_name
      AND a.sender_id = (SELECT auth.uid())
      AND a.uploaded_at IS NULL
      AND public.project_group_conversation_is_accessible(a.conversation_id, (SELECT auth.uid()))
      AND split_part(p_name, '/', 1) = a.sender_id::text
      AND split_part(p_name, '/', 2) = 'chat'
      AND split_part(p_name, '/', 3) = a.conversation_id::text
      AND split_part(p_name, '/', 4) = a.message_id::text
      AND split_part(p_name, '/', 5) LIKE a.id::text || '-%'
  )
  OR exists (
    SELECT 1
    FROM public.project_message_attachments a
    WHERE a.storage_path = p_name
      AND a.sender_id = (SELECT auth.uid())
      AND a.uploaded_at IS NULL
      AND public.project_conversation_is_accessible(a.conversation_id, (SELECT auth.uid()))
      AND split_part(p_name, '/', 1) = a.sender_id::text
      AND split_part(p_name, '/', 2) = 'chat'
      AND split_part(p_name, '/', 3) = a.conversation_id::text
      AND split_part(p_name, '/', 4) = a.message_id::text
      AND split_part(p_name, '/', 5) LIKE a.id::text || '-%'
  )
  OR exists (
    SELECT 1
    FROM public.gist_group_message_attachments a
    WHERE a.storage_path = p_name
      AND a.sender_id = (SELECT auth.uid())
      AND a.uploaded_at IS NULL
      AND public.gist_group_conversation_is_accessible(a.conversation_id, (SELECT auth.uid()))
      AND split_part(p_name, '/', 1) = a.sender_id::text
      AND split_part(p_name, '/', 2) = 'chat'
      AND split_part(p_name, '/', 3) = a.conversation_id::text
      AND split_part(p_name, '/', 4) = a.message_id::text
      AND split_part(p_name, '/', 5) LIKE a.id::text || '-%'
  );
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
      NULL::uuid,
      NULL::jsonb,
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
      NULL::uuid,
      NULL::jsonb,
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
    NULL::uuid,
    NULL::jsonb,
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
      public.project_message_attachments_for_row(m.id),
      m.created_at,
      m.read_at,
      NULL::uuid,
      NULL::jsonb,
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
    NULL::uuid,
    NULL::jsonb,
    '[]'::jsonb
  FROM public.request_messages m
  JOIN public.request_conversations c ON c.id = m.conversation_id
  JOIN public.profiles prof ON prof.id = m.sender_id
  WHERE m.id = p_message_id
    AND public.request_conversation_is_accessible(c.id, v_user_id);
END;
$function$;

-- A file can be sent without a caption, as in the other chats.
-- Text-only messages are still refused when empty by send_request_message.
alter table public.project_messages drop constraint project_messages_body_check;
alter table public.project_messages add constraint project_messages_body_check check (char_length(body) <= 2000);
