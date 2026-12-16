-- Owner restores gist group chat after closing (uses saved previous_access_mode).

CREATE OR REPLACE FUNCTION public.reopen_gist_chat(p_gist_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  PERFORM public.assert_gist_group_owner_admin(p_gist_id, v_user_id);

  UPDATE public.gist_group_conversations gc
  SET
    access_mode = coalesce(
      gc.previous_access_mode,
      'open'::public.gist_chat_access_mode
    ),
    updated_at = now()
  WHERE gc.gist_id = p_gist_id
    AND gc.access_mode = 'closed'::public.gist_chat_access_mode;
END;
$$;

REVOKE ALL ON FUNCTION public.reopen_gist_chat(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reopen_gist_chat(uuid) TO authenticated;