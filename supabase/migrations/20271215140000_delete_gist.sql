-- Owner-only gist deletion (hard delete; child rows cascade).

CREATE OR REPLACE FUNCTION public.delete_gist(p_gist_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  IF p_gist_id IS NULL THEN
    RAISE EXCEPTION 'gist not found' USING errcode = 'P0002';
  END IF;

  DELETE FROM public.gists g
  WHERE g.id = p_gist_id
    AND g.author_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'gist not found' USING errcode = 'P0002';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_gist(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_gist(uuid) TO authenticated;