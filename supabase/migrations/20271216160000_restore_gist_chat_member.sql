-- Owner restores a previously removed gist group chat member.

CREATE OR REPLACE FUNCTION public.restore_gist_chat_member(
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
    status = 'active'::public.gist_chat_member_status,
    removed_at = NULL,
    removed_by = NULL
  FROM public.gist_group_conversations c
  WHERE c.gist_id = p_gist_id
    AND m.conversation_id = c.id
    AND m.user_id = p_user_id
    AND m.is_owner_admin IS NOT TRUE
    AND m.status = 'removed'::public.gist_chat_member_status;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_gist_chat_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.restore_gist_chat_member(uuid, uuid) TO authenticated;