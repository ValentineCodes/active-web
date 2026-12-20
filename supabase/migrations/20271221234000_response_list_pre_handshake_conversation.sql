-- Expose pre-handshake thread ids so response cards can show per-row unread badges.

DROP FUNCTION IF EXISTS public.list_request_responses(uuid);

CREATE OR REPLACE FUNCTION public.list_request_responses(p_request_id uuid)
RETURNS TABLE(
  response_id uuid,
  responder_id uuid,
  display_name text,
  avatar_path text,
  bio text,
  rating_average numeric,
  rating_count integer,
  jobs_completed integer,
  completion_percent integer,
  phone_verified boolean,
  identity_verified boolean,
  message text,
  quoted_amount numeric,
  distance_m integer,
  status public.response_status,
  created_at timestamp with time zone,
  expires_at timestamp with time zone,
  proposed_delivery_at timestamp with time zone,
  proposed_delivery_timezone text,
  proposed_delivery_duration_seconds bigint,
  proposed_delivery_duration_value integer,
  proposed_delivery_duration_unit public.delivery_duration_unit,
  responder_available boolean,
  pre_handshake_conversation_id uuid
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT
    rr.id,
    rr.responder_id,
    p.display_name,
    p.avatar_path,
    p.bio,
    p.rating_average,
    p.rating_count,
    p.jobs_completed,
    public.provider_completion_percent(p.id) AS completion_percent,
    p.phone IS NOT NULL AS phone_verified,
    public.user_marketplace_identity_verified(p.id) AS identity_verified,
    rr.message,
    rr.quoted_amount,
    rr.distance_m,
    rr.status,
    rr.created_at,
    rr.expires_at,
    rr.proposed_delivery_at,
    rr.proposed_delivery_timezone,
    rr.proposed_delivery_duration_seconds,
    rr.proposed_delivery_duration_value,
    rr.proposed_delivery_duration_unit,
    NOT public.provider_selection_conflicts(rr.responder_id, r.id) AS responder_available,
    rc.id AS pre_handshake_conversation_id
  FROM public.requests r
  JOIN public.request_responses rr ON rr.request_id = r.id
  JOIN public.profiles p ON p.id = rr.responder_id
  LEFT JOIN public.request_conversations rc ON rc.response_id = rr.id
  WHERE r.id = p_request_id
    AND r.requester_id = public.assert_authenticated()
    AND rr.status IN (
      'pending'::public.response_status,
      'accepted'::public.response_status,
      'declined'::public.response_status
    )
  ORDER BY
    CASE rr.status
      WHEN 'accepted'::public.response_status THEN 0
      WHEN 'pending'::public.response_status THEN 1
      WHEN 'declined'::public.response_status THEN 2
      ELSE 3
    END,
    rr.created_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.list_request_responses(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_request_responses(uuid) TO service_role;

DROP FUNCTION IF EXISTS public.list_project_responses(uuid, integer, integer);

CREATE OR REPLACE FUNCTION public.list_project_responses(
  p_project_id uuid,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  assignment_id uuid,
  worker_id uuid,
  display_name text,
  avatar_path text,
  bio text,
  rating_average numeric,
  rating_count integer,
  completion_percent integer,
  identity_verified boolean,
  message text,
  quoted_amount numeric,
  status public.project_assignment_status,
  created_at timestamptz,
  proposed_delivery_duration_value integer,
  proposed_delivery_duration_unit public.delivery_duration_unit,
  proposed_delivery_at timestamptz,
  proposed_delivery_timezone text,
  responder_available boolean,
  terms_proposed_by uuid,
  creator_may_review boolean,
  open_accept_vote_proposal_id uuid,
  project_requires_contributor_governance boolean,
  pre_handshake_conversation_id uuid
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_limit integer := LEAST(GREATEST(coalesce(p_limit, 50), 1), 50);
  v_offset integer := GREATEST(coalesce(p_offset, 0), 0);
  v_is_creator boolean;
  v_is_contributor boolean;
  v_governance boolean;
BEGIN
  PERFORM public.assert_may_view_project(p_project_id, v_user_id);

  SELECT p.creator_id = v_user_id INTO v_is_creator
  FROM public.projects p
  WHERE p.id = p_project_id;

  SELECT EXISTS (
    SELECT 1
    FROM public.project_contributions pc
    WHERE pc.project_id = p_project_id
      AND pc.contributor_id = v_user_id
  )
  INTO v_is_contributor;

  IF NOT (v_is_creator OR v_is_contributor) THEN
    RETURN;
  END IF;

  v_governance := public.project_requires_contributor_governance(p_project_id);

  RETURN QUERY
  SELECT
    a.id,
    a.worker_id,
    p.display_name,
    p.avatar_path,
    p.bio,
    p.rating_average,
    p.rating_count,
    public.provider_completion_percent(p.id) AS completion_percent,
    public.user_marketplace_identity_verified(p.id) AS identity_verified,
    nullif(btrim(t.description), ''),
    public.kobo_to_ngn_major(a.compensation_total_kobo),
    a.status,
    a.created_at,
    t.proposed_delivery_duration_value,
    t.proposed_delivery_duration_unit,
    a.due_at,
    NULL::text,
    true,
    t.proposed_by,
    (
      v_is_creator
      AND public.project_worker_response_awaiting_creator_review(a.id)
      AND public.project_assignment_open_vote_proposal_id(
        a.id,
        'accept_worker_response'::public.project_vote_proposal_kind,
        NULL
      ) IS NULL
    ),
    public.project_assignment_open_vote_proposal_id(
      a.id,
      'accept_worker_response'::public.project_vote_proposal_kind,
      NULL
    ),
    v_governance,
    pc.id AS pre_handshake_conversation_id
  FROM public.project_assignments a
  JOIN public.project_assignment_terms t ON t.id = a.active_terms_id
  JOIN public.profiles p ON p.id = a.worker_id
  LEFT JOIN public.project_conversations pc ON pc.assignment_id = a.id
  WHERE a.project_id = p_project_id
    AND a.status <> 'cancelled'::public.project_assignment_status
  ORDER BY
    CASE a.status
      WHEN 'offered'::public.project_assignment_status THEN 0
      WHEN 'terms_negotiation'::public.project_assignment_status THEN 1
      WHEN 'accepted'::public.project_assignment_status THEN 2
      WHEN 'commenced'::public.project_assignment_status THEN 3
      WHEN 'completed'::public.project_assignment_status THEN 4
      ELSE 5
    END,
    a.created_at DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

GRANT EXECUTE ON FUNCTION public.list_project_responses(uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_project_responses(uuid, integer, integer) TO service_role;