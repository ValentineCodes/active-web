-- Decisions tab: pass-threshold flag for UI + creator early finalize when tally passes.

CREATE OR REPLACE FUNCTION public.finalize_open_project_vote_proposal_if_passing(p_proposal_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_creator_id uuid;
  v_yes bigint;
  v_no bigint;
BEGIN
  SELECT p.creator_id
  INTO v_creator_id
  FROM public.project_vote_proposals vp
  JOIN public.projects p ON p.id = vp.project_id
  WHERE vp.id = p_proposal_id
    AND vp.status = 'open'::public.project_vote_proposal_status
    AND now() < vp.closes_at;

  IF v_creator_id IS NULL THEN
    RAISE EXCEPTION 'vote proposal not found or closed' USING errcode = 'P0002';
  END IF;

  IF v_creator_id <> v_user_id THEN
    RAISE EXCEPTION 'only the project creator may finalize this vote' USING errcode = '55000';
  END IF;

  SELECT t.yes_weight_kobo, t.no_weight_kobo
  INTO v_yes, v_no
  FROM public.project_vote_compute_tally(p_proposal_id) AS t(yes_weight_kobo, no_weight_kobo);

  IF v_yes < v_no THEN
    RAISE EXCEPTION 'vote has not reached the pass threshold' USING errcode = '55000';
  END IF;

  PERFORM public._resolve_project_vote_proposal(p_proposal_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.finalize_open_project_vote_proposal_if_passing(uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.list_open_project_vote_proposals(uuid);

CREATE OR REPLACE FUNCTION public.list_open_project_vote_proposals(p_project_id uuid)
RETURNS TABLE(
  proposal_id uuid,
  kind public.project_vote_proposal_kind,
  assignment_id uuid,
  milestone_id uuid,
  closes_at timestamptz,
  worker_display_name text,
  compensation_total_kobo bigint,
  message text,
  proposed_delivery_at timestamptz,
  total_weight_kobo bigint,
  yes_weight_kobo bigint,
  no_weight_kobo bigint,
  viewer_weight_kobo bigint,
  viewer_ballot boolean,
  viewer_may_vote boolean,
  viewer_is_creator boolean,
  viewer_is_funded_contributor boolean,
  is_passing_threshold boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_is_creator boolean;
BEGIN
  PERFORM public.assert_may_view_project(p_project_id, v_user_id);

  SELECT p.creator_id = v_user_id
  INTO v_is_creator
  FROM public.projects p
  WHERE p.id = p_project_id;

  IF NOT v_is_creator
     AND NOT EXISTS (
       SELECT 1
       FROM public.project_contributions pc
       WHERE pc.project_id = p_project_id
         AND pc.contributor_id = v_user_id
         AND pc.amount_kobo - pc.refunded_kobo > 0
     ) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    vp.id,
    vp.kind,
    vp.assignment_id,
    vp.milestone_id,
    vp.closes_at,
    wprof.display_name,
    a.compensation_total_kobo,
    coalesce(nullif(btrim(t.description), ''), sub.note, ''),
    t.due_at,
    vp.total_weight_kobo,
    coalesce((
      SELECT sum(ballot.weight_kobo)::bigint
      FROM public.project_vote_ballots ballot
      WHERE ballot.proposal_id = vp.id
        AND ballot.vote = true
    ), 0::bigint),
    coalesce((
      SELECT sum(ballot.weight_kobo)::bigint
      FROM public.project_vote_ballots ballot
      WHERE ballot.proposal_id = vp.id
        AND ballot.vote = false
    ), 0::bigint),
    snap.weight_kobo,
    b.vote,
    (
      vp.status = 'open'::public.project_vote_proposal_status
      AND now() < vp.closes_at
      AND snap.weight_kobo IS NOT NULL
      AND b.voter_id IS NULL
    ),
    v_is_creator,
    (snap.weight_kobo IS NOT NULL),
    (eff.yes_weight_kobo >= eff.no_weight_kobo)
  FROM public.project_vote_proposals vp
  JOIN public.project_assignments a ON a.id = vp.assignment_id
  JOIN public.project_assignment_terms t ON t.id = a.active_terms_id
  JOIN public.profiles wprof ON wprof.id = a.worker_id
  LEFT JOIN public.project_assignment_submissions sub ON sub.id = vp.submission_id
  LEFT JOIN public.project_vote_voter_snapshots snap
    ON snap.proposal_id = vp.id
   AND snap.contributor_id = v_user_id
  LEFT JOIN public.project_vote_ballots b
    ON b.proposal_id = vp.id
   AND b.voter_id = v_user_id
  CROSS JOIN LATERAL public.project_vote_compute_tally(vp.id) AS eff(yes_weight_kobo, no_weight_kobo)
  WHERE vp.project_id = p_project_id
    AND vp.status = 'open'::public.project_vote_proposal_status
    AND now() < vp.closes_at
  ORDER BY vp.closes_at ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.list_open_project_vote_proposals(uuid) TO authenticated;