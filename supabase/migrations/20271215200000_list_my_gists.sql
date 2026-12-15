-- Profile hub: list the signed-in user's gists (newest first).

CREATE OR REPLACE FUNCTION public.list_my_gists(
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  gist_id uuid,
  title text,
  summary text,
  feel public.gist_post_feel,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_limit integer := LEAST(GREATEST(coalesce(p_limit, 20), 1), 50);
  v_offset integer := GREATEST(coalesce(p_offset, 0), 0);
BEGIN
  RETURN QUERY
  SELECT
    g.id,
    g.title,
    g.summary,
    g.feel,
    g.created_at
  FROM public.gists g
  WHERE g.author_id = v_user_id
  ORDER BY g.created_at DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.list_my_gists(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_my_gists(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_gists(integer, integer) TO service_role;