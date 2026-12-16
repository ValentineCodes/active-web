CREATE OR REPLACE FUNCTION public.conversation_sending_allowed_for_participant(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT
    CASE
      WHEN public.gist_group_active_member(p_conversation_id, p_user_id) THEN
        public.gist_chat_sending_allowed(p_conversation_id)
      WHEN public.gist_group_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        false
      WHEN public.project_group_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        true
      WHEN public.project_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        public.project_conversation_sending_allowed_for_participant(p_conversation_id, p_user_id)
      ELSE
        public.conversation_sending_allowed_for_participant_request(p_conversation_id, p_user_id)
    END;
$$;