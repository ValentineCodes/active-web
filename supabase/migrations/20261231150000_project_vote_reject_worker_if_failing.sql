-- Creator: finalize a failing open accept vote (no majority) and reject the worker response.

CREATE OR REPLACE FUNCTION public.reject_worker_for_failing_open_vote(
  p_proposal_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_creator_id uuid;
  v_assignment_id uuid;
  v_kind public.project_vote_proposal_kind;
  v_yes bigint;
  v_no bigint;
BEGIN
  SELECT p.creator_id, vp.assignment_id, vp.kind
  INTO v_creator_id, v_assignment_id, v_kind
  FROM public.project_vote_proposals vp
  JOIN public.projects p ON p.id = vp.project_id
  WHERE vp.id = p_proposal_id
    AND vp.status = 'open'::public.project_vote_proposal_status
    AND now() < vp.closes_at;

  IF v_creator_id IS NULL THEN
    RAISE EXCEPTION 'vote proposal not found or closed' USING errcode = 'P0002';
  END IF;

  IF v_creator_id <> v_user_id THEN
    RAISE EXCEPTION 'only the project creator may reject this worker' USING errcode = '55000';
  END IF;

  IF v_kind <> 'accept_worker_response'::public.project_vote_proposal_kind THEN
    RAISE EXCEPTION 'this action only applies to accept-worker votes' USING errcode = '55000';
  END IF;

  SELECT t.yes_weight_kobo, t.no_weight_kobo
  INTO v_yes, v_no
  FROM public.project_vote_compute_tally(p_proposal_id) AS t(yes_weight_kobo, no_weight_kobo);

  IF v_yes >= v_no THEN
    RAISE EXCEPTION 'vote has not failed; contributor no votes are not a majority' USING errcode = '55000';
  END IF;

  PERFORM public._resolve_project_vote_proposal(p_proposal_id);
  PERFORM public.reject_project_worker_response(v_assignment_id, p_reason);
END;
$$;

GRANT EXECUTE ON FUNCTION public.reject_worker_for_failing_open_vote(uuid, text) TO authenticated;