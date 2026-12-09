-- Contributor governance: weighted votes for accept-worker-response and release-payment
-- when any non-creator has net positive project contributions.

CREATE TYPE public.project_vote_proposal_kind AS ENUM (
  'accept_worker_response',
  'release_payment'
);

CREATE TYPE public.project_vote_proposal_status AS ENUM (
  'open',
  'passed',
  'failed',
  'cancelled'
);

CREATE TABLE public.project_vote_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  kind public.project_vote_proposal_kind NOT NULL,
  status public.project_vote_proposal_status NOT NULL DEFAULT 'open'::public.project_vote_proposal_status,
  initiated_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  assignment_id uuid NOT NULL REFERENCES public.project_assignments (id) ON DELETE CASCADE,
  milestone_id uuid REFERENCES public.project_assignment_milestones (id) ON DELETE CASCADE,
  submission_id uuid REFERENCES public.project_assignment_submissions (id) ON DELETE SET NULL,
  assignment_terms_id uuid REFERENCES public.project_assignment_terms (id) ON DELETE SET NULL,
  payout_idempotency_key text,
  opens_at timestamptz NOT NULL DEFAULT now(),
  closes_at timestamptz NOT NULL,
  resolved_at timestamptz,
  yes_weight_kobo bigint,
  no_weight_kobo bigint,
  total_weight_kobo bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_vote_proposals_release_idempotency CHECK (
    kind <> 'release_payment'::public.project_vote_proposal_kind
    OR payout_idempotency_key IS NOT NULL
  ),
  CONSTRAINT project_vote_proposals_release_submission CHECK (
    kind <> 'release_payment'::public.project_vote_proposal_kind
    OR submission_id IS NOT NULL
  )
);

CREATE INDEX project_vote_proposals_project_open_idx
  ON public.project_vote_proposals (project_id, status)
  WHERE status = 'open'::public.project_vote_proposal_status;

CREATE INDEX project_vote_proposals_due_idx
  ON public.project_vote_proposals (closes_at)
  WHERE status = 'open'::public.project_vote_proposal_status;

CREATE UNIQUE INDEX project_vote_proposals_open_accept_uidx
  ON public.project_vote_proposals (assignment_id)
  WHERE status = 'open'::public.project_vote_proposal_status
    AND kind = 'accept_worker_response'::public.project_vote_proposal_kind;

CREATE UNIQUE INDEX project_vote_proposals_open_release_uidx
  ON public.project_vote_proposals (assignment_id, coalesce(milestone_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE status = 'open'::public.project_vote_proposal_status
    AND kind = 'release_payment'::public.project_vote_proposal_kind;

CREATE TABLE public.project_vote_voter_snapshots (
  proposal_id uuid NOT NULL REFERENCES public.project_vote_proposals (id) ON DELETE CASCADE,
  contributor_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  weight_kobo bigint NOT NULL,
  PRIMARY KEY (proposal_id, contributor_id),
  CONSTRAINT project_vote_voter_snapshots_weight_positive CHECK (weight_kobo > 0)
);

CREATE TABLE public.project_vote_ballots (
  proposal_id uuid NOT NULL REFERENCES public.project_vote_proposals (id) ON DELETE CASCADE,
  voter_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  vote boolean NOT NULL,
  weight_kobo bigint NOT NULL,
  cast_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (proposal_id, voter_id),
  CONSTRAINT project_vote_ballots_weight_positive CHECK (weight_kobo > 0)
);

ALTER TABLE public.project_vote_proposals OWNER TO postgres;
ALTER TABLE public.project_vote_voter_snapshots OWNER TO postgres;
ALTER TABLE public.project_vote_ballots OWNER TO postgres;

ALTER TABLE public.project_vote_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_vote_voter_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_vote_ballots ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.project_vote_proposals FROM PUBLIC;
REVOKE ALL ON TABLE public.project_vote_voter_snapshots FROM PUBLIC;
REVOKE ALL ON TABLE public.project_vote_ballots FROM PUBLIC;

GRANT SELECT ON TABLE public.project_vote_proposals TO service_role;
GRANT SELECT ON TABLE public.project_vote_voter_snapshots TO service_role;
GRANT SELECT ON TABLE public.project_vote_ballots TO service_role;

CREATE OR REPLACE FUNCTION public.project_has_external_contributor(p_project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.project_contributions pc
    JOIN public.projects p ON p.id = pc.project_id
    WHERE pc.project_id = p_project_id
      AND pc.contributor_id <> p.creator_id
      AND pc.amount_kobo - pc.refunded_kobo > 0
  );
$$;

CREATE OR REPLACE FUNCTION public.project_requires_contributor_governance(p_project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT public.project_has_external_contributor(p_project_id);
$$;

CREATE OR REPLACE FUNCTION public.project_contributor_weights(p_project_id uuid)
RETURNS TABLE(contributor_id uuid, weight_kobo bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT
    pc.contributor_id,
    sum(pc.amount_kobo - pc.refunded_kobo)::bigint AS weight_kobo
  FROM public.project_contributions pc
  WHERE pc.project_id = p_project_id
  GROUP BY pc.contributor_id
  HAVING sum(pc.amount_kobo - pc.refunded_kobo) > 0;
$$;

CREATE OR REPLACE FUNCTION public.project_vote_proposal_is_finalizing()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO ''
AS $$
  SELECT coalesce(nullif(current_setting('active.vote_finalize', true), ''), '') <> '';
$$;

CREATE OR REPLACE FUNCTION public.project_assignment_open_vote_proposal_id(
  p_assignment_id uuid,
  p_kind public.project_vote_proposal_kind,
  p_milestone_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT vp.id
  FROM public.project_vote_proposals vp
  WHERE vp.assignment_id = p_assignment_id
    AND vp.kind = p_kind
    AND vp.status = 'open'::public.project_vote_proposal_status
    AND (
      p_kind = 'accept_worker_response'::public.project_vote_proposal_kind
      OR coalesce(vp.milestone_id, '00000000-0000-0000-0000-000000000000'::uuid)
         = coalesce(p_milestone_id, '00000000-0000-0000-0000-000000000000'::uuid)
    )
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.project_vote_snapshot_proposal(
  p_proposal_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_project_id uuid;
  v_total bigint := 0;
  rec record;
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

  SELECT coalesce(sum(s.weight_kobo), 0)
  INTO v_total
  FROM public.project_vote_voter_snapshots s
  WHERE s.proposal_id = p_proposal_id;

  UPDATE public.project_vote_proposals
  SET total_weight_kobo = v_total
  WHERE id = p_proposal_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.project_vote_compute_tally(p_proposal_id uuid)
RETURNS TABLE(yes_weight_kobo bigint, no_weight_kobo bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT
    coalesce((
      SELECT sum(s.weight_kobo)
      FROM public.project_vote_voter_snapshots s
      WHERE s.proposal_id = p_proposal_id
        AND NOT EXISTS (
          SELECT 1
          FROM public.project_vote_ballots b
          WHERE b.proposal_id = s.proposal_id
            AND b.voter_id = s.contributor_id
        )
    ), 0::bigint)
    + coalesce((
      SELECT sum(b.weight_kobo)
      FROM public.project_vote_ballots b
      WHERE b.proposal_id = p_proposal_id
        AND b.vote = true
    ), 0::bigint) AS yes_weight_kobo,
    coalesce((
      SELECT sum(b.weight_kobo)
      FROM public.project_vote_ballots b
      WHERE b.proposal_id = p_proposal_id
        AND b.vote = false
    ), 0::bigint) AS no_weight_kobo;
$$;

CREATE OR REPLACE FUNCTION public._finalize_accept_project_worker_response(
  p_assignment_id uuid,
  p_creator_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_assignment public.project_assignments%rowtype;
  v_terms public.project_assignment_terms%rowtype;
  v_creator_name text;
  v_creator_first text;
  v_compensation_kobo bigint;
  v_unreserved_kobo bigint;
BEGIN
  SELECT a.*
  INTO v_assignment
  FROM public.project_assignments a
  JOIN public.projects p ON p.id = a.project_id
  WHERE a.id = p_assignment_id
    AND p.creator_id = p_creator_id
  FOR UPDATE OF a;

  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;

  SELECT * INTO v_terms
  FROM public.project_assignment_terms t
  WHERE t.id = v_assignment.active_terms_id
  FOR UPDATE;

  IF v_assignment.status = 'accepted'::public.project_assignment_status
     AND v_terms.status = 'agreed'::public.project_assignment_terms_status
     AND v_terms.proposed_by = v_assignment.worker_id
     AND v_terms.creator_agreed_at IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.project_assignment_reservations r
      WHERE r.assignment_id = p_assignment_id
    ) THEN
      PERFORM set_config('active.vote_actor', p_creator_id::text, true);
      PERFORM public.reserve_project_assignment_compensation(p_assignment_id);
    END IF;
    RETURN;
  END IF;

  IF NOT public.project_worker_response_awaiting_creator_review(p_assignment_id) THEN
    RAISE EXCEPTION 'this response is no longer available for acceptance' USING errcode = '55000';
  END IF;

  PERFORM public.assert_project_assignments_allowed(v_assignment.project_id);

  v_compensation_kobo := v_terms.compensation_total_kobo;
  v_unreserved_kobo := public.project_pool_unreserved_kobo(v_assignment.project_id);

  IF v_compensation_kobo > v_unreserved_kobo THEN
    RAISE EXCEPTION
      'Contributed project funds are not enough to secure this worker''s compensation. Add pool contributions or lower the agreed amount, then try again.'
      USING errcode = '55000';
  END IF;

  UPDATE public.project_assignment_terms
  SET status = 'agreed'::public.project_assignment_terms_status,
      creator_agreed_at = now()
  WHERE id = v_terms.id;

  UPDATE public.project_assignments
  SET status = 'accepted'::public.project_assignment_status,
      compensation_total_kobo = v_terms.compensation_total_kobo,
      payment_structure = v_terms.payment_structure,
      due_at = v_terms.due_at,
      accepted_at = now(),
      updated_at = now()
  WHERE id = p_assignment_id;

  IF v_terms.payment_structure = 'milestone'::public.payment_structure THEN
    PERFORM public.snapshot_project_assignment_milestones(p_assignment_id, v_terms.id);
  END IF;

  PERFORM set_config('active.vote_actor', p_creator_id::text, true);
  PERFORM public.reserve_project_assignment_compensation(p_assignment_id);

  SELECT p.display_name INTO v_creator_name
  FROM public.profiles p
  WHERE p.id = p_creator_id;

  v_creator_first := coalesce(public.display_first_name(v_creator_name), 'The project creator');

  PERFORM public.create_notification(
    v_assignment.worker_id,
    'project_assignment:' || p_assignment_id::text || ':accepted_by_creator',
    'response_accepted'::public.notification_type,
    format('%s accepted your project response', v_creator_first),
    'Open the project to chat and coordinate. Your compensation is secured in the project pool.',
    format('/project/%s', v_assignment.project_id),
    NULL,
    NULL,
    NULL,
    NULL,
    p_creator_id,
    jsonb_build_object(
      'project_id', v_assignment.project_id,
      'assignment_id', p_assignment_id
    ),
    true
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_project_worker_response(p_assignment_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_project_id uuid;
BEGIN
  SELECT a.project_id INTO v_project_id
  FROM public.project_assignments a
  JOIN public.projects p ON p.id = a.project_id
  WHERE a.id = p_assignment_id
    AND p.creator_id = v_user_id;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;

  IF public.project_requires_contributor_governance(v_project_id) THEN
    RAISE EXCEPTION 'contributor approval is required; use propose_project_vote_accept_worker_response'
      USING errcode = '55000';
  END IF;

  PERFORM public._finalize_accept_project_worker_response(p_assignment_id, v_user_id);
END;
$$;

CREATE OR REPLACE FUNCTION public._notify_project_vote_opened(p_proposal_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_proposal public.project_vote_proposals%rowtype;
  v_kind_label text;
  v_body text;
  rec record;
BEGIN
  SELECT * INTO v_proposal
  FROM public.project_vote_proposals
  WHERE id = p_proposal_id;

  IF v_proposal.id IS NULL THEN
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

  FOR rec IN
    SELECT s.contributor_id
    FROM public.project_vote_voter_snapshots s
    WHERE s.proposal_id = p_proposal_id
      AND s.contributor_id <> v_proposal.initiated_by
  LOOP
    PERFORM public.create_notification(
      rec.contributor_id,
      'project_vote:' || p_proposal_id::text || ':' || rec.contributor_id::text,
      'project_vote_requested'::public.notification_type,
      'Contributor vote needed',
      v_body,
      format('/project/%s/vote/%s', v_proposal.project_id, p_proposal_id),
      NULL,
      NULL,
      NULL,
      NULL,
      v_proposal.initiated_by,
      jsonb_build_object(
        'project_id', v_proposal.project_id,
        'proposal_id', p_proposal_id,
        'assignment_id', v_proposal.assignment_id,
        'kind', v_proposal.kind
      ),
      true
    );
  END LOOP;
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
  v_compensation_kobo bigint;
  v_unreserved_kobo bigint;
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

  v_compensation_kobo := v_terms.compensation_total_kobo;
  v_unreserved_kobo := public.project_pool_unreserved_kobo(v_assignment.project_id);

  IF v_compensation_kobo > v_unreserved_kobo THEN
    RAISE EXCEPTION
      'Contributed project funds are not enough to secure this worker''s compensation. Add pool contributions or lower the agreed amount, then try again.'
      USING errcode = '55000';
  END IF;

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

CREATE OR REPLACE FUNCTION public.propose_project_vote_release_payment(
  p_assignment_id uuid,
  p_milestone_id uuid DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_assignment public.project_assignments%rowtype;
  v_release_milestone uuid;
  v_milestone_id uuid;
  v_submission_id uuid;
  v_existing uuid;
  v_proposal_id uuid;
BEGIN
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'idempotency key is required' USING errcode = '22023';
  END IF;

  SELECT a.* INTO v_assignment
  FROM public.project_assignments a
  JOIN public.projects p ON p.id = a.project_id
  WHERE a.id = p_assignment_id
    AND p.creator_id = v_user_id
  FOR UPDATE OF a;

  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;

  IF NOT public.project_requires_contributor_governance(v_assignment.project_id) THEN
    PERFORM public.approve_and_payout_project_assignment(
      p_assignment_id,
      p_milestone_id,
      p_idempotency_key
    );
    RETURN NULL;
  END IF;

  v_release_milestone := public.project_assignment_release_milestone_id(p_assignment_id);
  v_milestone_id := coalesce(p_milestone_id, v_release_milestone);

  IF v_assignment.payment_structure = 'milestone'::public.payment_structure THEN
    IF v_milestone_id IS NULL THEN
      RAISE EXCEPTION 'no milestone is ready for payment release' USING errcode = '55000';
    END IF;
  ELSE
    v_milestone_id := NULL;
  END IF;

  v_existing := public.project_assignment_open_vote_proposal_id(
    p_assignment_id,
    'release_payment'::public.project_vote_proposal_kind,
    v_milestone_id
  );
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  IF public.project_assignment_has_open_dispute(p_assignment_id) THEN
    RAISE EXCEPTION 'assignment has an open dispute' USING errcode = '55000';
  END IF;

  IF v_assignment.status <> 'commenced'::public.project_assignment_status THEN
    RAISE EXCEPTION 'assignment is not ready for payment release' USING errcode = '55000';
  END IF;

  IF v_assignment.payment_structure = 'single'::public.payment_structure THEN
    SELECT s.id INTO v_submission_id
    FROM public.project_assignment_submissions s
    WHERE s.assignment_id = p_assignment_id
      AND s.milestone_id IS NULL
    ORDER BY s.created_at DESC
    LIMIT 1;

    IF v_submission_id IS NULL THEN
      RAISE EXCEPTION 'no deliverable submission to approve' USING errcode = '55000';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1
      FROM public.project_assignment_milestones m
      WHERE m.id = v_milestone_id
        AND m.assignment_id = p_assignment_id
        AND m.status = 'submitted'::public.milestone_status
    ) THEN
      RAISE EXCEPTION 'only a submitted milestone can be released' USING errcode = '55000';
    END IF;

    SELECT s.id INTO v_submission_id
    FROM public.project_assignment_submissions s
    WHERE s.assignment_id = p_assignment_id
      AND s.milestone_id = v_milestone_id
    ORDER BY s.created_at DESC
    LIMIT 1;

    IF v_submission_id IS NULL THEN
      RAISE EXCEPTION 'no deliverable submission to approve' USING errcode = '55000';
    END IF;
  END IF;

  INSERT INTO public.project_vote_proposals (
    project_id,
    kind,
    initiated_by,
    assignment_id,
    milestone_id,
    submission_id,
    payout_idempotency_key,
    closes_at,
    total_weight_kobo
  )
  VALUES (
    v_assignment.project_id,
    'release_payment'::public.project_vote_proposal_kind,
    v_user_id,
    p_assignment_id,
    v_milestone_id,
    v_submission_id,
    p_idempotency_key,
    now() + interval '24 hours',
    0
  )
  RETURNING id INTO v_proposal_id;

  PERFORM public.project_vote_snapshot_proposal(v_proposal_id);
  PERFORM public._notify_project_vote_opened(v_proposal_id);

  RETURN v_proposal_id;
END;
$$;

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

  SELECT s.weight_kobo INTO v_weight
  FROM public.project_vote_voter_snapshots s
  WHERE s.proposal_id = p_proposal_id
    AND s.contributor_id = v_user_id;

  IF v_weight IS NULL THEN
    RAISE EXCEPTION 'you are not eligible to vote on this proposal' USING errcode = '55000';
  END IF;

  INSERT INTO public.project_vote_ballots (proposal_id, voter_id, vote, weight_kobo)
  VALUES (p_proposal_id, v_user_id, p_vote, v_weight)
  ON CONFLICT (proposal_id, voter_id) DO UPDATE
  SET vote = EXCLUDED.vote,
      weight_kobo = EXCLUDED.weight_kobo,
      cast_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_project_vote_proposal(p_proposal_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
BEGIN
  UPDATE public.project_vote_proposals vp
  SET status = 'cancelled'::public.project_vote_proposal_status,
      resolved_at = now()
  FROM public.projects p
  WHERE vp.id = p_proposal_id
    AND p.id = vp.project_id
    AND p.creator_id = v_user_id
    AND vp.status = 'open'::public.project_vote_proposal_status;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'vote proposal not found' USING errcode = 'P0002';
  END IF;
END;
$$;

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

  IF v_passed THEN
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
  END IF;

  PERFORM set_config('active.vote_finalize', '', true);
  PERFORM set_config('active.vote_actor', '', true);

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
        WHEN v_passed THEN 'The requested project action will proceed.'
        ELSE 'The requested project action was not approved.'
      END,
      format('/project/%s/vote/%s', v_proposal.project_id, p_proposal_id),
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

CREATE OR REPLACE FUNCTION public.close_due_project_vote_proposals(p_limit integer DEFAULT 100)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_proposal_id uuid;
  v_closed integer := 0;
BEGIN
  IF p_limit < 1 THEN
    RAISE EXCEPTION 'limit must be at least 1' USING errcode = '22023';
  END IF;

  FOR v_proposal_id IN
    SELECT vp.id
    FROM public.project_vote_proposals vp
    WHERE vp.status = 'open'::public.project_vote_proposal_status
      AND vp.closes_at <= now()
    ORDER BY vp.closes_at
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED
  LOOP
    PERFORM public._resolve_project_vote_proposal(v_proposal_id);
    v_closed := v_closed + 1;
  END LOOP;

  RETURN v_closed;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_project_vote_proposal(p_proposal_id uuid)
RETURNS TABLE(
  proposal_id uuid,
  project_id uuid,
  kind public.project_vote_proposal_kind,
  status public.project_vote_proposal_status,
  assignment_id uuid,
  milestone_id uuid,
  submission_id uuid,
  initiated_by uuid,
  opens_at timestamptz,
  closes_at timestamptz,
  resolved_at timestamptz,
  total_weight_kobo bigint,
  yes_weight_kobo bigint,
  no_weight_kobo bigint,
  viewer_weight_kobo bigint,
  viewer_ballot boolean,
  viewer_may_vote boolean,
  viewer_is_creator boolean,
  assignment_title text,
  worker_display_name text,
  submission_note text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_status public.project_vote_proposal_status;
  v_yes bigint;
  v_no bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.project_vote_proposals vp
    WHERE vp.id = p_proposal_id
  ) THEN
    RAISE EXCEPTION 'vote proposal not found' USING errcode = 'P0002';
  END IF;

  PERFORM public.assert_may_view_project(
    (SELECT vp.project_id FROM public.project_vote_proposals vp WHERE vp.id = p_proposal_id),
    v_user_id
  );

  SELECT vp.status INTO v_status
  FROM public.project_vote_proposals vp
  WHERE vp.id = p_proposal_id;

  IF v_status = 'open'::public.project_vote_proposal_status THEN
    SELECT t.yes_weight_kobo, t.no_weight_kobo
    INTO v_yes, v_no
    FROM public.project_vote_compute_tally(p_proposal_id) AS t(yes_weight_kobo, no_weight_kobo);
  ELSE
    SELECT vp.yes_weight_kobo, vp.no_weight_kobo
    INTO v_yes, v_no
    FROM public.project_vote_proposals vp
    WHERE vp.id = p_proposal_id;
  END IF;

  RETURN QUERY
  SELECT
    vp.id,
    vp.project_id,
    vp.kind,
    vp.status,
    vp.assignment_id,
    vp.milestone_id,
    vp.submission_id,
    vp.initiated_by,
    vp.opens_at,
    vp.closes_at,
    vp.resolved_at,
    vp.total_weight_kobo,
    coalesce(v_yes, 0::bigint),
    coalesce(v_no, 0::bigint),
    snap.weight_kobo,
    b.vote,
    (
      vp.status = 'open'::public.project_vote_proposal_status
      AND now() < vp.closes_at
      AND snap.weight_kobo IS NOT NULL
    ),
    p.creator_id = v_user_id,
    t.title,
    wprof.display_name,
    sub.note
  FROM public.project_vote_proposals vp
  JOIN public.projects p ON p.id = vp.project_id
  JOIN public.project_assignments a ON a.id = vp.assignment_id
  JOIN public.project_assignment_terms t ON t.id = a.active_terms_id
  JOIN public.profiles wprof ON wprof.id = a.worker_id
  LEFT JOIN public.project_vote_voter_snapshots snap
    ON snap.proposal_id = vp.id
   AND snap.contributor_id = v_user_id
  LEFT JOIN public.project_vote_ballots b
    ON b.proposal_id = vp.id
   AND b.voter_id = v_user_id
  LEFT JOIN public.project_assignment_submissions sub ON sub.id = vp.submission_id
  WHERE vp.id = p_proposal_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_open_project_vote_proposals(p_project_id uuid)
RETURNS TABLE(
  proposal_id uuid,
  kind public.project_vote_proposal_kind,
  assignment_id uuid,
  milestone_id uuid,
  closes_at timestamptz,
  viewer_may_vote boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  PERFORM public.assert_may_view_project(p_project_id, v_user_id);

  RETURN QUERY
  SELECT
    vp.id,
    vp.kind,
    vp.assignment_id,
    vp.milestone_id,
    vp.closes_at,
    (
      EXISTS (
        SELECT 1
        FROM public.project_vote_voter_snapshots s
        WHERE s.proposal_id = vp.id
          AND s.contributor_id = v_user_id
      )
    )
  FROM public.project_vote_proposals vp
  WHERE vp.project_id = p_project_id
    AND vp.status = 'open'::public.project_vote_proposal_status
  ORDER BY vp.closes_at ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.project_vote_effective_actor()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $$
DECLARE
  v_actor text;
BEGIN
  v_actor := nullif(current_setting('active.vote_actor', true), '');
  IF v_actor IS NOT NULL THEN
    RETURN v_actor::uuid;
  END IF;
  RETURN public.assert_authenticated();
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_project_pool_kobo(
  p_project_id uuid,
  p_amount_major numeric,
  p_idempotency_key text,
  p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.project_vote_effective_actor();
  v_amount_kobo bigint;
  v_reference text;
  v_reservation_id uuid;
  v_unreserved bigint;
BEGIN
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'idempotency key is required' USING errcode = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = p_project_id AND p.creator_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;

  PERFORM public.assert_project_assignments_allowed(p_project_id);

  v_amount_kobo := public.ngn_major_to_kobo(p_amount_major);
  IF v_amount_kobo <= 0 THEN
    RAISE EXCEPTION 'reservation amount must be positive' USING errcode = '22023';
  END IF;

  v_reference := 'project_pool_reserve:' || p_idempotency_key;

  IF EXISTS (
    SELECT 1 FROM public.project_pool_reservations r WHERE r.reserve_reference = v_reference
  ) THEN
    RETURN (
      SELECT r.id FROM public.project_pool_reservations r WHERE r.reserve_reference = v_reference
    );
  END IF;

  PERFORM 1
  FROM public.project_funding_pools pool
  WHERE pool.project_id = p_project_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'funding pool not found' USING errcode = 'P0002';
  END IF;

  v_unreserved := public.project_pool_unreserved_kobo(p_project_id);

  IF v_amount_kobo > v_unreserved THEN
    RAISE EXCEPTION 'insufficient unreserved pool funds' USING errcode = '55000';
  END IF;

  INSERT INTO public.project_pool_reservations (
    project_id,
    amount_kobo,
    reserve_reference,
    note
  )
  VALUES (p_project_id, v_amount_kobo, v_reference, nullif(btrim(p_note), ''))
  RETURNING id INTO v_reservation_id;

  UPDATE public.project_funding_pools pool
  SET reserved_total_kobo = pool.reserved_total_kobo + v_amount_kobo
  WHERE pool.project_id = p_project_id;

  RETURN v_reservation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_project_assignment_compensation(p_assignment_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.project_vote_effective_actor();
  v_assignment public.project_assignments%rowtype;
  v_reservation_id uuid;
  v_pool_reservation_id uuid;
  v_reference text;
BEGIN
  SELECT a.* INTO v_assignment
  FROM public.project_assignments a
  JOIN public.projects p ON p.id = a.project_id
  WHERE a.id = p_assignment_id
    AND p.creator_id = v_user_id
  FOR UPDATE OF a;

  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;

  IF v_assignment.status <> 'accepted'::public.project_assignment_status THEN
    RAISE EXCEPTION 'assignment must be accepted before reserving compensation' USING errcode = '55000';
  END IF;

  PERFORM public.assert_project_assignments_allowed(v_assignment.project_id);

  IF EXISTS (
    SELECT 1 FROM public.project_assignment_reservations r WHERE r.assignment_id = p_assignment_id
  ) THEN
    RETURN (
      SELECT r.pool_reservation_id
      FROM public.project_assignment_reservations r
      WHERE r.assignment_id = p_assignment_id
    );
  END IF;

  v_reference := 'project_assignment_reserve:' || p_assignment_id::text;

  v_pool_reservation_id := public.reserve_project_pool_kobo(
    v_assignment.project_id,
    public.kobo_to_ngn_major(v_assignment.compensation_total_kobo),
    v_reference,
    'assignment compensation'
  );

  UPDATE public.project_pool_reservations pr
  SET assignment_id = p_assignment_id
  WHERE pr.id = v_pool_reservation_id;

  INSERT INTO public.project_assignment_reservations (
    assignment_id,
    pool_reservation_id,
    amount_kobo
  )
  VALUES (p_assignment_id, v_pool_reservation_id, v_assignment.compensation_total_kobo)
  RETURNING pool_reservation_id INTO v_reservation_id;

  UPDATE public.project_funding_pools pool
  SET committed_compensation_kobo = pool.committed_compensation_kobo + v_assignment.compensation_total_kobo
  WHERE pool.project_id = v_assignment.project_id;

  RETURN v_pool_reservation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_project_assignment_single(
  p_assignment_id uuid,
  p_idempotency_key text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.project_vote_effective_actor();
  v_assignment public.project_assignments%rowtype;
  v_charge record;
  v_submission_id uuid;
BEGIN
  SELECT a.* INTO v_assignment
  FROM public.project_assignments a
  JOIN public.projects p ON p.id = a.project_id
  WHERE a.id = p_assignment_id AND p.creator_id = v_user_id
  FOR UPDATE OF a;

  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;

  IF v_assignment.payment_structure <> 'single'::public.payment_structure THEN
    RAISE EXCEPTION 'this assignment uses milestone payments' USING errcode = '55000';
  END IF;

  SELECT s.id INTO v_submission_id
  FROM public.project_assignment_submissions s
  WHERE s.assignment_id = p_assignment_id
    AND s.milestone_id IS NULL
  ORDER BY s.created_at DESC
  LIMIT 1;

  IF v_submission_id IS NULL THEN
    RAISE EXCEPTION 'no deliverable submission to approve' USING errcode = '55000';
  END IF;

  SELECT * INTO v_charge FROM public.compute_request_charge(
    public.kobo_to_ngn_major(v_assignment.compensation_total_kobo)
  );

  RETURN public.project_assignment_release_payment(
    p_assignment_id,
    NULL,
    p_idempotency_key,
    public.ngn_major_to_kobo(v_charge.provider_amount),
    public.ngn_major_to_kobo(v_charge.service_fee),
    v_assignment.compensation_total_kobo,
    v_user_id,
    v_submission_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_project_assignment_milestone(
  p_milestone_id uuid,
  p_idempotency_key text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.project_vote_effective_actor();
  v_milestone public.project_assignment_milestones%rowtype;
  v_assignment public.project_assignments%rowtype;
  v_existing_payment uuid;
  v_next_id uuid;
BEGIN
  SELECT * INTO v_milestone
  FROM public.project_assignment_milestones m
  WHERE m.id = p_milestone_id
  FOR UPDATE;

  IF v_milestone.id IS NULL THEN
    RAISE EXCEPTION 'milestone not found' USING errcode = 'P0002';
  END IF;

  IF v_milestone.status = 'approved_paid'::public.milestone_status THEN
    SELECT pay.id INTO v_existing_payment
    FROM public.project_assignment_payments pay
    WHERE pay.milestone_id = p_milestone_id
    ORDER BY pay.created_at DESC
    LIMIT 1;
    RETURN v_existing_payment;
  END IF;

  SELECT a.* INTO v_assignment
  FROM public.project_assignments a
  JOIN public.projects p ON p.id = a.project_id
  WHERE a.id = v_milestone.assignment_id AND p.creator_id = v_user_id
  FOR UPDATE OF a;

  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'milestone not found' USING errcode = 'P0002';
  END IF;

  IF v_milestone.status <> 'submitted'::public.milestone_status THEN
    RAISE EXCEPTION 'only a submitted milestone can be approved' USING errcode = '55000';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.project_assignment_milestones m
    WHERE m.assignment_id = v_milestone.assignment_id
      AND m.position < v_milestone.position
      AND m.status <> 'approved_paid'::public.milestone_status
  ) THEN
    RAISE EXCEPTION 'earlier milestones must be approved first' USING errcode = '55000';
  END IF;

  v_existing_payment := public.project_assignment_release_payment(
    v_milestone.assignment_id,
    p_milestone_id,
    p_idempotency_key,
    v_milestone.provider_kobo,
    v_milestone.fee_kobo,
    v_milestone.total_kobo,
    v_user_id,
    NULL
  );

  SELECT m.id INTO v_next_id
  FROM public.project_assignment_milestones m
  WHERE m.assignment_id = v_milestone.assignment_id
    AND m.position = v_milestone.position + 1
  FOR UPDATE;

  IF v_next_id IS NOT NULL THEN
    UPDATE public.project_assignment_milestones
    SET status = 'in_progress'::public.milestone_status
    WHERE id = v_next_id
      AND status = 'pending'::public.milestone_status;
  END IF;

  RETURN v_existing_payment;
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_and_payout_project_assignment(
  p_assignment_id uuid,
  p_milestone_id uuid DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_project_id uuid;
BEGIN
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'idempotency key is required' USING errcode = '22023';
  END IF;

  SELECT a.project_id INTO v_project_id
  FROM public.project_assignments a
  WHERE a.id = p_assignment_id;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;

  IF public.project_requires_contributor_governance(v_project_id)
     AND NOT public.project_vote_proposal_is_finalizing() THEN
    RAISE EXCEPTION 'contributor approval is required; use propose_project_vote_release_payment'
      USING errcode = '55000';
  END IF;

  IF p_milestone_id IS NOT NULL THEN
    RETURN public.approve_project_assignment_milestone(p_milestone_id, p_idempotency_key);
  END IF;

  RETURN public.approve_project_assignment_single(p_assignment_id, p_idempotency_key);
END;
$$;

DROP FUNCTION IF EXISTS public.get_project_assignment(uuid);

CREATE OR REPLACE FUNCTION public.get_project_assignment(p_assignment_id uuid)
RETURNS TABLE(
  assignment_id uuid,
  project_id uuid,
  creator_id uuid,
  worker_id uuid,
  worker_username text,
  worker_display_name text,
  worker_avatar_path text,
  worker_rating_average numeric,
  worker_rating_count integer,
  status public.project_assignment_status,
  payment_structure public.payment_structure,
  compensation_total_kobo bigint,
  due_at timestamptz,
  accepted_at timestamptz,
  commenced_at timestamptz,
  completed_at timestamptz,
  proposed_delivery_duration_value integer,
  proposed_delivery_duration_unit public.delivery_duration_unit,
  title text,
  description text,
  deliverables text,
  terms_version integer,
  reservation_secured boolean,
  reservation_amount_kobo bigint,
  reservation_released_kobo bigint,
  has_open_dispute boolean,
  viewer_is_creator boolean,
  viewer_is_worker boolean,
  viewer_is_contributor boolean,
  viewer_may_report boolean,
  creator_may_release_payment boolean,
  release_payment_milestone_id uuid,
  worker_may_submit boolean,
  viewer_has_rated boolean,
  viewer_may_rate boolean,
  counterparty_id uuid,
  counterparty_display_name text,
  counterparty_avatar_path text,
  received_rating_stars smallint,
  received_rating_comment text,
  project_requires_contributor_governance boolean,
  open_accept_vote_proposal_id uuid,
  open_release_vote_proposal_id uuid,
  viewer_may_vote_release boolean,
  viewer_may_vote_accept boolean,
  viewer_vote_weight_kobo bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_release_milestone uuid;
  v_open_release uuid;
  v_open_accept uuid;
  v_project_id uuid;
  v_governance boolean;
BEGIN
  PERFORM public.assert_may_view_project_assignment(p_assignment_id, v_user_id);

  SELECT public.project_assignment_release_milestone_id(p_assignment_id) INTO v_release_milestone;

  SELECT a.project_id INTO v_project_id
  FROM public.project_assignments a
  WHERE a.id = p_assignment_id;
  v_governance := public.project_requires_contributor_governance(v_project_id);

  v_open_accept := public.project_assignment_open_vote_proposal_id(
    p_assignment_id,
    'accept_worker_response'::public.project_vote_proposal_kind,
    NULL
  );

  v_open_release := public.project_assignment_open_vote_proposal_id(
    p_assignment_id,
    'release_payment'::public.project_vote_proposal_kind,
    v_release_milestone
  );

  RETURN QUERY
  SELECT
    a.id,
    a.project_id,
    a.creator_id,
    a.worker_id,
    wprof.username::text,
    wprof.display_name,
    wprof.avatar_path,
    wprof.rating_average,
    wprof.rating_count,
    a.status,
    a.payment_structure,
    a.compensation_total_kobo,
    a.due_at,
    a.accepted_at,
    a.commenced_at,
    a.completed_at,
    t.proposed_delivery_duration_value,
    t.proposed_delivery_duration_unit,
    t.title,
    t.description,
    t.deliverables,
    t.version,
    (r.assignment_id IS NOT NULL),
    coalesce(r.amount_kobo, 0::bigint),
    coalesce(r.released_kobo, 0::bigint),
    public.project_assignment_has_open_dispute(a.id),
    a.creator_id = v_user_id,
    a.worker_id = v_user_id,
    (
      a.creator_id <> v_user_id
      AND a.worker_id <> v_user_id
      AND EXISTS (
        SELECT 1
        FROM public.project_contributions pc
        WHERE pc.project_id = a.project_id
          AND pc.contributor_id = v_user_id
      )
    ),
    (
      v_user_id IN (a.creator_id, a.worker_id)
      AND a.status IN (
        'commenced'::public.project_assignment_status,
        'completed'::public.project_assignment_status
      )
    ),
    CASE
      WHEN a.creator_id <> v_user_id THEN false
      WHEN v_open_release IS NOT NULL THEN false
      WHEN public.project_assignment_has_open_dispute(a.id) THEN false
      WHEN a.status <> 'commenced'::public.project_assignment_status THEN false
      WHEN a.payment_structure = 'single'::public.payment_structure THEN
        EXISTS (
          SELECT 1
          FROM public.project_assignment_submissions s
          WHERE s.assignment_id = a.id
            AND s.milestone_id IS NULL
        )
        AND coalesce(r.released_kobo, 0::bigint) < a.compensation_total_kobo
      WHEN a.payment_structure = 'milestone'::public.payment_structure THEN
        v_release_milestone IS NOT NULL
      ELSE false
    END,
    CASE
      WHEN a.creator_id <> v_user_id THEN NULL
      WHEN a.payment_structure = 'milestone'::public.payment_structure THEN v_release_milestone
      ELSE NULL
    END,
    CASE
      WHEN a.worker_id <> v_user_id THEN false
      WHEN a.status <> 'commenced'::public.project_assignment_status THEN false
      WHEN public.project_assignment_has_open_dispute(a.id) THEN false
      WHEN a.payment_structure = 'single'::public.payment_structure THEN
        NOT EXISTS (
          SELECT 1
          FROM public.project_assignment_submissions s
          WHERE s.assignment_id = a.id
            AND s.milestone_id IS NULL
            AND NOT EXISTS (
              SELECT 1
              FROM public.project_assignment_approvals ap
              WHERE ap.submission_id = s.id
            )
            AND NOT EXISTS (
              SELECT 1
              FROM public.project_assignment_revisions rv
              WHERE rv.submission_id = s.id
            )
        )
      WHEN a.payment_structure = 'milestone'::public.payment_structure THEN
        EXISTS (
          SELECT 1
          FROM public.project_assignment_milestones m
          WHERE m.assignment_id = a.id
            AND m.status IN (
              'in_progress'::public.milestone_status,
              'revision_requested'::public.milestone_status
            )
        )
      ELSE false
    END,
    EXISTS (
      SELECT 1
      FROM public.ratings rt
      WHERE rt.project_assignment_id = a.id
        AND rt.rater_id = v_user_id
    ),
    (
      a.status = 'completed'::public.project_assignment_status
      AND v_user_id IN (a.creator_id, a.worker_id)
      AND NOT EXISTS (
        SELECT 1
        FROM public.ratings rt
        WHERE rt.project_assignment_id = a.id
          AND rt.rater_id = v_user_id
      )
    ),
    CASE
      WHEN v_user_id = a.creator_id THEN a.worker_id
      WHEN v_user_id = a.worker_id THEN a.creator_id
      ELSE NULL::uuid
    END,
    CASE
      WHEN v_user_id = a.creator_id THEN wprof.display_name
      WHEN v_user_id = a.worker_id THEN cprof.display_name
      ELSE NULL::text
    END,
    CASE
      WHEN v_user_id = a.creator_id THEN wprof.avatar_path
      WHEN v_user_id = a.worker_id THEN cprof.avatar_path
      ELSE NULL::text
    END,
    received.stars,
    received.comment,
    v_governance,
    v_open_accept,
    v_open_release,
    (
      v_open_release IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.project_vote_voter_snapshots s
        WHERE s.proposal_id = v_open_release
          AND s.contributor_id = v_user_id
      )
    ),
    (
      v_open_accept IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.project_vote_voter_snapshots s
        WHERE s.proposal_id = v_open_accept
          AND s.contributor_id = v_user_id
      )
    ),
    (
      SELECT s.weight_kobo
      FROM public.project_vote_voter_snapshots s
      WHERE s.contributor_id = v_user_id
        AND s.proposal_id = coalesce(v_open_release, v_open_accept)
      LIMIT 1
    )
  FROM public.project_assignments a
  JOIN public.project_assignment_terms t ON t.id = a.active_terms_id
  JOIN public.profiles wprof ON wprof.id = a.worker_id
  JOIN public.profiles cprof ON cprof.id = a.creator_id
  LEFT JOIN public.project_assignment_reservations r ON r.assignment_id = a.id
  LEFT JOIN public.ratings received
    ON received.project_assignment_id = a.id
   AND received.ratee_id = v_user_id
   AND received.rater_id = CASE
      WHEN v_user_id = a.creator_id THEN a.worker_id
      WHEN v_user_id = a.worker_id THEN a.creator_id
      ELSE NULL::uuid
    END
  WHERE a.id = p_assignment_id;
END;
$$;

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
  project_requires_contributor_governance boolean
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
    v_governance
  FROM public.project_assignments a
  JOIN public.project_assignment_terms t ON t.id = a.active_terms_id
  JOIN public.profiles p ON p.id = a.worker_id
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
      'project_vote_requested'::public.notification_type,
      'project_vote_passed'::public.notification_type,
      'project_vote_failed'::public.notification_type
    ]
  );
$$;

GRANT EXECUTE ON FUNCTION public.project_has_external_contributor(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.project_requires_contributor_governance(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.propose_project_vote_accept_worker_response(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.propose_project_vote_release_payment(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cast_project_vote_ballot(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_project_vote_proposal(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_project_vote_proposal(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_open_project_vote_proposals(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_project_assignment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_project_responses(uuid, integer, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.close_due_project_vote_proposals(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.close_due_project_vote_proposals(integer) TO service_role;