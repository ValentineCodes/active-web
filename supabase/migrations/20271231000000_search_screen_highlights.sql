-- Search screen: top workers and top gists, readable by guests like the rest of discovery.

CREATE OR REPLACE FUNCTION public.list_top_workers(p_limit integer DEFAULT 10)
RETURNS TABLE(
  user_id uuid,
  username text,
  display_name text,
  avatar_path text,
  rating_average numeric,
  rating_count integer,
  jobs_completed integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  WITH viewer AS (
    SELECT public.optional_onboarded_viewer_id() AS user_id
  )
  SELECT
    p.id,
    p.username::text,
    p.display_name,
    p.avatar_path,
    p.rating_average,
    p.rating_count,
    p.jobs_completed
  FROM viewer
  JOIN public.profiles p ON TRUE
  WHERE p.username IS NOT NULL
    AND p.display_name IS NOT NULL
    AND p.jobs_completed > 0
    AND (
      viewer.user_id IS NULL
      OR NOT public.users_block_each_other(viewer.user_id, p.id)
    )
  ORDER BY p.rating_average DESC NULLS LAST, p.jobs_completed DESC, p.id
  LIMIT LEAST(GREATEST(coalesce(p_limit, 10), 1), 30);
$$;

CREATE OR REPLACE FUNCTION public.list_top_gists(p_limit integer DEFAULT 5)
RETURNS TABLE(
  gist_id uuid,
  title text,
  feel public.gist_post_feel,
  location_label text,
  posted_at timestamptz,
  chat_message_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  WITH viewer AS (
    SELECT public.optional_onboarded_viewer_id() AS user_id
  )
  SELECT
    g.id,
    g.title,
    g.feel,
    g.location_label,
    g.created_at,
    public.gist_chat_message_count(g.id) AS chat_message_count
  FROM viewer
  JOIN public.gists g ON TRUE
  WHERE (
    viewer.user_id IS NULL
    OR NOT public.users_block_each_other(viewer.user_id, g.author_id)
  )
  ORDER BY chat_message_count DESC, g.created_at DESC
  LIMIT LEAST(GREATEST(coalesce(p_limit, 5), 1), 20);
$$;

REVOKE ALL ON FUNCTION public.list_top_workers(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_top_gists(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_top_workers(integer) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_top_gists(integer) TO anon, authenticated, service_role;
