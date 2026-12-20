-- Full-budget assignment gate, ₦100 default min contribution, unsuccessful refunds phase 1,
-- contributor votes close without auto-execute (creator execute_project_vote_proposal).

ALTER TABLE public.project_vote_proposals
  ADD COLUMN IF NOT EXISTS executed_at timestamptz;

CREATE OR REPLACE FUNCTION public.project_min_contribution_kobo()
RETURNS bigint
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$
  SELECT 10000::bigint;
$$;

DROP FUNCTION IF EXISTS public.validate_project_budget_kobo(bigint, bigint, bigint);

CREATE OR REPLACE FUNCTION public.validate_project_budget_kobo(
  p_budget_total_kobo bigint,
  p_min_contribution_kobo bigint
)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $$
BEGIN
  IF p_budget_total_kobo IS NULL OR p_budget_total_kobo <= 0 THEN
    RAISE EXCEPTION 'total budget must be positive' USING errcode = '22023';
  END IF;
  IF p_min_contribution_kobo IS NULL
     OR p_min_contribution_kobo < public.project_min_contribution_kobo() THEN
    RAISE EXCEPTION 'minimum contribution must be at least 100 naira' USING errcode = '22023';
  END IF;
  IF p_min_contribution_kobo > p_budget_total_kobo THEN
    RAISE EXCEPTION 'minimum contribution cannot exceed total budget' USING errcode = '22023';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.evaluate_project_funding_status(p_project_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_project public.projects%rowtype;
  v_pool public.project_funding_pools%rowtype;
  v_new_funding public.project_funding_status;
BEGIN
  SELECT * INTO v_project FROM public.projects WHERE id = p_project_id FOR UPDATE;
  IF v_project.id IS NULL THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;

  IF v_project.funding_status IN (
    'unsuccessful'::public.project_funding_status,
    'fully_funded'::public.project_funding_status
  ) THEN
    RETURN;
  END IF;

  IF v_project.funding_status = 'not_open'::public.project_funding_status THEN
    RETURN;
  END IF;

  SELECT * INTO v_pool FROM public.project_funding_pools WHERE project_id = p_project_id FOR UPDATE;

  IF v_pool.contributed_total_kobo >= v_project.budget_total_kobo THEN
    v_new_funding := 'fully_funded'::public.project_funding_status;
    UPDATE public.projects
    SET funding_status = v_new_funding,
        fully_funded_at = coalesce(fully_funded_at, now()),
        min_funding_target_kobo = budget_total_kobo,
        updated_at = now()
    WHERE id = p_project_id;
    RETURN;
  END IF;

  IF v_project.funding_deadline_at IS NOT NULL
     AND now() >= v_project.funding_deadline_at THEN
    UPDATE public.projects
    SET funding_status = 'unsuccessful'::public.project_funding_status,
        status = 'funding_unsuccessful'::public.project_status,
        funding_unsuccessful_at = coalesce(funding_unsuccessful_at, now()),
        updated_at = now()
    WHERE id = p_project_id
      AND funding_status <> 'unsuccessful'::public.project_funding_status;
    RETURN;
  END IF;

  IF v_project.funding_status NOT IN ('open'::public.project_funding_status) THEN
    UPDATE public.projects
    SET funding_status = 'open'::public.project_funding_status,
        updated_at = now()
    WHERE id = p_project_id
      AND funding_status = 'target_met'::public.project_funding_status;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_project_assignments_allowed(p_project_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_project public.projects%rowtype;
BEGIN
  PERFORM public.evaluate_project_funding_status(p_project_id);

  SELECT * INTO v_project FROM public.projects WHERE id = p_project_id;

  IF v_project.funding_status = 'unsuccessful'::public.project_funding_status
     OR v_project.status = 'funding_unsuccessful'::public.project_status THEN
    RAISE EXCEPTION 'project funding was unsuccessful' USING errcode = '55000';
  END IF;

  IF v_project.funding_status <> 'fully_funded'::public.project_funding_status THEN
    RAISE EXCEPTION 'project must be fully funded before workers can be assigned' USING errcode = '55000';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.project_allows_creator_edit(
  p_status public.project_status,
  p_funding_status public.project_funding_status,
  p_funding_deadline_at timestamptz,
  p_project_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO ''
AS $$
  SELECT
    p_status = 'live'::public.project_status
    AND p_funding_status = 'open'::public.project_funding_status
    AND p_funding_deadline_at IS NOT NULL
    AND p_funding_deadline_at > now()
    AND NOT EXISTS (
      SELECT 1
      FROM public.project_assignments a
      WHERE a.project_id = p_project_id
        AND a.status <> 'cancelled'::public.project_assignment_status
    )
    AND NOT public.project_has_external_contributor(p_project_id);
$$;

CREATE OR REPLACE FUNCTION public.increase_project_budget(
  p_project_id uuid,
  p_new_budget_total_major numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_project public.projects%rowtype;
  v_pool public.project_funding_pools%rowtype;
  v_new_budget bigint;
  v_floor bigint;
BEGIN
  v_new_budget := public.ngn_major_to_kobo(p_new_budget_total_major);

  SELECT * INTO v_project
  FROM public.projects
  WHERE id = p_project_id AND creator_id = v_user_id
  FOR UPDATE;

  IF v_project.id IS NULL THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;

  SELECT * INTO v_pool FROM public.project_funding_pools WHERE project_id = p_project_id FOR UPDATE;

  v_floor := greatest(v_pool.committed_compensation_kobo, v_pool.contributed_total_kobo);

  IF v_new_budget < v_floor THEN
    RAISE EXCEPTION 'budget cannot be reduced below committed or contributed amounts' USING errcode = '55000';
  END IF;

  IF v_new_budget <= v_project.budget_total_kobo THEN
    RAISE EXCEPTION 'new budget must be greater than current budget' USING errcode = '55000';
  END IF;

  PERFORM public.validate_project_budget_kobo(v_new_budget, v_project.min_contribution_kobo);

  UPDATE public.projects
  SET budget_total_kobo = v_new_budget,
      min_funding_target_kobo = v_new_budget,
      updated_at = now()
  WHERE id = p_project_id;

  PERFORM public.evaluate_project_funding_status(p_project_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.decrease_project_budget(
  p_project_id uuid,
  p_new_budget_total_major numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_project public.projects%rowtype;
  v_pool public.project_funding_pools%rowtype;
  v_new_budget bigint;
  v_floor bigint;
BEGIN
  v_new_budget := public.ngn_major_to_kobo(p_new_budget_total_major);

  SELECT * INTO v_project
  FROM public.projects
  WHERE id = p_project_id AND creator_id = v_user_id
  FOR UPDATE;

  IF v_project.id IS NULL THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;

  SELECT * INTO v_pool FROM public.project_funding_pools WHERE project_id = p_project_id FOR UPDATE;

  v_floor := greatest(v_pool.committed_compensation_kobo, v_pool.contributed_total_kobo);

  IF v_new_budget < v_floor THEN
    RAISE EXCEPTION 'budget cannot be reduced below committed or contributed amounts' USING errcode = '55000';
  END IF;

  IF v_new_budget >= v_project.budget_total_kobo THEN
    RAISE EXCEPTION 'new budget must be less than current budget' USING errcode = '55000';
  END IF;

  PERFORM public.validate_project_budget_kobo(v_new_budget, v_project.min_contribution_kobo);

  UPDATE public.projects
  SET budget_total_kobo = v_new_budget,
      min_funding_target_kobo = v_new_budget,
      updated_at = now()
  WHERE id = p_project_id;

  PERFORM public.evaluate_project_funding_status(p_project_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_project_assignment(
  p_project_id uuid,
  p_worker_id uuid,
  p_title text,
  p_description text,
  p_deliverables text,
  p_payment_structure public.payment_structure,
  p_compensation_major numeric,
  p_due_at timestamptz,
  p_milestones jsonb DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_compensation_kobo bigint;
  v_assignment_id uuid;
  v_terms_id uuid;
BEGIN
  IF p_worker_id IS NULL OR p_worker_id = v_user_id THEN
    RAISE EXCEPTION 'invalid worker' USING errcode = '22023';
  END IF;

  IF p_due_at IS NULL OR p_due_at <= now() THEN
    RAISE EXCEPTION 'due date must be in the future' USING errcode = '22023';
  END IF;

  v_compensation_kobo := public.ngn_major_to_kobo(p_compensation_major);
  IF v_compensation_kobo <= 0 THEN
    RAISE EXCEPTION 'compensation must be positive' USING errcode = '22023';
  END IF;

  IF p_payment_structure = 'milestone'::public.payment_structure THEN
    IF p_milestones IS NULL THEN
      RAISE EXCEPTION 'milestones are required' USING errcode = '22023';
    END IF;
    IF NOT public.milestone_items_sum_matches_total(p_milestones, p_compensation_major) THEN
      RAISE EXCEPTION 'milestone amounts must sum to compensation' USING errcode = '22023';
    END IF;
  ELSIF p_milestones IS NOT NULL THEN
    RAISE EXCEPTION 'milestones are only valid for milestone payment structure' USING errcode = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = p_project_id AND p.creator_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;

  INSERT INTO public.project_assignments (
    project_id,
    creator_id,
    worker_id,
    payment_structure,
    compensation_total_kobo,
    due_at
  )
  VALUES (
    p_project_id,
    v_user_id,
    p_worker_id,
    p_payment_structure,
    v_compensation_kobo,
    p_due_at
  )
  RETURNING id INTO v_assignment_id;

  INSERT INTO public.project_assignment_terms (
    assignment_id,
    version,
    title,
    description,
    deliverables,
    compensation_total_kobo,
    payment_structure,
    due_at,
    milestones_json,
    status,
    proposed_by,
    creator_agreed_at
  )
  VALUES (
    v_assignment_id,
    1,
    btrim(p_title),
    coalesce(btrim(p_description), ''),
    coalesce(btrim(p_deliverables), ''),
    v_compensation_kobo,
    p_payment_structure,
    p_due_at,
    p_milestones,
    'proposed'::public.project_assignment_terms_status,
    v_user_id,
    now()
  )
  RETURNING id INTO v_terms_id;

  UPDATE public.project_assignments
  SET active_terms_id = v_terms_id
  WHERE id = v_assignment_id;

  RETURN v_assignment_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_project_contribution_accounting(p_contribution_id uuid)
RETURNS TABLE(
  contribution_id uuid,
  project_id uuid,
  contributor_id uuid,
  gross_amount_kobo bigint,
  reserved_kobo bigint,
  refunded_kobo bigint,
  eligible_refund_kobo bigint,
  reservations_attributed boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_row public.project_contributions%rowtype;
  v_project public.projects%rowtype;
  v_attributed boolean;
  v_unsuccessful boolean;
BEGIN
  SELECT * INTO v_row
  FROM public.project_contributions pc
  WHERE pc.id = p_contribution_id;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'contribution not found' USING errcode = 'P0002';
  END IF;

  IF v_row.contributor_id <> v_user_id
     AND NOT EXISTS (
       SELECT 1 FROM public.projects p
       WHERE p.id = v_row.project_id AND p.creator_id = v_user_id
     ) THEN
    RAISE EXCEPTION 'contribution not found' USING errcode = 'P0002';
  END IF;

  SELECT * INTO v_project FROM public.projects p WHERE p.id = v_row.project_id;

  v_unsuccessful := v_project.funding_status = 'unsuccessful'::public.project_funding_status
    OR v_project.status = 'funding_unsuccessful'::public.project_status;

  v_attributed := public.project_reservations_fully_attributed(v_row.project_id);

  RETURN QUERY
  SELECT
    v_row.id,
    v_row.project_id,
    v_row.contributor_id,
    v_row.amount_kobo,
    v_row.reserved_kobo,
    v_row.refunded_kobo,
    CASE
      WHEN v_unsuccessful AND v_row.reserved_kobo = 0 THEN
        greatest(v_row.amount_kobo - v_row.reserved_kobo - v_row.refunded_kobo, 0::bigint)
      WHEN v_attributed THEN
        greatest(v_row.amount_kobo - v_row.reserved_kobo - v_row.refunded_kobo, 0::bigint)
      ELSE NULL::bigint
    END,
    v_attributed;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_project_contribution_refund(p_contribution_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_row public.project_contributions%rowtype;
  v_project public.projects%rowtype;
  v_pool public.project_funding_pools%rowtype;
  v_eligible bigint;
  v_reference text;
  v_existing uuid;
BEGIN
  IF p_contribution_id IS NULL THEN
    RAISE EXCEPTION 'contribution id is required' USING errcode = '22023';
  END IF;

  SELECT * INTO v_row
  FROM public.project_contributions pc
  WHERE pc.id = p_contribution_id
  FOR UPDATE;

  IF v_row.id IS NULL OR v_row.contributor_id <> v_user_id THEN
    RAISE EXCEPTION 'contribution not found' USING errcode = 'P0002';
  END IF;

  SELECT * INTO v_project
  FROM public.projects
  WHERE id = v_row.project_id
  FOR UPDATE;

  PERFORM public.evaluate_project_funding_status(v_row.project_id);

  SELECT * INTO v_project FROM public.projects WHERE id = v_row.project_id;

  IF v_project.funding_status <> 'unsuccessful'::public.project_funding_status
     AND v_project.status <> 'funding_unsuccessful'::public.project_status THEN
    RAISE EXCEPTION 'project funding is not eligible for refunds' USING errcode = '55000';
  END IF;

  IF v_row.reserved_kobo > 0 THEN
    RAISE EXCEPTION
      'refund is blocked while compensation is reserved from this contribution (UD-19)'
      USING errcode = '55000';
  END IF;

  v_eligible := v_row.amount_kobo - v_row.refunded_kobo;
  IF v_eligible <= 0 THEN
    RETURN;
  END IF;

  v_reference := 'project_contribution_refund:' || p_contribution_id::text;

  SELECT wt.id INTO v_existing
  FROM public.wallet_transactions wt
  WHERE wt.reference = v_reference
    AND wt.status = 'completed'::public.wallet_transaction_status;

  IF v_existing IS NOT NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_pool
  FROM public.project_funding_pools
  WHERE project_id = v_row.project_id
  FOR UPDATE;

  PERFORM public.wallet_credit_kobo(
    v_reference,
    v_user_id,
    v_eligible,
    'refund'::public.wallet_transaction_type,
    'Project contribution refund',
    NULL,
  NULL,
    jsonb_build_object('project_id', v_row.project_id, 'contribution_id', p_contribution_id)
  );

  UPDATE public.project_contributions
  SET refunded_kobo = refunded_kobo + v_eligible
  WHERE id = p_contribution_id;

  UPDATE public.project_funding_pools
  SET contributed_total_kobo = contributed_total_kobo - v_eligible
  WHERE project_id = v_row.project_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_project_refund_contributions(p_project_id uuid)
RETURNS TABLE(
  contribution_id uuid,
  amount_kobo bigint,
  refunded_kobo bigint,
  reserved_kobo bigint,
  eligible_refund_kobo bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_project public.projects%rowtype;
BEGIN
  PERFORM public.assert_may_view_project(p_project_id, v_user_id);

  SELECT * INTO v_project FROM public.projects WHERE id = p_project_id;

  PERFORM public.evaluate_project_funding_status(p_project_id);

  SELECT * INTO v_project FROM public.projects WHERE id = p_project_id;

  IF v_project.funding_status <> 'unsuccessful'::public.project_funding_status
     AND v_project.status <> 'funding_unsuccessful'::public.project_status THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    pc.id,
    pc.amount_kobo,
    pc.refunded_kobo,
    pc.reserved_kobo,
    greatest(pc.amount_kobo - pc.reserved_kobo - pc.refunded_kobo, 0::bigint)
  FROM public.project_contributions pc
  WHERE pc.project_id = p_project_id
    AND pc.contributor_id = v_user_id
    AND pc.amount_kobo - pc.refunded_kobo > 0
    AND pc.reserved_kobo = 0;
END;
$$;

GRANT EXECUTE ON FUNCTION public.list_project_refund_contributions(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public._resolve_project_vote_proposal(p_proposal_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_proposal public.project_vote_proposals%rowtype;
  v_yes bigint;
  v_no bigint;
  v_passed boolean;
  rec record;
BEGIN
  SELECT * INTO v_proposal
  FROM public.project_vote_proposals
  WHERE id = p_proposal_id
  FOR UPDATE;

  IF v_proposal.id IS NULL OR v_proposal.status <> 'open'::public.project_vote_proposal_status THEN
    RETURN;
  END IF;

  SELECT t.yes_weight_kobo, t.no_weight_kobo
  INTO v_yes, v_no
  FROM public.project_vote_compute_tally(p_proposal_id) AS t(yes_weight_kobo, no_weight_kobo);

  v_passed := v_yes >= v_no;

  UPDATE public.project_vote_proposals
  SET status = CASE
        WHEN v_passed THEN 'passed'::public.project_vote_proposal_status
        ELSE 'failed'::public.project_vote_proposal_status
      END,
      resolved_at = now(),
      yes_weight_kobo = v_yes,
      no_weight_kobo = v_no
  WHERE id = p_proposal_id;

  FOR rec IN
    SELECT s.contributor_id
    FROM public.project_vote_voter_snapshots s
    WHERE s.proposal_id = p_proposal_id
  LOOP
    PERFORM public.create_notification(
      rec.contributor_id,
      'project_vote_outcome:' || p_proposal_id::text || ':' || rec.contributor_id::text,
      CASE
        WHEN v_passed THEN 'project_vote_passed'::public.notification_type
        ELSE 'project_vote_failed'::public.notification_type
      END,
      CASE WHEN v_passed THEN 'Contributor vote passed' ELSE 'Contributor vote did not pass' END,
      CASE
        WHEN v_passed THEN 'The creator may complete this action from the Decisions tab.'
        ELSE 'The requested project action was not approved.'
      END,
      format('/project/%s?tab=decisions', v_proposal.project_id),
      NULL,
      NULL,
      NULL,
      NULL,
      v_proposal.initiated_by,
      jsonb_build_object(
        'project_id', v_proposal.project_id,
        'proposal_id', p_proposal_id,
        'passed', v_passed
      ),
      true
    );
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.execute_project_vote_proposal(p_proposal_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_proposal public.project_vote_proposals%rowtype;
  v_creator_id uuid;
  v_yes bigint;
  v_no bigint;
BEGIN
  SELECT vp.*
  INTO v_proposal
  FROM public.project_vote_proposals vp
  WHERE vp.id = p_proposal_id
  FOR UPDATE;

  SELECT p.creator_id
  INTO v_creator_id
  FROM public.projects p
  WHERE p.id = v_proposal.project_id;

  IF v_proposal.id IS NULL THEN
    RAISE EXCEPTION 'vote proposal not found' USING errcode = 'P0002';
  END IF;

  IF v_creator_id <> v_user_id THEN
    RAISE EXCEPTION 'only the project creator may execute this vote' USING errcode = '55000';
  END IF;

  IF v_proposal.executed_at IS NOT NULL THEN
    RETURN;
  END IF;

  IF v_proposal.status = 'open'::public.project_vote_proposal_status THEN
    IF now() >= v_proposal.closes_at THEN
      RAISE EXCEPTION 'vote proposal is closed' USING errcode = '55000';
    END IF;

    SELECT t.yes_weight_kobo, t.no_weight_kobo
    INTO v_yes, v_no
    FROM public.project_vote_compute_tally(p_proposal_id) AS t(yes_weight_kobo, no_weight_kobo);

    IF v_yes < v_no THEN
      RAISE EXCEPTION 'vote has not reached the pass threshold' USING errcode = '55000';
    END IF;

    PERFORM public._resolve_project_vote_proposal(p_proposal_id);

    SELECT * INTO v_proposal
    FROM public.project_vote_proposals
    WHERE id = p_proposal_id
    FOR UPDATE;
  END IF;

  IF v_proposal.status <> 'passed'::public.project_vote_proposal_status THEN
    RAISE EXCEPTION 'only passed votes can be executed' USING errcode = '55000';
  END IF;

  PERFORM set_config('active.vote_actor', v_proposal.initiated_by::text, true);
  PERFORM set_config('active.vote_finalize', p_proposal_id::text, true);

  IF v_proposal.kind = 'accept_worker_response'::public.project_vote_proposal_kind THEN
    PERFORM public._finalize_accept_project_worker_response(v_proposal.assignment_id, v_proposal.initiated_by);
  ELSE
    PERFORM public.approve_and_payout_project_assignment(
      v_proposal.assignment_id,
      v_proposal.milestone_id,
      v_proposal.payout_idempotency_key
    );
  END IF;

  UPDATE public.project_vote_proposals
  SET executed_at = now()
  WHERE id = p_proposal_id
    AND executed_at IS NULL;

  PERFORM set_config('active.vote_finalize', '', true);
  PERFORM set_config('active.vote_actor', '', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.execute_project_vote_proposal(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.finalize_open_project_vote_proposal_if_passing(p_proposal_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  PERFORM public.execute_project_vote_proposal(p_proposal_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.propose_project_vote_accept_worker_response(p_assignment_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_assignment public.project_assignments%rowtype;
  v_terms public.project_assignment_terms%rowtype;
  v_existing uuid;
  v_proposal_id uuid;
BEGIN
  SELECT a.*
  INTO v_assignment
  FROM public.project_assignments a
  JOIN public.projects p ON p.id = a.project_id
  WHERE a.id = p_assignment_id
    AND p.creator_id = v_user_id
  FOR UPDATE OF a;

  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;

  IF NOT public.project_requires_contributor_governance(v_assignment.project_id) THEN
    PERFORM public._finalize_accept_project_worker_response(p_assignment_id, v_user_id);
    RETURN NULL;
  END IF;

  v_existing := public.project_assignment_open_vote_proposal_id(
    p_assignment_id,
    'accept_worker_response'::public.project_vote_proposal_kind,
    NULL
  );
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  IF NOT public.project_worker_response_awaiting_creator_review(p_assignment_id) THEN
    RAISE EXCEPTION 'this response is no longer available for acceptance' USING errcode = '55000';
  END IF;

  SELECT * INTO v_terms
  FROM public.project_assignment_terms t
  WHERE t.id = v_assignment.active_terms_id;

  INSERT INTO public.project_vote_proposals (
    project_id,
    kind,
    initiated_by,
    assignment_id,
    assignment_terms_id,
    closes_at,
    total_weight_kobo
  )
  VALUES (
    v_assignment.project_id,
    'accept_worker_response'::public.project_vote_proposal_kind,
    v_user_id,
    p_assignment_id,
    v_terms.id,
    now() + interval '24 hours',
    0
  )
  RETURNING id INTO v_proposal_id;

  PERFORM public.project_vote_snapshot_proposal(v_proposal_id);
  PERFORM public._notify_project_vote_opened(v_proposal_id);

  RETURN v_proposal_id;
END;
$$;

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
  v_status public.project_vote_proposal_status;
  v_yes bigint;
  v_no bigint;
BEGIN
  SELECT p.creator_id, vp.assignment_id, vp.kind, vp.status
  INTO v_creator_id, v_assignment_id, v_kind, v_status
  FROM public.project_vote_proposals vp
  JOIN public.projects p ON p.id = vp.project_id
  WHERE vp.id = p_proposal_id;

  IF v_creator_id IS NULL THEN
    RAISE EXCEPTION 'vote proposal not found' USING errcode = 'P0002';
  END IF;

  IF v_creator_id <> v_user_id THEN
    RAISE EXCEPTION 'only the project creator may reject this worker' USING errcode = '55000';
  END IF;

  IF v_kind <> 'accept_worker_response'::public.project_vote_proposal_kind THEN
    RAISE EXCEPTION 'this action only applies to accept-worker votes' USING errcode = '55000';
  END IF;

  IF v_status = 'open'::public.project_vote_proposal_status AND now() < (
    SELECT closes_at FROM public.project_vote_proposals WHERE id = p_proposal_id
  ) THEN
    SELECT t.yes_weight_kobo, t.no_weight_kobo
    INTO v_yes, v_no
    FROM public.project_vote_compute_tally(p_proposal_id) AS t(yes_weight_kobo, no_weight_kobo);

    IF v_yes >= v_no THEN
      RAISE EXCEPTION 'vote has not failed; contributor no votes are not a majority' USING errcode = '55000';
    END IF;

    PERFORM public._resolve_project_vote_proposal(p_proposal_id);
  ELSIF v_status <> 'failed'::public.project_vote_proposal_status THEN
    RAISE EXCEPTION 'vote proposal has not failed' USING errcode = '55000';
  END IF;

  PERFORM public.reject_project_worker_response(v_assignment_id, p_reason);
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_submission_for_failing_open_release_vote(
  p_proposal_id uuid,
  p_note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_creator_id uuid;
  v_kind public.project_vote_proposal_kind;
  v_assignment_id uuid;
  v_submission_id uuid;
  v_project_id uuid;
  v_worker_id uuid;
  v_status public.project_vote_proposal_status;
  v_yes bigint;
  v_no bigint;
  v_note text := nullif(btrim(p_note), '');
  v_creator_name text;
  v_creator_first text;
  v_worker_name text;
  v_worker_first text;
  v_conversation_id uuid;
  v_message_id uuid;
  v_body text;
BEGIN
  IF v_note IS NOT NULL AND char_length(v_note) > 500 THEN
    RAISE EXCEPTION 'note must be 500 characters or fewer' USING errcode = '22023';
  END IF;

  SELECT p.creator_id, vp.assignment_id, vp.kind, vp.submission_id, vp.project_id, vp.status
  INTO v_creator_id, v_assignment_id, v_kind, v_submission_id, v_project_id, v_status
  FROM public.project_vote_proposals vp
  JOIN public.projects p ON p.id = vp.project_id
  WHERE vp.id = p_proposal_id;

  IF v_creator_id IS NULL THEN
    RAISE EXCEPTION 'vote proposal not found' USING errcode = 'P0002';
  END IF;

  IF v_creator_id <> v_user_id THEN
    RAISE EXCEPTION 'only the project creator may reject this submission' USING errcode = '55000';
  END IF;

  IF v_kind <> 'release_payment'::public.project_vote_proposal_kind THEN
    RAISE EXCEPTION 'this action only applies to release-payment votes' USING errcode = '55000';
  END IF;

  IF v_submission_id IS NULL THEN
    RAISE EXCEPTION 'submission not linked to vote' USING errcode = '55000';
  END IF;

  IF v_status = 'open'::public.project_vote_proposal_status AND now() < (
    SELECT closes_at FROM public.project_vote_proposals WHERE id = p_proposal_id
  ) THEN
    SELECT t.yes_weight_kobo, t.no_weight_kobo
    INTO v_yes, v_no
    FROM public.project_vote_compute_tally(p_proposal_id) AS t(yes_weight_kobo, no_weight_kobo);

    IF v_yes >= v_no THEN
      RAISE EXCEPTION 'vote has not failed; contributor no votes are not a majority' USING errcode = '55000';
    END IF;

    PERFORM public._resolve_project_vote_proposal(p_proposal_id);
  ELSIF v_status <> 'failed'::public.project_vote_proposal_status THEN
    RAISE EXCEPTION 'vote proposal has not failed' USING errcode = '55000';
  END IF;

  PERFORM public.request_project_assignment_revision(v_submission_id, coalesce(v_note, ''));

  SELECT a.worker_id INTO v_worker_id
  FROM public.project_assignments a
  WHERE a.id = v_assignment_id;

  SELECT prof.display_name INTO v_worker_name
  FROM public.profiles prof
  WHERE prof.id = v_worker_id;

  v_worker_first := coalesce(public.display_first_name(v_worker_name), 'the worker');

  v_conversation_id := public.ensure_project_group_conversation(v_project_id);

  v_message_id := public.append_project_group_assignment_system_message(
    v_conversation_id,
    'assignment_submission_not_approved:' || p_proposal_id::text,
    format(
      'Contributor votes did not approve payment for %s''s submission. They can update their work and submit again.',
      v_worker_first
    ),
    v_user_id,
    jsonb_build_object(
      'proposal_id', p_proposal_id::text,
      'submission_id', v_submission_id::text,
      'assignment_id', v_assignment_id::text,
      'project_id', v_project_id::text,
      'worker_id', v_worker_id::text
    )
  );

  IF v_message_id IS NOT NULL THEN
    UPDATE public.project_group_conversations
    SET updated_at = now()
    WHERE id = v_conversation_id;
  END IF;

  SELECT p.display_name INTO v_creator_name
  FROM public.profiles p
  WHERE p.id = v_user_id;

  v_creator_first := coalesce(public.display_first_name(v_creator_name), 'The project creator');

  IF v_note IS NOT NULL THEN
    v_body := format(
      '%s closed the contributor vote without approving payment. They said: %s Open the project assignment to resubmit your work.',
      v_creator_first,
      v_note
    );
  ELSE
    v_body := format(
      '%s closed the contributor vote without approving payment. Open the project assignment to update and resubmit your work.',
      v_creator_first
    );
  END IF;

  PERFORM public.create_notification(
    v_worker_id,
    'project_assignment:' || v_assignment_id::text || ':submission_vote_rejected:' || p_proposal_id::text,
    'project_vote_failed'::public.notification_type,
    'Submission not approved for payment',
    v_body,
    format('/project/%s/assignment/%s', v_project_id, v_assignment_id),
    NULL,
    NULL,
    NULL,
    NULL,
    v_user_id,
    jsonb_strip_nulls(
      jsonb_build_object(
        'project_id', v_project_id,
        'assignment_id', v_assignment_id,
        'proposal_id', p_proposal_id,
        'submission_id', v_submission_id,
        'note', v_note
      )
    ),
    true
  );
END;
$$;

DROP FUNCTION IF EXISTS public.list_open_project_vote_proposals(uuid);

CREATE OR REPLACE FUNCTION public.list_open_project_vote_proposals(p_project_id uuid)
RETURNS TABLE(
  proposal_id uuid,
  proposal_status public.project_vote_proposal_status,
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
  is_passing_threshold boolean,
  awaiting_creator_execution boolean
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
    vp.status,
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
    (eff.yes_weight_kobo >= eff.no_weight_kobo),
    (
      vp.status = 'passed'::public.project_vote_proposal_status
      AND vp.executed_at IS NULL
    )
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
    AND (
      (
        vp.status = 'open'::public.project_vote_proposal_status
        AND now() < vp.closes_at
      )
      OR (
        vp.status = 'passed'::public.project_vote_proposal_status
        AND vp.executed_at IS NULL
      )
    )
  ORDER BY vp.closes_at ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.list_open_project_vote_proposals(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.create_project(
  p_title text,
  p_description text DEFAULT NULL,
  p_attachment_path text DEFAULT NULL,
  p_video_path text DEFAULT NULL,
  p_video_poster_path text DEFAULT NULL,
  p_video_duration_ms integer DEFAULT NULL,
  p_tag_ids uuid[] DEFAULT '{}'::uuid[],
  p_funding_visibility public.project_funding_visibility DEFAULT 'invite_only'::public.project_funding_visibility,
  p_budget_total_major numeric DEFAULT NULL,
  p_min_funding_target_major numeric DEFAULT NULL,
  p_min_contribution_major numeric DEFAULT NULL,
  p_funding_deadline_local_date date DEFAULT NULL,
  p_funding_deadline_local_time time DEFAULT NULL,
  p_funding_timezone text DEFAULT 'Africa/Lagos',
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_location_label text DEFAULT NULL,
  p_source_project_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_project_id uuid;
  v_budget bigint;
  v_min_contribution bigint;
  v_deadline timestamptz;
  v_location extensions.geography;
  v_location_label text;
  v_source public.projects%rowtype;
  v_min_major numeric;
BEGIN
  PERFORM public.assert_premium_project_creation_entitlement(v_user_id);

  IF p_latitude IS NULL OR p_longitude IS NULL THEN
    RAISE EXCEPTION 'project location coordinates are required' USING errcode = '22023';
  END IF;

  v_location_label := nullif(btrim(p_location_label), '');
  IF v_location_label IS NULL THEN
    RAISE EXCEPTION 'project location label is required' USING errcode = '22023';
  END IF;

  v_location := public.assert_coordinates(p_latitude, p_longitude);

  v_budget := public.ngn_major_to_kobo(p_budget_total_major);
  v_min_major := coalesce(p_min_contribution_major, 100);
  v_min_contribution := public.ngn_major_to_kobo(v_min_major);
  PERFORM public.validate_project_budget_kobo(v_budget, v_min_contribution);

  IF p_funding_deadline_local_date IS NULL THEN
    RAISE EXCEPTION 'funding deadline date is required' USING errcode = '22023';
  END IF;

  v_deadline := public.project_funding_deadline_at(
    p_funding_deadline_local_date,
    p_funding_timezone,
    p_funding_deadline_local_time
  );

  IF v_deadline <= now() THEN
    RAISE EXCEPTION 'funding deadline must be in the future' USING errcode = '55000';
  END IF;

  IF v_deadline > now() + public.project_funding_period_interval() THEN
    RAISE EXCEPTION 'funding deadline exceeds the maximum period' USING errcode = '55000';
  END IF;

  IF v_deadline < now() + public.project_funding_min_period_interval() THEN
    RAISE EXCEPTION 'funding deadline is below the minimum period' USING errcode = '55000';
  END IF;

  PERFORM public.assert_post_video_input(v_user_id, p_video_path, p_video_poster_path, p_video_duration_ms);

  IF p_source_project_id IS NOT NULL THEN
    SELECT * INTO v_source
    FROM public.projects
    WHERE id = p_source_project_id AND creator_id = v_user_id;

    IF v_source.id IS NULL THEN
      RAISE EXCEPTION 'source project not found' USING errcode = 'P0002';
    END IF;

    IF NOT (
      v_source.status = 'funding_unsuccessful'::public.project_status
      OR v_source.funding_status = 'unsuccessful'::public.project_funding_status
    ) THEN
      RAISE EXCEPTION 'only funding-unsuccessful projects can be reused' USING errcode = '55000';
    END IF;
  END IF;

  IF (
    SELECT count(*) FROM public.projects
    WHERE creator_id = v_user_id
      AND status IN (
        'draft'::public.project_status,
        'live'::public.project_status
      )
  ) >= 5 THEN
    RAISE EXCEPTION 'you already have 5 open projects' USING errcode = '55000';
  END IF;

  INSERT INTO public.projects (
    creator_id,
    title,
    description,
    attachment_path,
    video_path,
    video_poster_path,
    video_duration_ms,
    funding_visibility,
    budget_total_kobo,
    min_funding_target_kobo,
    min_contribution_kobo,
    funding_deadline_at,
    funding_timezone,
    location,
    location_label,
    status,
    funding_status,
    funding_opened_at,
    source_project_id
  )
  VALUES (
    v_user_id,
    btrim(p_title),
    nullif(btrim(p_description), ''),
    p_attachment_path,
    p_video_path,
    p_video_poster_path,
    p_video_duration_ms,
    p_funding_visibility,
    v_budget,
    v_budget,
    v_min_contribution,
    v_deadline,
    p_funding_timezone,
    v_location,
    v_location_label,
    'live'::public.project_status,
    'open'::public.project_funding_status,
    now(),
    p_source_project_id
  )
  RETURNING id INTO v_project_id;

  INSERT INTO public.project_funding_pools (project_id) VALUES (v_project_id);

  PERFORM public.snapshot_project_tags(v_project_id, p_tag_ids);

  RETURN v_project_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_project(
  p_project_id uuid,
  p_title text,
  p_description text DEFAULT NULL,
  p_attachment_path text DEFAULT NULL,
  p_video_path text DEFAULT NULL,
  p_video_poster_path text DEFAULT NULL,
  p_video_duration_ms integer DEFAULT NULL,
  p_tag_ids uuid[] DEFAULT '{}'::uuid[],
  p_funding_visibility public.project_funding_visibility DEFAULT 'invite_only'::public.project_funding_visibility,
  p_budget_total_major numeric DEFAULT NULL,
  p_min_funding_target_major numeric DEFAULT NULL,
  p_min_contribution_major numeric DEFAULT NULL,
  p_funding_deadline_local_date date DEFAULT NULL,
  p_funding_deadline_local_time time DEFAULT NULL,
  p_funding_timezone text DEFAULT 'Africa/Lagos',
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_location_label text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_project public.projects%rowtype;
  v_budget bigint;
  v_min_contribution bigint;
  v_deadline timestamptz;
  v_location extensions.geography;
  v_location_label text;
  v_rows integer;
  v_min_major numeric;
BEGIN
  IF char_length(btrim(p_title)) < 3 OR char_length(btrim(p_title)) > 120 THEN
    RAISE EXCEPTION 'title must be between 3 and 120 characters' USING errcode = '22023';
  END IF;

  IF p_latitude IS NULL OR p_longitude IS NULL THEN
    RAISE EXCEPTION 'project location coordinates are required' USING errcode = '22023';
  END IF;

  v_location_label := nullif(btrim(p_location_label), '');
  IF v_location_label IS NULL THEN
    RAISE EXCEPTION 'project location label is required' USING errcode = '22023';
  END IF;

  v_location := public.assert_coordinates(p_latitude, p_longitude);

  v_budget := public.ngn_major_to_kobo(p_budget_total_major);
  v_min_major := coalesce(p_min_contribution_major, 100);
  v_min_contribution := public.ngn_major_to_kobo(v_min_major);
  PERFORM public.validate_project_budget_kobo(v_budget, v_min_contribution);

  IF p_funding_deadline_local_date IS NULL THEN
    RAISE EXCEPTION 'funding deadline date is required' USING errcode = '22023';
  END IF;

  v_deadline := public.project_funding_deadline_at(
    p_funding_deadline_local_date,
    p_funding_timezone,
    p_funding_deadline_local_time
  );

  IF v_deadline <= now() THEN
    RAISE EXCEPTION 'funding deadline must be in the future' USING errcode = '55000';
  END IF;

  IF v_deadline > now() + public.project_funding_period_interval() THEN
    RAISE EXCEPTION 'funding deadline exceeds the maximum period' USING errcode = '55000';
  END IF;

  IF v_deadline < now() + public.project_funding_min_period_interval() THEN
    RAISE EXCEPTION 'funding deadline is below the minimum period' USING errcode = '55000';
  END IF;

  IF p_attachment_path IS NOT NULL AND btrim(p_attachment_path) <> '' THEN
    PERFORM public.assert_request_media_draft_path(v_user_id, p_attachment_path);
  END IF;

  IF p_video_path IS NOT NULL AND btrim(p_video_path) <> '' THEN
    PERFORM public.assert_post_video_input(
      v_user_id,
      p_video_path,
      p_video_poster_path,
      p_video_duration_ms
    );
  ELSIF p_video_path IS NOT NULL AND btrim(p_video_path) = '' THEN
    NULL;
  ELSIF p_video_poster_path IS NOT NULL OR p_video_duration_ms IS NOT NULL THEN
    RAISE EXCEPTION 'video metadata requires a video path' USING errcode = '22023';
  END IF;

  SELECT * INTO v_project
  FROM public.projects p
  WHERE p.id = p_project_id
    AND p.creator_id = v_user_id
  FOR UPDATE;

  IF v_project.id IS NULL THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;

  IF NOT public.project_allows_creator_edit(
    v_project.status,
    v_project.funding_status,
    v_project.funding_deadline_at,
    p_project_id
  ) THEN
    RAISE EXCEPTION 'this project can no longer be edited' USING errcode = '55000';
  END IF;

  UPDATE public.projects
  SET title = btrim(p_title),
      description = nullif(btrim(p_description), ''),
      attachment_path = CASE
        WHEN p_attachment_path IS NOT NULL AND btrim(p_attachment_path) = '' THEN NULL
        ELSE coalesce(p_attachment_path, attachment_path)
      END,
      video_path = CASE
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) = '' THEN NULL
        ELSE coalesce(p_video_path, video_path)
      END,
      video_poster_path = CASE
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) = '' THEN NULL
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) <> '' THEN coalesce(p_video_poster_path, video_poster_path)
        WHEN p_video_path IS NULL THEN video_poster_path
        ELSE video_poster_path
      END,
      video_duration_ms = CASE
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) = '' THEN NULL
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) <> '' THEN coalesce(p_video_duration_ms, video_duration_ms)
        ELSE video_duration_ms
      END,
      funding_visibility = p_funding_visibility,
      budget_total_kobo = v_budget,
      min_funding_target_kobo = v_budget,
      min_contribution_kobo = v_min_contribution,
      funding_deadline_at = v_deadline,
      funding_timezone = p_funding_timezone,
      location = v_location,
      location_label = v_location_label,
      updated_at = now()
  WHERE id = p_project_id
    AND creator_id = v_user_id
    AND status = 'live'::public.project_status
    AND funding_status = 'open'::public.project_funding_status
    AND funding_deadline_at > now()
    AND NOT EXISTS (
      SELECT 1
      FROM public.project_assignments a
      WHERE a.project_id = p_project_id
        AND a.status <> 'cancelled'::public.project_assignment_status
    )
    AND NOT public.project_has_external_contributor(p_project_id);

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'this project can no longer be edited' USING errcode = '55000';
  END IF;

  PERFORM public.snapshot_project_tags(p_project_id, p_tag_ids);
END;
$$;