-- Gist group chat (replaces gist comments), core schema and APIs.

-- ---------------------------------------------------------------------------
-- Drop gist comments
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.browse_gist_comments(uuid, timestamptz, integer);
DROP FUNCTION IF EXISTS public.create_gist_comment(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.update_gist_comment(uuid, text);
DROP FUNCTION IF EXISTS public.delete_gist_comment(uuid);
DROP FUNCTION IF EXISTS public.set_gist_comment_pinned(uuid, uuid, boolean);
DROP FUNCTION IF EXISTS public.set_gist_comment_viewer_reaction(uuid, public.gist_viewer_reaction);
DROP TABLE IF EXISTS public.gist_comment_reactions;
DROP TABLE IF EXISTS public.gist_comments;

-- ---------------------------------------------------------------------------
-- Enums and tables
-- ---------------------------------------------------------------------------

CREATE TYPE public.gist_chat_access_mode AS ENUM (
  'open',
  'approval_required',
  'closed'
);

CREATE TYPE public.gist_chat_member_status AS ENUM (
  'active',
  'left',
  'pending',
  'removed'
);

CREATE TYPE public.gist_chat_viewer_membership AS ENUM (
  'none',
  'pending',
  'active',
  'removed'
);

CREATE TYPE public.message_conversation_kind AS ENUM (
  'request',
  'project_prehandshake',
  'project_group',
  'gist_group'
);

ALTER TYPE public.marketplace_content_subject_type ADD VALUE IF NOT EXISTS 'gist_chat_message';

CREATE TABLE public.gist_group_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gist_id uuid NOT NULL UNIQUE REFERENCES public.gists (id) ON DELETE CASCADE,
  access_mode public.gist_chat_access_mode NOT NULL DEFAULT 'open'::public.gist_chat_access_mode,
  previous_access_mode public.gist_chat_access_mode,
  pinned_message_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.gist_group_conversation_members (
  conversation_id uuid NOT NULL REFERENCES public.gist_group_conversations (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  status public.gist_chat_member_status NOT NULL,
  is_owner_admin boolean NOT NULL DEFAULT false,
  joined_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  removed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX gist_group_members_user_idx
  ON public.gist_group_conversation_members (user_id, joined_at DESC);

CREATE TABLE public.gist_group_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.gist_group_conversations (id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  message_type public.conversation_message_type NOT NULL DEFAULT 'text'::public.conversation_message_type,
  body text NOT NULL,
  metadata jsonb,
  reply_to_message_id uuid REFERENCES public.gist_group_messages (id) ON DELETE SET NULL,
  quote_snapshot jsonb,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CONSTRAINT gist_group_messages_body_check CHECK (char_length(body) <= 2000)
);

CREATE INDEX gist_group_messages_conversation_created_idx
  ON public.gist_group_messages (conversation_id, created_at DESC);

ALTER TABLE public.gist_group_conversations
  ADD CONSTRAINT gist_group_conversations_pinned_message_fkey
  FOREIGN KEY (pinned_message_id) REFERENCES public.gist_group_messages (id) ON DELETE SET NULL;

CREATE TABLE public.gist_group_message_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.gist_group_messages (id) ON DELETE RESTRICT,
  conversation_id uuid NOT NULL REFERENCES public.gist_group_conversations (id) ON DELETE RESTRICT,
  sender_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  storage_path text NOT NULL UNIQUE,
  file_name text,
  mime_type text NOT NULL,
  file_size bigint,
  attachment_type public.conversation_attachment_type NOT NULL,
  uploaded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gist_group_message_attachments_file_size_check CHECK (
    file_size IS NULL OR file_size >= 0
  )
);

CREATE INDEX gist_group_message_attachments_message_idx
  ON public.gist_group_message_attachments (message_id);

CREATE TABLE public.gist_group_message_reactions (
  message_id uuid NOT NULL REFERENCES public.gist_group_messages (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  reaction public.gist_viewer_reaction NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

ALTER TABLE public.gist_group_conversations OWNER TO postgres;
ALTER TABLE public.gist_group_conversation_members OWNER TO postgres;
ALTER TABLE public.gist_group_messages OWNER TO postgres;
ALTER TABLE public.gist_group_message_attachments OWNER TO postgres;
ALTER TABLE public.gist_group_message_reactions OWNER TO postgres;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.ensure_gist_group_conversation(p_gist_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_conversation_id uuid;
  v_author_id uuid;
BEGIN
  SELECT g.author_id INTO v_author_id
  FROM public.gists g
  WHERE g.id = p_gist_id;

  IF v_author_id IS NULL THEN
    RAISE EXCEPTION 'gist not found' USING errcode = 'P0002';
  END IF;

  INSERT INTO public.gist_group_conversations (gist_id)
  VALUES (p_gist_id)
  ON CONFLICT (gist_id) DO NOTHING;

  SELECT id INTO v_conversation_id
  FROM public.gist_group_conversations
  WHERE gist_id = p_gist_id;

  INSERT INTO public.gist_group_conversation_members (
    conversation_id,
    user_id,
    status,
    is_owner_admin
  )
  VALUES (
    v_conversation_id,
    v_author_id,
    'active'::public.gist_chat_member_status,
    true
  )
  ON CONFLICT (conversation_id, user_id) DO UPDATE
    SET is_owner_admin = true
    WHERE public.gist_group_conversation_members.is_owner_admin IS DISTINCT FROM true;

  RETURN v_conversation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.gist_group_active_member(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gist_group_conversation_members m
    WHERE m.conversation_id = p_conversation_id
      AND m.user_id = p_user_id
      AND m.status = 'active'::public.gist_chat_member_status
  );
$$;

CREATE OR REPLACE FUNCTION public.gist_group_conversation_is_accessible(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT public.gist_group_active_member(p_conversation_id, p_user_id);
$$;

CREATE OR REPLACE FUNCTION public.gist_group_conversation_for_gist(
  p_gist_id uuid,
  p_user_id uuid
)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT c.id
  FROM public.gist_group_conversations c
  WHERE c.gist_id = p_gist_id
    AND public.gist_group_active_member(c.id, p_user_id)
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.gist_chat_sending_allowed(p_conversation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT coalesce(
    (
      SELECT gc.access_mode <> 'closed'::public.gist_chat_access_mode
      FROM public.gist_group_conversations gc
      WHERE gc.id = p_conversation_id
    ),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.gist_group_unread_count(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT count(*)::integer
  FROM public.gist_group_messages m
  WHERE m.conversation_id = p_conversation_id
    AND m.sender_id <> p_user_id
    AND m.read_at IS NULL
    AND m.deleted_at IS NULL
    AND public.gist_group_conversation_is_accessible(p_conversation_id, p_user_id);
$$;

CREATE OR REPLACE FUNCTION public.gist_group_message_attachments_for_row(p_message_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT coalesce(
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
      ORDER BY a.created_at, a.id
    ),
    '[]'::jsonb
  )
  FROM public.gist_group_message_attachments a
  WHERE a.message_id = p_message_id
    AND a.uploaded_at IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.gist_group_message_reactions_for_row(p_message_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'user_id', r.user_id,
        'reaction', r.reaction
      )
      ORDER BY r.created_at
    ),
    '[]'::jsonb
  )
  FROM public.gist_group_message_reactions r
  WHERE r.message_id = p_message_id;
$$;

CREATE OR REPLACE FUNCTION public.gist_chat_participant_count(p_gist_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT count(*)::integer
  FROM public.gist_group_conversations c
  JOIN public.gist_group_conversation_members m ON m.conversation_id = c.id
  WHERE c.gist_id = p_gist_id
    AND m.status = 'active'::public.gist_chat_member_status;
$$;

CREATE OR REPLACE FUNCTION public.gist_chat_viewer_membership_for_gist(
  p_gist_id uuid,
  p_user_id uuid
)
RETURNS public.gist_chat_viewer_membership
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_status public.gist_chat_member_status;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN 'none'::public.gist_chat_viewer_membership;
  END IF;

  SELECT m.status
  INTO v_status
  FROM public.gist_group_conversations c
  JOIN public.gist_group_conversation_members m
    ON m.conversation_id = c.id
   AND m.user_id = p_user_id
  WHERE c.gist_id = p_gist_id;

  IF NOT FOUND THEN
    RETURN 'none'::public.gist_chat_viewer_membership;
  END IF;

  RETURN CASE v_status
    WHEN 'active'::public.gist_chat_member_status THEN 'active'::public.gist_chat_viewer_membership
    WHEN 'pending'::public.gist_chat_member_status THEN 'pending'::public.gist_chat_viewer_membership
    WHEN 'removed'::public.gist_chat_member_status THEN 'removed'::public.gist_chat_viewer_membership
    ELSE 'none'::public.gist_chat_viewer_membership
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_gist_group_owner_admin(
  p_gist_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.gist_group_conversations c
    JOIN public.gist_group_conversation_members m ON m.conversation_id = c.id
    WHERE c.gist_id = p_gist_id
      AND m.user_id = p_user_id
      AND m.is_owner_admin
  ) THEN
    RAISE EXCEPTION 'forbidden' USING errcode = '42501';
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- create_gist: provision chat
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_gist(
  p_title text,
  p_body jsonb,
  p_summary text,
  p_feel public.gist_post_feel,
  p_latitude double precision,
  p_longitude double precision,
  p_location_label text,
  p_attachment_path text DEFAULT NULL,
  p_video_path text DEFAULT NULL,
  p_video_poster_path text DEFAULT NULL,
  p_video_duration_ms integer DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_location extensions.geography := public.assert_coordinates(p_latitude, p_longitude);
  v_title text := btrim(p_title);
  v_summary text := coalesce(p_summary, '');
  v_gist_id uuid;
BEGIN
  IF char_length(v_title) < 3 OR char_length(v_title) > 120 THEN
    RAISE EXCEPTION 'title must be between 3 and 120 characters' USING errcode = '22023';
  END IF;

  IF char_length(v_summary) > 4000 THEN
    RAISE EXCEPTION 'summary is too long' USING errcode = '22023';
  END IF;

  IF p_body IS NULL OR jsonb_typeof(p_body) <> 'object' THEN
    RAISE EXCEPTION 'body must be a json object' USING errcode = '22023';
  END IF;

  IF p_attachment_path IS NOT NULL AND btrim(p_attachment_path) <> '' THEN
    PERFORM public.assert_request_media_draft_path(v_user_id, p_attachment_path);
  END IF;

  PERFORM public.assert_gist_post_video_input(
    v_user_id,
    p_video_path,
    p_video_poster_path,
    p_video_duration_ms
  );

  IF p_location_label IS NULL OR char_length(btrim(p_location_label)) < 2 THEN
    RAISE EXCEPTION 'location label is required' USING errcode = '22023';
  END IF;

  INSERT INTO public.gists (
    author_id,
    title,
    body,
    summary,
    feel,
    location_label,
    location,
    attachment_path,
    video_path,
    video_poster_path,
    video_duration_ms
  )
  VALUES (
    v_user_id,
    v_title,
    p_body,
    v_summary,
    p_feel,
    btrim(p_location_label),
    v_location,
    nullif(btrim(p_attachment_path), ''),
    nullif(btrim(p_video_path), ''),
    nullif(btrim(p_video_poster_path), ''),
    p_video_duration_ms
  )
  RETURNING id INTO v_gist_id;

  PERFORM public.ensure_gist_group_conversation(v_gist_id);

  RETURN v_gist_id;
END;
$$;

-- Backfill chats for existing gists
INSERT INTO public.gist_group_conversations (gist_id)
SELECT g.id FROM public.gists g
ON CONFLICT (gist_id) DO NOTHING;

INSERT INTO public.gist_group_conversation_members (
  conversation_id,
  user_id,
  status,
  is_owner_admin
)
SELECT c.id, g.author_id, 'active'::public.gist_chat_member_status, true
FROM public.gists g
JOIN public.gist_group_conversations c ON c.gist_id = g.id
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- browse_gist: chat summary (no comments)
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.browse_gist(uuid, double precision, double precision);

CREATE OR REPLACE FUNCTION public.browse_gist(
  p_gist_id uuid,
  p_latitude double precision,
  p_longitude double precision
)
RETURNS TABLE(
  gist_id uuid,
  title text,
  body jsonb,
  summary text,
  feel public.gist_post_feel,
  location_label text,
  latitude double precision,
  longitude double precision,
  distance_m integer,
  author_id uuid,
  author_display_name text,
  author_avatar_path text,
  attachment_path text,
  video_path text,
  video_poster_path text,
  video_duration_ms integer,
  posted_at timestamptz,
  like_count integer,
  dislike_count integer,
  viewer_reaction public.gist_viewer_reaction,
  chat_conversation_id uuid,
  chat_participant_count integer,
  viewer_chat_membership public.gist_chat_viewer_membership,
  chat_access_mode public.gist_chat_access_mode,
  chat_messaging_enabled boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  WITH viewer AS (
    SELECT
      public.optional_onboarded_viewer_id() AS user_id,
      public.assert_coordinates(p_latitude, p_longitude) AS location
  )
  SELECT
    g.id,
    g.title,
    g.body,
    g.summary,
    g.feel,
    g.location_label,
    extensions.ST_Y(g.location::extensions.geometry),
    extensions.ST_X(g.location::extensions.geometry),
    public.bucket_distance_m(extensions.ST_Distance(g.location, viewer.location)),
    g.author_id,
    p.display_name,
    p.avatar_path,
    g.attachment_path,
    g.video_path,
    g.video_poster_path,
    g.video_duration_ms,
    g.created_at,
    g.like_count,
    g.dislike_count,
    gr.reaction,
    gc.id,
    public.gist_chat_participant_count(g.id),
    public.gist_chat_viewer_membership_for_gist(g.id, viewer.user_id),
    gc.access_mode,
    gc.access_mode <> 'closed'::public.gist_chat_access_mode
  FROM viewer
  JOIN public.gists g ON g.id = p_gist_id
  JOIN public.profiles p ON p.id = g.author_id
  JOIN public.gist_group_conversations gc ON gc.gist_id = g.id
  LEFT JOIN public.gist_reactions gr
    ON gr.gist_id = g.id
    AND gr.user_id = viewer.user_id
  WHERE (
    viewer.user_id IS NULL
    OR NOT public.users_block_each_other(viewer.user_id, g.author_id)
  );
$$;

REVOKE ALL ON FUNCTION public.browse_gist(uuid, double precision, double precision) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.browse_gist(uuid, double precision, double precision) TO anon, authenticated, service_role;