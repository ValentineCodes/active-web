-- Expose response time for worker's pending project response (ExistingResponseCard).

DROP FUNCTION IF EXISTS public.get_my_project_response(uuid);

CREATE OR REPLACE FUNCTION public.get_my_project_response(p_project_id uuid)
RETURNS TABLE(
  assignment_id uuid,
  message text,
  compensation_major numeric,
  proposed_delivery_duration_value integer,
  proposed_delivery_duration_unit public.delivery_duration_unit,
  status public.project_assignment_status,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  RETURN QUERY
  SELECT
    a.id,
    btrim(t.description),
    public.kobo_to_ngn_major(a.compensation_total_kobo),
    t.proposed_delivery_duration_value,
    t.proposed_delivery_duration_unit,
    a.status,
    a.created_at
  FROM public.project_assignments a
  JOIN public.project_assignment_terms t ON t.id = a.active_terms_id
  WHERE a.project_id = p_project_id
    AND a.worker_id = v_user_id
    AND a.status IN (
      'offered'::public.project_assignment_status,
      'terms_negotiation'::public.project_assignment_status
    )
    AND t.proposed_by = v_user_id
    AND t.creator_agreed_at IS NULL
  ORDER BY a.updated_at DESC
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_project_response(uuid) TO authenticated;