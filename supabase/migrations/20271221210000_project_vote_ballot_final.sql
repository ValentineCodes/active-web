-- Each contributor may cast only one ballot per proposal (no updates).

CREATE OR REPLACE FUNCTION public.cast_project_vote_ballot(
  p_proposal_id uuid,
  p_vote boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_weight bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.project_vote_proposals vp
    WHERE vp.id = p_proposal_id
      AND vp.status = 'open'::public.project_vote_proposal_status
      AND now() < vp.closes_at
  ) THEN
    RAISE EXCEPTION 'vote is closed' USING errcode = '55000';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.project_vote_ballots b
    WHERE b.proposal_id = p_proposal_id
      AND b.voter_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'ballot already cast' USING errcode = '55000';
  END IF;

  SELECT s.weight_kobo INTO v_weight
  FROM public.project_vote_voter_snapshots s
  WHERE s.proposal_id = p_proposal_id
    AND s.contributor_id = v_user_id;

  IF v_weight IS NULL THEN
    RAISE EXCEPTION 'you are not eligible to vote on this proposal' USING errcode = '55000';
  END IF;

  INSERT INTO public.project_vote_ballots (proposal_id, voter_id, vote, weight_kobo)
  VALUES (p_proposal_id, v_user_id, p_vote, v_weight);
END;
$$;