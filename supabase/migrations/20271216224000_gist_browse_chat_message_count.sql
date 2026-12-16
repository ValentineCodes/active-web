-- Gist detail: expose total group chat messages on browse_gist (replaces participant count).

CREATE OR REPLACE FUNCTION public.gist_chat_message_count(p_gist_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT count(*)::integer
  FROM public.gist_group_conversations c
  JOIN public.gist_group_messages m ON m.conversation_id = c.id
  WHERE c.gist_id = p_gist_id
    AND m.deleted_at IS NULL;
$$;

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
  chat_message_count integer,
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
    public.gist_chat_message_count(g.id),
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

REVOKE ALL ON FUNCTION public.gist_chat_message_count(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gist_chat_message_count(uuid) TO anon, authenticated, service_role;