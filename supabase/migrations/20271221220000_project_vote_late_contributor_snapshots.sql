-- Late contributors join open vote electorates on contribute; notify creator on external contributions.

CREATE OR REPLACE FUNCTION public.project_vote_refresh_proposal_total_weight(p_proposal_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_total bigint;
BEGIN
  SELECT coalesce(sum(s.weight_kobo), 0)
  INTO v_total
  FROM public.project_vote_voter_snapshots s
  WHERE s.proposal_id = p_proposal_id;

  UPDATE public.project_vote_proposals
  SET total_weight_kobo = v_total
  WHERE id = p_proposal_id;
END;
$$;

CREATE OR REPLACE FUNCTION public._notify_project_vote_contributor_needed(
  p_proposal_id uuid,
  p_contributor_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_proposal public.project_vote_proposals%rowtype;
  v_kind_label text;
  v_body text;
BEGIN
  IF p_contributor_id IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_proposal
  FROM public.project_vote_proposals
  WHERE id = p_proposal_id;

  IF v_proposal.id IS NULL OR p_contributor_id = v_proposal.initiated_by THEN
    RETURN;
  END IF;

  v_kind_label := CASE v_proposal.kind
    WHEN 'accept_worker_response'::public.project_vote_proposal_kind THEN 'Accept a worker response'
    WHEN 'release_payment'::public.project_vote_proposal_kind THEN 'Release payment for delivered work'
    ELSE 'Project decision'
  END;

  v_body := format(
    'Vote within 24 hours. No vote counts as approval. %s',
    v_kind_label
  );

  PERFORM public.create_notification(
    p_contributor_id,
    'project_vote:' || p_proposal_id::text || ':' || p_contributor_id::text,
    'project_vote_requested'::public.notification_type,
    'Contributor vote needed',
    v_body,
    format('/project/%s?tab=decisions', v_proposal.project_id),
    NULL,
    NULL,
    NULL,
    NULL,
    v_proposal.initiated_by,
    jsonb_build_object(
      'project_id', v_proposal.project_id,
      'proposal_id', p_proposal_id,
      'kind', v_proposal.kind
    ),
    true
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.project_vote_sync_contributor_open_votes(
  p_project_id uuid,
  p_contributor_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_weight bigint;
  v_had_snapshot boolean;
  rec record;
BEGIN
  IF p_project_id IS NULL OR p_contributor_id IS NULL THEN
    RETURN;
  END IF;

  IF NOT public.project_requires_contributor_governance(p_project_id) THEN
    RETURN;
  END IF;

  SELECT w.weight_kobo
  INTO v_weight
  FROM public.project_contributor_weights(p_project_id) AS w(contributor_id, weight_kobo)
  WHERE w.contributor_id = p_contributor_id;

  IF v_weight IS NULL OR v_weight <= 0 THEN
    RETURN;
  END IF;

  FOR rec IN
    SELECT vp.id AS proposal_id
    FROM public.project_vote_proposals vp
    WHERE vp.project_id = p_project_id
      AND vp.status = 'open'::public.project_vote_proposal_status
      AND now() < vp.closes_at
  LOOP
    SELECT EXISTS (
      SELECT 1
      FROM public.project_vote_voter_snapshots s
      WHERE s.proposal_id = rec.proposal_id
        AND s.contributor_id = p_contributor_id
    )
    INTO v_had_snapshot;

    INSERT INTO public.project_vote_voter_snapshots (proposal_id, contributor_id, weight_kobo)
    VALUES (rec.proposal_id, p_contributor_id, v_weight)
    ON CONFLICT (proposal_id, contributor_id) DO UPDATE
    SET weight_kobo = EXCLUDED.weight_kobo;

    PERFORM public.project_vote_refresh_proposal_total_weight(rec.proposal_id);

    IF NOT v_had_snapshot THEN
      PERFORM public._notify_project_vote_contributor_needed(rec.proposal_id, p_contributor_id);
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public._notify_project_creator_external_contribution(
  p_contribution_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_row public.project_contributions%rowtype;
  v_creator_id uuid;
  v_contributor_name text;
  v_amount_text text;
  v_body text;
BEGIN
  SELECT * INTO v_row
  FROM public.project_contributions
  WHERE id = p_contribution_id;

  IF v_row.id IS NULL THEN
    RETURN;
  END IF;

  SELECT p.creator_id INTO v_creator_id
  FROM public.projects p
  WHERE p.id = v_row.project_id;

  IF v_creator_id IS NULL OR v_row.contributor_id = v_creator_id THEN
    RETURN;
  END IF;

  SELECT coalesce(nullif(btrim(prof.display_name), ''), 'Someone')
  INTO v_contributor_name
  FROM public.profiles prof
  WHERE prof.id = v_row.contributor_id;

  v_amount_text := trim(
    to_char(public.kobo_to_ngn_major(v_row.amount_kobo), 'FM999,999,999,990')
  );

  v_body := format(
    '%s contributed ₦%s to your project',
    v_contributor_name,
    v_amount_text
  );

  PERFORM public.create_notification(
    v_creator_id,
    'project_contribution:' || p_contribution_id::text,
    'project_contribution_received'::public.notification_type,
    'New contribution',
    v_body,
    format('/project/%s', v_row.project_id),
    NULL,
    NULL,
    NULL,
    NULL,
    v_row.contributor_id,
    jsonb_build_object(
      'project_id', v_row.project_id,
      'contribution_id', p_contribution_id,
      'amount_kobo', v_row.amount_kobo
    ),
    true
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.project_vote_snapshot_proposal(p_proposal_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_project_id uuid;
BEGIN
  SELECT project_id INTO v_project_id
  FROM public.project_vote_proposals
  WHERE id = p_proposal_id;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'vote proposal not found' USING errcode = 'P0002';
  END IF;

  INSERT INTO public.project_vote_voter_snapshots (proposal_id, contributor_id, weight_kobo)
  SELECT p_proposal_id, w.contributor_id, w.weight_kobo
  FROM public.project_contributor_weights(v_project_id) AS w(contributor_id, weight_kobo);

  PERFORM public.project_vote_refresh_proposal_total_weight(p_proposal_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.contribute_to_project(
  p_project_id uuid,
  p_amount_major numeric,
  p_idempotency_key text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_project public.projects%rowtype;
  v_pool public.project_funding_pools%rowtype;
  v_amount_kobo bigint;
  v_reference text;
  v_contribution_id uuid;
  v_tx_id uuid;
  v_remaining bigint;
BEGIN
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'idempotency key is required' USING errcode = '22023';
  END IF;

  v_amount_kobo := public.ngn_major_to_kobo(p_amount_major);
  IF v_amount_kobo <= 0 THEN
    RAISE EXCEPTION 'contribution amount must be positive' USING errcode = '22023';
  END IF;

  v_reference := 'project_contribution:' || p_idempotency_key;

  IF EXISTS (
    SELECT 1 FROM public.project_contributions pc WHERE pc.wallet_reference = v_reference
  ) THEN
    RETURN (SELECT pc.id FROM public.project_contributions pc WHERE pc.wallet_reference = v_reference);
  END IF;

  PERFORM public.evaluate_project_funding_status(p_project_id);

  SELECT * INTO v_project FROM public.projects WHERE id = p_project_id FOR UPDATE;
  IF v_project.id IS NULL THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;

  PERFORM public.assert_may_contribute_to_project(p_project_id, v_user_id);

  IF v_project.funding_status IN (
    'unsuccessful'::public.project_funding_status,
    'fully_funded'::public.project_funding_status,
    'not_open'::public.project_funding_status
  ) THEN
    RAISE EXCEPTION 'project is not accepting contributions' USING errcode = '55000';
  END IF;

  IF v_project.funding_deadline_at IS NOT NULL AND now() >= v_project.funding_deadline_at THEN
    PERFORM public.evaluate_project_funding_status(p_project_id);
    RAISE EXCEPTION 'funding deadline has passed' USING errcode = '55000';
  END IF;

  IF v_amount_kobo < v_project.min_contribution_kobo THEN
    RAISE EXCEPTION 'contribution is below the minimum' USING errcode = '55000';
  END IF;

  SELECT * INTO v_pool FROM public.project_funding_pools WHERE project_id = p_project_id FOR UPDATE;

  v_remaining := v_project.budget_total_kobo - v_pool.contributed_total_kobo;
  IF v_amount_kobo > v_remaining THEN
    RAISE EXCEPTION 'contribution would exceed the project budget' USING errcode = '55000';
  END IF;

  v_tx_id := public.wallet_debit_available_kobo(
    v_reference,
    v_user_id,
    v_amount_kobo,
    'project_contribution'::public.wallet_transaction_type,
    'Project contribution',
    NULL,
    jsonb_build_object('project_id', p_project_id)
  );

  UPDATE public.wallet_transactions
  SET project_id = p_project_id
  WHERE id = v_tx_id;

  INSERT INTO public.project_contributions (
    project_id,
    contributor_id,
    amount_kobo,
    wallet_reference
  )
  VALUES (p_project_id, v_user_id, v_amount_kobo, v_reference)
  RETURNING id INTO v_contribution_id;

  UPDATE public.project_funding_pools
  SET contributed_total_kobo = contributed_total_kobo + v_amount_kobo
  WHERE project_id = p_project_id;

  PERFORM public.evaluate_project_funding_status(p_project_id);
  PERFORM public.project_vote_sync_contributor_open_votes(p_project_id, v_user_id);
  PERFORM public._notify_project_creator_external_contribution(v_contribution_id);

  RETURN v_contribution_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.notification_type_should_push(
  p_type public.notification_type
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$
  SELECT p_type = ANY (
    ARRAY[
      'response_received'::public.notification_type,
      'new_responses'::public.notification_type,
      'request_expiring'::public.notification_type,
      'request_expired'::public.notification_type,
      'request_awaiting_review'::public.notification_type,
      'response_accepted'::public.notification_type,
      'response_not_selected'::public.notification_type,
      'completion_requested'::public.notification_type,
      'payment_secured'::public.notification_type,
      'funds_returned'::public.notification_type,
      'payment_released'::public.notification_type,
      'payment_received'::public.notification_type,
      'withdrawal_submitted'::public.notification_type,
      'withdrawal_processing'::public.notification_type,
      'withdrawal_successful'::public.notification_type,
      'withdrawal_failed'::public.notification_type,
      'new_message'::public.notification_type,
      'missed_call'::public.notification_type,
      'request_cancelled'::public.notification_type,
      'helper_cancelled'::public.notification_type,
      'cancellation_confirmed'::public.notification_type,
      'problem_reported'::public.notification_type,
      'dispute_opened'::public.notification_type,
      'dispute_resolved'::public.notification_type,
      'funds_released_after_resolution'::public.notification_type,
      'rate_experience'::public.notification_type,
      'project_contributor_invited'::public.notification_type,
      'project_contribution_received'::public.notification_type,
      'project_vote_requested'::public.notification_type,
      'project_vote_passed'::public.notification_type,
      'project_vote_failed'::public.notification_type
    ]
  );
$$;