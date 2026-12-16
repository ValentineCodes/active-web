-- Report individual request / project pre-handshake chat messages (same flow as gist_chat_message).

ALTER TYPE public.marketplace_content_subject_type ADD VALUE IF NOT EXISTS 'request_chat_message';

CREATE OR REPLACE FUNCTION public.marketplace_content_subject_is_reportable(
  p_subject_type public.marketplace_content_subject_type,
  p_subject_id uuid,
  OUT author_id uuid,
  OUT title text
)
RETURNS record
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  IF p_subject_type = 'gist'::public.marketplace_content_subject_type THEN
    SELECT g.author_id, g.title
    INTO author_id, title
    FROM public.gists g
    WHERE g.id = p_subject_id;
    RETURN;
  END IF;

  IF p_subject_type = 'gist_chat_message'::public.marketplace_content_subject_type THEN
    SELECT m.sender_id, left(m.body, 80)
    INTO author_id, title
    FROM public.gist_group_messages m
    WHERE m.id = p_subject_id
      AND m.deleted_at IS NULL;
    RETURN;
  END IF;

  IF p_subject_type = 'request_chat_message'::public.marketplace_content_subject_type THEN
    SELECT m.sender_id, left(m.body, 80)
    INTO author_id, title
    FROM public.request_messages m
    WHERE m.id = p_subject_id
      AND m.message_type <> 'system'::public.conversation_message_type;
    RETURN;
  END IF;

  IF p_subject_type = 'request'::public.marketplace_content_subject_type THEN
    SELECT r.requester_id, r.title
    INTO author_id, title
    FROM public.requests r
    WHERE r.id = p_subject_id
      AND r.status = 'posted'::public.request_status
      AND r.expires_at > now()
      AND r.offered_amount IS NOT NULL
      AND r.offered_amount > 0
      AND r.payment_status IN (
        'not_required'::public.payment_status,
        'locked'::public.payment_status
      );
    RETURN;
  END IF;

  SELECT pr.creator_id, pr.title
  INTO author_id, title
  FROM public.projects pr
  WHERE pr.id = p_subject_id
    AND pr.status = 'live'::public.project_status
    AND pr.funding_visibility = 'public'::public.project_funding_visibility
    AND pr.funding_status IN (
      'open'::public.project_funding_status,
      'target_met'::public.project_funding_status,
      'fully_funded'::public.project_funding_status
    );
END;
$$;