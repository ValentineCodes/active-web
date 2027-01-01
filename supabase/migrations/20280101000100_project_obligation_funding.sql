-- Projects: obligation-specific funding and governance.
-- Replaces the shared funding pool, project-wide funding failure and weighted voting.
--
-- Money model: a commitment moves the funder's own money from wallet available to
-- wallet locked. It leaves the wallet only when the worker is paid. Nothing is pooled.

-- ---------------------------------------------------------------------------
-- 0. Refuse to drop live project money
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_held bigint;
BEGIN
  SELECT coalesce((SELECT sum(amount_kobo - refunded_kobo) FROM public.project_contributions), 0)
       - coalesce((SELECT sum(total_kobo) FROM public.project_assignment_payments), 0)
  INTO v_held;

  IF v_held > 0 AND coalesce(current_setting('durime.allow_project_data_reset', true), '') <> 'on' THEN
    RAISE EXCEPTION 'project pool still holds % kobo of contributor money; settle it first (see docs/operations/projects-obligation-funding.md)', v_held;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 1. Remove the old architecture
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS project_contributions_group_member ON public.project_contributions;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = ANY (ARRAY[
        '_close_due_project_vote_proposals_for_project', '_finalize_accept_project_worker_response',
        '_notify_project_creator_external_contribution', '_notify_project_vote_contributor_needed',
        '_notify_project_vote_opened', '_resolve_project_vote_proposal', 'accept_project_assignment',
        'accept_project_worker_response', 'approve_and_payout_project_assignment',
        'approve_project_assignment_milestone', 'approve_project_assignment_single',
        'assert_may_contribute_to_project', 'assert_project_assignment_payout_allowed',
        'assert_project_assignments_allowed', 'attribute_project_reservation_to_contributions',
        'begin_project_assignment_submission', 'browse_open_projects', 'browse_project',
        'cancel_project_vote_proposal', 'cast_project_vote_ballot', 'claim_project_contribution_refund',
        'close_due_project_vote_proposals', 'contribute_to_project', 'create_project',
        'create_project_assignment', 'create_project_for_tests', 'decrease_project_budget',
        'discard_project_assignment_submission_drafts', 'evaluate_due_project_funding',
        'evaluate_project_funding_status', 'execute_project_vote_proposal',
        'finalize_open_project_vote_proposal_if_passing', 'get_project', 'get_project_assignment',
        'get_project_contribution_accounting', 'get_project_vote_proposal', 'increase_project_budget',
        'list_my_created_projects', 'list_my_project_assignments', 'list_open_project_vote_proposals',
        'list_project_assignment_milestones', 'list_project_assignment_submissions', 'list_project_assignments', 'list_project_contributions',
        'list_project_refund_contributions', 'list_project_responses', 'open_project_funding',
        'project_allows_creator_edit', 'project_assignment_commencement_allowed',
        'project_assignment_open_vote_proposal_id', 'project_assignment_release_milestone_id',
        'project_assignment_release_payment', 'project_assignment_submission_assert_may_submit',
        'project_assignment_submission_metadata', 'project_assignment_sync_submission_message_review',
        'project_contributor_weights', 'project_funding_default_period_interval',
        'project_funding_min_period_interval', 'project_has_external_contributor',
        'project_paid_out_total_kobo', 'project_pool_unreserved_kobo',
        'project_requires_contributor_governance', 'project_reservations_fully_attributed',
        'project_secured_unpaid_kobo', 'project_vote_compute_tally',
        'project_vote_default_window_interval', 'project_vote_effective_actor',
        'project_vote_proposal_closes_at', 'project_vote_proposal_is_finalizing',
        'project_vote_refresh_proposal_total_weight', 'project_vote_snapshot_proposal',
        'project_vote_sync_contributor_open_votes', 'propose_project_assignment_terms',
        'propose_project_vote_accept_worker_response', 'propose_project_vote_release_payment',
        'reject_submission_for_failing_open_release_vote', 'reject_worker_for_failing_open_vote',
        'release_project_assignment_reservation', 'release_project_pool_reservation',
        'reserve_project_assignment_compensation', 'reserve_project_pool_kobo', 'search_projects',
        'shorten_project_funding_deadline', 'snapshot_project_assignment_milestones',
        'start_project_assignment', 'submit_project_assignment_deliverable',
        'submit_project_assignment_work', 'sync_project_contribution_reserved_from_allocations',
        'trg_project_contribution_group_member', 'update_project'
      ])
  LOOP
    EXECUTE format('DROP FUNCTION %s', r.sig);
  END LOOP;
END;
$$;

DROP TABLE
  public.project_vote_ballots,
  public.project_vote_voter_snapshots,
  public.project_vote_proposals,
  public.project_contribution_reservation_allocations,
  public.project_assignment_reservations,
  public.project_pool_reservations,
  public.project_contributions,
  public.project_funding_pools;

ALTER TABLE public.project_assignment_approvals DROP COLUMN milestone_id;
ALTER TABLE public.project_assignment_submissions DROP COLUMN milestone_id;
ALTER TABLE public.project_assignment_payments DROP COLUMN milestone_id;
DROP TABLE public.project_assignment_milestones;
ALTER TABLE public.project_assignments DROP COLUMN payment_structure;
ALTER TABLE public.project_assignment_terms DROP COLUMN payment_structure, DROP COLUMN milestones_json;

DROP TYPE public.project_pool_reservation_status;
DROP TYPE public.project_vote_proposal_kind;
DROP TYPE public.project_vote_proposal_status;

ALTER TABLE public.projects
  DROP CONSTRAINT projects_budget_ordering,
  DROP COLUMN funding_status,
  DROP COLUMN min_funding_target_kobo,
  DROP COLUMN funding_opened_at,
  DROP COLUMN min_target_reached_at,
  DROP COLUMN fully_funded_at,
  DROP COLUMN funding_unsuccessful_at,
  DROP COLUMN early_commencement_enabled,
  DROP COLUMN source_project_id,
  ADD COLUMN closed_at timestamptz,
  ADD CONSTRAINT projects_budget_positive
    CHECK (budget_total_kobo > 0 AND min_contribution_kobo > 0);
DROP TYPE public.project_funding_status;

ALTER TABLE public.projects ALTER COLUMN status DROP DEFAULT;
ALTER TYPE public.project_status RENAME TO project_status_old;
CREATE TYPE public.project_status AS ENUM ('live', 'closed');
ALTER TABLE public.projects
  ALTER COLUMN status TYPE public.project_status
  USING (CASE WHEN status::text = 'live' THEN 'live' ELSE 'closed' END)::public.project_status,
  ALTER COLUMN status SET DEFAULT 'live';
DROP TYPE public.project_status_old;

COMMENT ON COLUMN public.projects.budget_total_kobo IS
  'Estimated total cost. Drives the progress bar only; never a cap.';
COMMENT ON COLUMN public.projects.funding_deadline_at IS
  'Target date shown to people. Has no automatic effect.';

-- ---------------------------------------------------------------------------
-- 2. New domain model
-- ---------------------------------------------------------------------------
CREATE TYPE public.project_obligation_kind AS ENUM ('worker_fee', 'removal');
CREATE TYPE public.project_obligation_status AS ENUM ('open', 'funded', 'expired', 'cancelled', 'executed');
CREATE TYPE public.project_commitment_status AS ENUM (
  'reserved',   -- locked while a decision is open
  'secured',    -- locked to a worker fee
  'paid',       -- paid to the worker
  'released',   -- returned: withdrawn, expired or cancelled
  'refunded',   -- returned to a removed contributor
  'applied'     -- removal replacement moved onto the worker fees it covers
);
CREATE TYPE public.project_contributor_status AS ENUM ('active', 'removed', 'blocked');
CREATE TYPE public.project_payment_decision_status AS ENUM ('open', 'passed', 'failed', 'cancelled');

CREATE TABLE public.project_contributors (
  project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  status public.project_contributor_status NOT NULL DEFAULT 'active',
  joined_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE public.project_funding_obligations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  kind public.project_obligation_kind NOT NULL,
  status public.project_obligation_status NOT NULL DEFAULT 'open',
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
  assignment_id uuid REFERENCES public.project_assignments (id) ON DELETE CASCADE,
  terms_id uuid REFERENCES public.project_assignment_terms (id) ON DELETE CASCADE,
  target_user_id uuid REFERENCES public.profiles (id) ON DELETE CASCADE,
  reason text CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 3 AND 500),
  settlement jsonb,
  deadline_at timestamptz,
  accept_by_at timestamptz,
  funded_at timestamptz,
  closed_at timestamptz,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_obligation_subject CHECK (
    (kind = 'worker_fee' AND assignment_id IS NOT NULL AND target_user_id IS NULL)
    OR (kind = 'removal' AND assignment_id IS NULL AND target_user_id IS NOT NULL AND reason IS NOT NULL)
  )
);
CREATE UNIQUE INDEX project_obligation_one_live_per_assignment
  ON public.project_funding_obligations (assignment_id)
  WHERE kind = 'worker_fee' AND status IN ('open', 'funded', 'executed');
CREATE UNIQUE INDEX project_obligation_one_open_removal
  ON public.project_funding_obligations (project_id)
  WHERE kind = 'removal' AND status = 'open';
CREATE INDEX project_obligation_project_idx
  ON public.project_funding_obligations (project_id, created_at DESC);

CREATE TABLE public.project_commitments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  obligation_id uuid NOT NULL REFERENCES public.project_funding_obligations (id) ON DELETE CASCADE,
  contributor_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
  currency text NOT NULL DEFAULT 'NGN',
  status public.project_commitment_status NOT NULL DEFAULT 'reserved',
  revision integer NOT NULL DEFAULT 1,
  source_obligation_id uuid REFERENCES public.project_funding_obligations (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX project_commitment_one_reservation
  ON public.project_commitments (obligation_id, contributor_id) WHERE status = 'reserved';
CREATE INDEX project_commitment_obligation_idx ON public.project_commitments (obligation_id);
CREATE INDEX project_commitment_project_user_idx ON public.project_commitments (project_id, contributor_id);

CREATE TABLE public.project_payment_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  assignment_id uuid NOT NULL REFERENCES public.project_assignments (id) ON DELETE CASCADE,
  obligation_id uuid NOT NULL REFERENCES public.project_funding_obligations (id) ON DELETE CASCADE,
  submission_id uuid NOT NULL REFERENCES public.project_assignment_submissions (id) ON DELETE CASCADE,
  status public.project_payment_decision_status NOT NULL DEFAULT 'open',
  initiated_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  closes_at timestamptz NOT NULL,
  reminder_sent_at timestamptz,
  resolved_at timestamptz,
  payment_id uuid REFERENCES public.project_assignment_payments (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX project_payment_decision_per_submission
  ON public.project_payment_decisions (submission_id) WHERE status <> 'cancelled';
CREATE INDEX project_payment_decision_due_idx
  ON public.project_payment_decisions (closes_at) WHERE status = 'open';

CREATE TABLE public.project_payment_votes (
  decision_id uuid NOT NULL REFERENCES public.project_payment_decisions (id) ON DELETE CASCADE,
  voter_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  vote boolean,
  voted_at timestamptz,
  PRIMARY KEY (decision_id, voter_id)
);

CREATE TABLE public.project_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  subject_user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  event_type text NOT NULL,
  summary text NOT NULL,
  is_public boolean NOT NULL DEFAULT false,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX project_events_project_idx ON public.project_events (project_id, created_at DESC);

ALTER TABLE public.project_contributors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_funding_obligations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_commitments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_payment_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_payment_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.project_contributors, public.project_funding_obligations,
  public.project_commitments, public.project_payment_decisions,
  public.project_payment_votes, public.project_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.project_contributors, public.project_funding_obligations,
  public.project_commitments, public.project_payment_decisions,
  public.project_payment_votes, public.project_events TO service_role;

-- Audit rows are immutable. Deletes happen only when the whole project is deleted.
CREATE FUNCTION public.trg_project_events_immutable()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM public.projects p WHERE p.id = OLD.project_id) THEN
    RETURN OLD;
  END IF;
  -- Account deletion nulls the actor; nothing else may change.
  IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - 'actor_id' - 'subject_user_id')
                        = (to_jsonb(OLD) - 'actor_id' - 'subject_user_id') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'project activity history cannot be changed' USING errcode = '42501';
END;
$$;
CREATE TRIGGER project_events_immutable BEFORE UPDATE OR DELETE ON public.project_events
  FOR EACH ROW EXECUTE FUNCTION public.trg_project_events_immutable();

-- ---------------------------------------------------------------------------
-- 3. Small helpers (internal)
-- ---------------------------------------------------------------------------
CREATE FUNCTION public._project_name(p_user_id uuid, p_fallback text DEFAULT 'Someone')
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT coalesce(
    (SELECT coalesce(public.display_first_name(display_name), nullif(btrim(display_name), ''))
     FROM public.profiles WHERE id = p_user_id),
    p_fallback);
$$;

CREATE FUNCTION public._project_naira(p_kobo bigint)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
  SELECT '₦' || rtrim(trim(to_char(p_kobo / 100.0, 'FM999,999,999,990.99')), '.');
$$;

CREATE FUNCTION public._project_log(
  p_project_id uuid, p_actor uuid, p_type text, p_summary text,
  p_public boolean DEFAULT false, p_subject uuid DEFAULT NULL, p_data jsonb DEFAULT '{}'::jsonb
) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $$
  INSERT INTO public.project_events (project_id, actor_id, subject_user_id, event_type, summary, is_public, data)
  VALUES (p_project_id, p_actor, p_subject, p_type, p_summary, p_public, coalesce(p_data, '{}'::jsonb));
$$;

CREATE FUNCTION public._project_notify(
  p_user_id uuid, p_project_id uuid, p_key text, p_type public.notification_type,
  p_title text, p_body text, p_url text DEFAULT NULL, p_actor uuid DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF p_user_id IS NULL OR p_user_id IS NOT DISTINCT FROM p_actor THEN
    RETURN;
  END IF;
  PERFORM public.create_notification(
    p_user_id, p_key, p_type, left(p_title, 120), left(p_body, 500),
    coalesce(p_url, format('/project/%s', p_project_id)),
    NULL, NULL, NULL, NULL, p_actor,
    jsonb_build_object('project_id', p_project_id), true);
END;
$$;

-- Every state change locks the project row first, which serialises concurrent
-- commitments, votes, removals and closure for one project.
CREATE FUNCTION public._project_lock(p_project_id uuid)
RETURNS public.projects LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v public.projects%rowtype;
BEGIN
  SELECT * INTO v FROM public.projects WHERE id = p_project_id FOR UPDATE;
  IF v.id IS NULL THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;
  RETURN v;
END;
$$;

CREATE FUNCTION public._project_assert_live(p_project public.projects)
RETURNS void LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN
  IF p_project.status <> 'live' THEN
    RAISE EXCEPTION 'this project is closed' USING errcode = '55000';
  END IF;
END;
$$;

CREATE FUNCTION public.project_is_contributor(p_project_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_contributors c
    WHERE c.project_id = p_project_id AND c.user_id = p_user_id AND c.status = 'active');
$$;

CREATE FUNCTION public.project_is_blocked(p_project_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_contributors c
    WHERE c.project_id = p_project_id AND c.user_id = p_user_id AND c.status = 'blocked');
$$;

CREATE FUNCTION public.project_may_fund(p_project_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = p_project_id AND p.status = 'live'
      AND NOT public.project_is_blocked(p.id, p_user_id)
      AND NOT public.users_block_each_other(p_user_id, p.creator_id)
      AND (
        p.funding_visibility = 'public'
        OR p.creator_id = p_user_id
        OR public.project_is_contributor(p.id, p_user_id)
        OR EXISTS (SELECT 1 FROM public.project_contributor_invitations i
                   WHERE i.project_id = p.id AND i.invitee_id = p_user_id)
      ));
$$;

CREATE FUNCTION public._project_committed_kobo(p_obligation_id uuid)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT coalesce(sum(amount_kobo), 0)::bigint FROM public.project_commitments
  WHERE obligation_id = p_obligation_id AND status IN ('reserved', 'secured', 'paid', 'applied');
$$;

-- Moves one funder's money between available and locked. Never creates money.
CREATE FUNCTION public._project_move(
  p_reference text, p_user_id uuid, p_project_id uuid, p_lock_kobo bigint,
  p_type public.wallet_transaction_type, p_description text, p_metadata jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_tx uuid;
BEGIN
  IF p_lock_kobo = 0 THEN
    RETURN;
  END IF;
  PERFORM public.ensure_wallet_account(p_user_id);
  IF p_lock_kobo > 0 AND (
    SELECT available_balance FROM public.wallets WHERE user_id = p_user_id FOR UPDATE
  ) < p_lock_kobo THEN
    RAISE EXCEPTION 'insufficient available balance' USING errcode = '55000';
  END IF;
  v_tx := public.wallet_apply_entry(
    p_reference, p_user_id, NULL, p_type, -p_lock_kobo, p_lock_kobo, p_description, p_metadata);
  UPDATE public.wallet_transactions SET project_id = p_project_id WHERE id = v_tx;
END;
$$;

CREATE FUNCTION public._project_join(p_project_id uuid, p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_new boolean;
BEGIN
  INSERT INTO public.project_contributors (project_id, user_id)
  VALUES (p_project_id, p_user_id)
  ON CONFLICT (project_id, user_id) DO UPDATE
    SET status = 'active', joined_at = now(), removed_at = NULL
    WHERE public.project_contributors.status = 'removed'
  RETURNING true INTO v_new;

  PERFORM public.add_project_group_conversation_member(p_project_id, p_user_id, 'contributor');
  IF v_new THEN
    PERFORM public._project_log(p_project_id, p_user_id, 'contributor_joined',
      public._project_name(p_user_id) || ' joined as a contributor', false, p_user_id);
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Obligation state transitions (internal)
-- ---------------------------------------------------------------------------
CREATE FUNCTION public._project_release_commitment(
  p_commitment_id uuid, p_status public.project_commitment_status, p_description text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  c public.project_commitments%rowtype;
BEGIN
  SELECT * INTO c FROM public.project_commitments WHERE id = p_commitment_id FOR UPDATE;
  IF c.status NOT IN ('reserved', 'secured') THEN
    RETURN;
  END IF;
  PERFORM public._project_move(
    format('project_release:%s:%s', c.id, c.revision), c.contributor_id, c.project_id,
    -c.amount_kobo, 'project_release', p_description,
    jsonb_build_object('project_id', c.project_id, 'obligation_id', c.obligation_id, 'commitment_id', c.id));
  UPDATE public.project_commitments SET status = p_status, updated_at = now() WHERE id = c.id;
END;
$$;

CREATE FUNCTION public._project_close_obligation(
  p_obligation_id uuid, p_status public.project_obligation_status, p_actor uuid DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  o public.project_funding_obligations%rowtype;
  v_subject text;
  v_funder uuid;
  r record;
BEGIN
  SELECT * INTO o FROM public.project_funding_obligations WHERE id = p_obligation_id FOR UPDATE;
  IF o.status NOT IN ('open', 'funded') THEN
    RETURN;
  END IF;

  FOR r IN
    SELECT id, contributor_id FROM public.project_commitments
    WHERE obligation_id = o.id AND status IN ('reserved', 'secured')
    ORDER BY contributor_id
  LOOP
    PERFORM public._project_release_commitment(r.id, 'released', 'Project funds released');
  END LOOP;

  UPDATE public.project_funding_obligations SET status = p_status, closed_at = now() WHERE id = o.id;

  v_subject := CASE o.kind WHEN 'worker_fee' THEN
      'Funding for ' || public._project_name(
        (SELECT worker_id FROM public.project_assignments WHERE id = o.assignment_id), 'a worker')
    ELSE 'Removal funding' END;
  PERFORM public._project_log(o.project_id, p_actor, 'funding_' || p_status::text,
    v_subject || CASE p_status WHEN 'expired' THEN ' expired' ELSE ' was cancelled' END
      || '; reserved money was released', false, NULL,
    jsonb_build_object('obligation_id', o.id));

  FOR v_funder IN
    SELECT DISTINCT contributor_id FROM public.project_commitments
    WHERE obligation_id = o.id AND status = 'released'
    UNION SELECT o.created_by
  LOOP
    PERFORM public._project_notify(v_funder, o.project_id,
      format('project_obligation:%s:%s', o.id, p_status), 'project_funding_expired',
      CASE p_status WHEN 'expired' THEN 'Funding expired' ELSE 'Funding cancelled' END,
      v_subject || ' ended. Any money you reserved is back in your wallet.',
      format('/project/%s?tab=decisions', o.project_id), p_actor);
  END LOOP;
END;
$$;

CREATE FUNCTION public._project_has_due(p_project_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_funding_obligations
    WHERE project_id = p_project_id
      AND ((status = 'open' AND deadline_at <= now())
        OR (status = 'funded' AND kind = 'worker_fee' AND accept_by_at <= now())));
$$;

CREATE FUNCTION public._project_expire_due(p_project_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  r record;
  n integer := 0;
BEGIN
  FOR r IN
    SELECT id FROM public.project_funding_obligations
    WHERE project_id = p_project_id
      AND ((status = 'open' AND deadline_at <= now())
        OR (status = 'funded' AND kind = 'worker_fee' AND accept_by_at <= now()))
    ORDER BY created_at
  LOOP
    PERFORM public._project_close_obligation(r.id, 'expired');
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

-- Secured money tied to one contributor that has not been paid out yet.
CREATE FUNCTION public._project_removal_lines(p_project_id uuid, p_user_id uuid)
RETURNS TABLE(obligation_id uuid, assignment_id uuid, amount_kobo bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT o.id, o.assignment_id, sum(c.amount_kobo)::bigint
  FROM public.project_commitments c
  JOIN public.project_funding_obligations o ON o.id = c.obligation_id
  WHERE c.project_id = p_project_id AND c.contributor_id = p_user_id
    AND c.status = 'secured' AND o.kind = 'worker_fee'
  GROUP BY o.id, o.assignment_id
  ORDER BY o.id;
$$;

CREATE FUNCTION public._project_execute_removal(p_obligation_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  o public.project_funding_obligations%rowtype;
  p public.projects%rowtype;
  v_required bigint;
  v_provided bigint;
  v_lines jsonb;
  v_shares jsonb;
  r record;
BEGIN
  SELECT * INTO o FROM public.project_funding_obligations WHERE id = p_obligation_id FOR UPDATE;
  SELECT * INTO p FROM public.projects WHERE id = o.project_id;

  SELECT coalesce(sum(l.amount_kobo), 0),
         coalesce(jsonb_agg(jsonb_build_object(
           'obligation_id', l.obligation_id, 'assignment_id', l.assignment_id,
           'amount_kobo', l.amount_kobo)), '[]'::jsonb)
  INTO v_required, v_lines
  FROM public._project_removal_lines(o.project_id, o.target_user_id) l;

  SELECT coalesce(sum(amount_kobo), 0) INTO v_provided
  FROM public.project_commitments WHERE obligation_id = o.id AND status = 'secured';

  IF v_provided <> v_required THEN
    RAISE EXCEPTION 'removal settlement no longer matches the secured amount' USING errcode = '55000';
  END IF;

  -- Split each replacement funder across the affected workers in proportion to the
  -- removed amounts: floor every share, then lay the leftover kobo end to end so
  -- every funder and every worker fee still adds up exactly.
  SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO v_shares
  FROM (
    WITH need AS (
      SELECT l.obligation_id AS oid, l.amount_kobo AS need
      FROM public._project_removal_lines(o.project_id, o.target_user_id) l
    ), have AS (
      SELECT contributor_id AS uid, sum(amount_kobo)::bigint AS have
      FROM public.project_commitments WHERE obligation_id = o.id AND status = 'secured'
      GROUP BY contributor_id
    ), base AS (
      SELECT h.uid, n.oid, h.have, n.need, floor(h.have::numeric * n.need / v_required)::bigint AS amt
      FROM have h CROSS JOIN need n
    ), rows_left AS (
      SELECT uid, sum(left_kobo) OVER (ORDER BY uid) - left_kobo AS lo, sum(left_kobo) OVER (ORDER BY uid) AS hi
      FROM (SELECT uid, max(have) - sum(amt) AS left_kobo FROM base GROUP BY uid) r
    ), cols_left AS (
      SELECT oid, sum(left_kobo) OVER (ORDER BY oid) - left_kobo AS lo, sum(left_kobo) OVER (ORDER BY oid) AS hi
      FROM (SELECT oid, max(need) - sum(amt) AS left_kobo FROM base GROUP BY oid) c
    )
    SELECT b.uid, b.oid,
      (b.amt + greatest(0, least(rl.hi, cl.hi) - greatest(rl.lo, cl.lo)))::bigint AS amt
    FROM base b
    JOIN rows_left rl ON rl.uid = b.uid
    JOIN cols_left cl ON cl.oid = b.oid
  ) x;

  -- Return the removed contributor's unpaid money (secured and any open reservations).
  FOR r IN
    SELECT id FROM public.project_commitments
    WHERE project_id = o.project_id AND contributor_id = o.target_user_id
      AND status IN ('secured', 'reserved')
    ORDER BY id
  LOOP
    PERFORM public._project_release_commitment(r.id,
      CASE WHEN (SELECT status FROM public.project_commitments WHERE id = r.id) = 'secured'
        THEN 'refunded'::public.project_commitment_status
        ELSE 'released'::public.project_commitment_status END,
      'Contributor removal settlement');
  END LOOP;

  INSERT INTO public.project_commitments
    (project_id, obligation_id, contributor_id, amount_kobo, status, source_obligation_id)
  SELECT o.project_id, x.oid, x.uid, x.amt, 'secured', o.id
  FROM jsonb_to_recordset(v_shares) AS x(uid uuid, oid uuid, amt bigint) WHERE x.amt > 0;
  FOR r IN SELECT DISTINCT contributor_id FROM public.project_commitments
           WHERE obligation_id = o.id AND status = 'secured'
  LOOP
    PERFORM public._project_join(o.project_id, r.contributor_id);
  END LOOP;
  UPDATE public.project_commitments SET status = 'applied', updated_at = now()
  WHERE obligation_id = o.id AND status = 'secured';

  INSERT INTO public.project_contributors (project_id, user_id, status, removed_at)
  VALUES (o.project_id, o.target_user_id, 'blocked', now())
  ON CONFLICT (project_id, user_id) DO UPDATE SET status = 'blocked', removed_at = now();

  DELETE FROM public.project_contributor_invitations
  WHERE project_id = o.project_id AND invitee_id = o.target_user_id;

  -- Someone who is also working on the project keeps the access their job needs.
  IF NOT EXISTS (
    SELECT 1 FROM public.project_assignments a
    WHERE a.project_id = o.project_id AND a.worker_id = o.target_user_id
      AND a.status IN ('accepted', 'commenced', 'completed')
  ) THEN
    DELETE FROM public.project_group_conversation_members m
    USING public.project_group_conversations g
    WHERE m.conversation_id = g.id AND g.project_id = o.project_id AND m.user_id = o.target_user_id;
  END IF;

  UPDATE public.project_funding_obligations
  SET status = 'executed', funded_at = coalesce(funded_at, now()), closed_at = now(),
      settlement = jsonb_build_object('refunded_kobo', v_required, 'lines', v_lines)
  WHERE id = o.id;

  PERFORM public._project_log(o.project_id, p.creator_id, 'contributor_removed',
    format('%s was removed. %s returned to them. Reason: %s',
      public._project_name(o.target_user_id), public._project_naira(v_required), o.reason),
    false, o.target_user_id,
    jsonb_build_object('obligation_id', o.id, 'refunded_kobo', v_required, 'lines', v_lines));
  PERFORM public._project_notify(o.target_user_id, o.project_id,
    'project_removal:' || o.id::text, 'project_membership', 'Removed from a project',
    format('You were removed from "%s". %s is back in your wallet. Reason: %s',
      p.title, public._project_naira(v_required), o.reason), '/wallet');
END;
$$;

CREATE FUNCTION public._project_mark_funded(p_obligation_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  o public.project_funding_obligations%rowtype;
  p public.projects%rowtype;
  r record;
BEGIN
  SELECT * INTO o FROM public.project_funding_obligations WHERE id = p_obligation_id FOR UPDATE;
  SELECT * INTO p FROM public.projects WHERE id = o.project_id;

  UPDATE public.project_commitments SET status = 'secured', updated_at = now()
  WHERE obligation_id = o.id AND status = 'reserved';
  UPDATE public.project_funding_obligations
  SET status = 'funded', funded_at = now(),
      accept_by_at = CASE WHEN kind = 'worker_fee' THEN now() + interval '48 hours' END
  WHERE id = o.id;
  PERFORM public._project_log(o.project_id, NULL, 'funding_passed',
    format('%s fully funded (%s)',
      CASE o.kind WHEN 'worker_fee' THEN 'Worker fee' ELSE 'Removal settlement' END,
      public._project_naira(o.amount_kobo)), false, NULL, jsonb_build_object('obligation_id', o.id));

  IF o.kind = 'removal' THEN
    PERFORM public._project_execute_removal(o.id);
    PERFORM public._project_notify(p.creator_id, p.id, 'project_obligation:' || o.id::text || ':funded',
      'project_funding_reached', 'Removal completed',
      'The removal settlement was funded and the contributor has been removed.',
      format('/project/%s?tab=contributors', p.id));
    RETURN;
  END IF;

  FOR r IN SELECT DISTINCT contributor_id FROM public.project_commitments
           WHERE obligation_id = o.id AND status = 'secured'
  LOOP
    PERFORM public._project_join(o.project_id, r.contributor_id);
    PERFORM public._project_notify(r.contributor_id, p.id,
      format('project_obligation:%s:funded:%s', o.id, r.contributor_id), 'project_funding_reached',
      'Worker fee fully funded', format('The worker fee on "%s" is fully funded.', p.title),
      format('/project/%s?tab=decisions', p.id));
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.project_commitments
                 WHERE obligation_id = o.id AND contributor_id = p.creator_id) THEN
    PERFORM public._project_notify(p.creator_id, p.id,
      format('project_obligation:%s:funded:%s', o.id, p.creator_id), 'project_funding_reached',
      'Ready to accept your worker',
      format('The fee on "%s" is fully funded. Accept the worker within 48 hours.', p.title),
      format('/project/%s?tab=decisions', p.id));
  END IF;
END;
$$;

-- Sets (not adds) one person's commitment. 0 withdraws it.
CREATE FUNCTION public._project_set_commitment(p_obligation_id uuid, p_user_id uuid, p_amount_kobo bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  o public.project_funding_obligations%rowtype;
  p public.projects%rowtype;
  c public.project_commitments%rowtype;
  v_others bigint;
  v_room bigint;
  v_floor bigint;
  v_meta jsonb;
BEGIN
  SELECT * INTO o FROM public.project_funding_obligations WHERE id = p_obligation_id;
  p := public._project_lock(o.project_id);
  SELECT * INTO o FROM public.project_funding_obligations WHERE id = p_obligation_id FOR UPDATE;

  PERFORM public._project_assert_live(p);
  IF o.status <> 'open' OR o.deadline_at <= now() THEN
    RAISE EXCEPTION 'this funding decision is closed' USING errcode = '55000';
  END IF;

  SELECT * INTO c FROM public.project_commitments
  WHERE obligation_id = o.id AND contributor_id = p_user_id AND status = 'reserved' FOR UPDATE;

  IF p_amount_kobo = 0 THEN
    IF c.id IS NULL THEN
      RETURN;
    END IF;
    PERFORM public._project_release_commitment(c.id, 'released', 'Commitment withdrawn');
    PERFORM public._project_log(o.project_id, p_user_id, 'commitment_withdrawn',
      public._project_name(p_user_id) || ' withdrew a commitment', false, p_user_id,
      jsonb_build_object('obligation_id', o.id, 'amount_kobo', c.amount_kobo));
    RETURN;
  END IF;

  IF NOT public.project_may_fund(o.project_id, p_user_id) THEN
    RAISE EXCEPTION 'you cannot contribute to this project' USING errcode = '42501';
  END IF;
  IF o.kind = 'worker_fee' AND EXISTS (
    SELECT 1 FROM public.project_assignments a WHERE a.id = o.assignment_id AND a.worker_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'you cannot fund your own fee' USING errcode = '42501';
  END IF;
  IF o.kind = 'removal' THEN
    IF o.target_user_id = p_user_id THEN
      RAISE EXCEPTION 'you cannot fund your own removal' USING errcode = '42501';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public._project_removal_lines(o.project_id, o.target_user_id) l
      JOIN public.project_assignments a ON a.id = l.assignment_id WHERE a.worker_id = p_user_id
    ) THEN
      RAISE EXCEPTION 'you cannot replace money that secures your own fee' USING errcode = '42501';
    END IF;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.project_funding_obligations x
    WHERE x.project_id = o.project_id AND x.kind = 'removal' AND x.status = 'open'
      AND x.target_user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'you cannot contribute while your removal is pending' USING errcode = '55000';
  END IF;

  SELECT public._project_committed_kobo(o.id) - coalesce(c.amount_kobo, 0) INTO v_others;
  v_room := o.amount_kobo - v_others;
  IF p_amount_kobo > v_room THEN
    RAISE EXCEPTION 'only % is still needed', public._project_naira(v_room) USING errcode = '55000';
  END IF;
  -- The project minimum never stops the exact remainder from being filled.
  v_floor := CASE WHEN v_room < p.min_contribution_kobo THEN 1 ELSE p.min_contribution_kobo END;
  IF p_amount_kobo < v_floor THEN
    RAISE EXCEPTION 'contribution is below the minimum of %', public._project_naira(v_floor)
      USING errcode = '55000';
  END IF;

  IF c.id IS NULL THEN
    INSERT INTO public.project_commitments (project_id, obligation_id, contributor_id, amount_kobo)
    VALUES (o.project_id, o.id, p_user_id, p_amount_kobo) RETURNING * INTO c;
    v_meta := jsonb_build_object('project_id', o.project_id, 'obligation_id', o.id, 'commitment_id', c.id);
    PERFORM public._project_move(format('project_commit:%s:1', c.id), p_user_id, o.project_id,
      p_amount_kobo, 'project_commitment', 'Project funds reserved', v_meta);
    PERFORM public._project_log(o.project_id, p_user_id, 'commitment_made',
      format('%s committed %s', public._project_name(p_user_id), public._project_naira(p_amount_kobo)),
      false, p_user_id, jsonb_build_object('obligation_id', o.id, 'amount_kobo', p_amount_kobo));
    PERFORM public._project_notify(p.creator_id, p.id,
      format('project_commit:%s', c.id), 'project_contribution_received', 'New commitment',
      format('%s committed %s on "%s".', public._project_name(p_user_id),
        public._project_naira(p_amount_kobo), p.title),
      format('/project/%s?tab=decisions', p.id), p_user_id);
  ELSIF c.amount_kobo <> p_amount_kobo THEN
    v_meta := jsonb_build_object('project_id', o.project_id, 'obligation_id', o.id, 'commitment_id', c.id);
    PERFORM public._project_move(format('project_commit:%s:%s', c.id, c.revision + 1), p_user_id,
      o.project_id, p_amount_kobo - c.amount_kobo,
      CASE WHEN p_amount_kobo > c.amount_kobo THEN 'project_commitment'::public.wallet_transaction_type
           ELSE 'project_release'::public.wallet_transaction_type END,
      'Project commitment updated', v_meta);
    UPDATE public.project_commitments
    SET amount_kobo = p_amount_kobo, revision = revision + 1, updated_at = now() WHERE id = c.id;
    PERFORM public._project_log(o.project_id, p_user_id, 'commitment_updated',
      format('%s changed a commitment to %s', public._project_name(p_user_id),
        public._project_naira(p_amount_kobo)),
      false, p_user_id, jsonb_build_object('obligation_id', o.id, 'amount_kobo', p_amount_kobo));
  END IF;

  IF v_others + p_amount_kobo = o.amount_kobo THEN
    PERFORM public._project_mark_funded(o.id);
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Offers and acceptance
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.project_worker_response_awaiting_creator_review(p_assignment_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_assignments a
    JOIN public.project_assignment_terms t ON t.id = a.active_terms_id
    WHERE a.id = p_assignment_id AND a.status IN ('offered', 'terms_negotiation')
      AND t.proposed_by = a.worker_id AND t.creator_agreed_at IS NULL);
$$;

CREATE OR REPLACE FUNCTION public.respond_to_project(
  p_project_id uuid,
  p_message text DEFAULT NULL,
  p_compensation_major numeric DEFAULT NULL,
  p_proposed_delivery_duration_value integer DEFAULT NULL,
  p_proposed_delivery_duration_unit public.delivery_duration_unit DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  p public.projects%rowtype;
  a public.project_assignments%rowtype;
  o public.project_funding_obligations%rowtype;
  v_seconds bigint;
  v_kobo bigint;
  v_terms uuid;
  v_version integer := 1;
  v_is_new boolean := false;
BEGIN
  PERFORM public.assert_may_view_project(p_project_id, v_user);
  p := public._project_lock(p_project_id);
  PERFORM public._project_assert_live(p);
  IF p.creator_id = v_user THEN
    RAISE EXCEPTION 'creator cannot respond to own project' USING errcode = '55000';
  END IF;

  v_seconds := public.assert_valid_proposed_delivery_duration(
    p_proposed_delivery_duration_value, p_proposed_delivery_duration_unit);
  IF p_compensation_major IS NULL OR p_compensation_major <= 0 THEN
    RAISE EXCEPTION 'compensation must be positive' USING errcode = '22023';
  END IF;
  v_kobo := public.ngn_major_to_kobo(p_compensation_major);

  PERFORM public._project_expire_due(p_project_id);

  SELECT * INTO a FROM public.project_assignments
  WHERE project_id = p_project_id AND worker_id = v_user
    AND status IN ('offered', 'terms_negotiation')
  ORDER BY created_at DESC LIMIT 1 FOR UPDATE;

  IF a.id IS NULL THEN
    v_is_new := true;
    INSERT INTO public.project_assignments (project_id, creator_id, worker_id, compensation_total_kobo, due_at)
    VALUES (p_project_id, p.creator_id, v_user, v_kobo, now() + make_interval(secs => v_seconds))
    RETURNING * INTO a;
  ELSE
    SELECT * INTO o FROM public.project_funding_obligations
    WHERE assignment_id = a.id AND status IN ('open', 'funded');
    IF o.status = 'funded' THEN
      RAISE EXCEPTION 'your offer is already funded; withdraw it to change it' USING errcode = '55000';
    END IF;
    IF o.id IS NOT NULL THEN
      PERFORM public._project_close_obligation(o.id, 'cancelled', v_user);
    END IF;
    SELECT coalesce(max(version), 0) + 1 INTO v_version
    FROM public.project_assignment_terms WHERE assignment_id = a.id;
  END IF;

  INSERT INTO public.project_assignment_terms (
    assignment_id, version, title, description, deliverables, compensation_total_kobo, due_at,
    status, proposed_by, worker_agreed_at, proposed_delivery_duration_seconds,
    proposed_delivery_duration_value, proposed_delivery_duration_unit)
  VALUES (a.id, v_version, p.title, coalesce(btrim(p_message), ''), '', v_kobo,
    now() + make_interval(secs => v_seconds), 'proposed', v_user, now(), v_seconds,
    p_proposed_delivery_duration_value, p_proposed_delivery_duration_unit)
  RETURNING id INTO v_terms;

  UPDATE public.project_assignments
  SET status = CASE WHEN v_is_new THEN status ELSE 'terms_negotiation' END,
      active_terms_id = v_terms, compensation_total_kobo = v_kobo,
      due_at = now() + make_interval(secs => v_seconds), updated_at = now()
  WHERE id = a.id;

  PERFORM public._project_log(p_project_id, v_user,
    CASE WHEN v_is_new THEN 'offer_submitted' ELSE 'offer_updated' END,
    format('%s %s an offer of %s', public._project_name(v_user),
      CASE WHEN v_is_new THEN 'sent' ELSE 'updated' END, public._project_naira(v_kobo)),
    false, v_user, jsonb_build_object('assignment_id', a.id));
  PERFORM public._project_notify(p.creator_id, p.id, format('project_offer:%s:%s', a.id, v_version),
    'project_offer_received', CASE WHEN v_is_new THEN 'New offer' ELSE 'Offer updated' END,
    format('%s offered %s on "%s".', public._project_name(v_user), public._project_naira(v_kobo), p.title),
    format('/project/%s?tab=workers', p.id), v_user);
  RETURN a.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.withdraw_project_response(p_project_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_authenticated();
  v_id uuid;
BEGIN
  PERFORM public._project_lock(p_project_id);
  SELECT a.id INTO v_id FROM public.project_assignments a
  WHERE a.project_id = p_project_id AND a.worker_id = v_user
    AND a.status IN ('offered', 'terms_negotiation')
  ORDER BY a.created_at DESC LIMIT 1 FOR UPDATE;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'response not found' USING errcode = 'P0002';
  END IF;

  PERFORM public._project_close_obligation(o.id, 'cancelled', v_user)
  FROM public.project_funding_obligations o
  WHERE o.assignment_id = v_id AND o.status IN ('open', 'funded');

  UPDATE public.project_assignments
  SET status = 'cancelled', cancelled_at = now(), updated_at = now() WHERE id = v_id;
  PERFORM public._project_log(p_project_id, v_user, 'offer_withdrawn',
    public._project_name(v_user) || ' withdrew an offer', false, v_user,
    jsonb_build_object('assignment_id', v_id));
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_project_worker_response(p_assignment_id uuid, p_reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  a public.project_assignments%rowtype;
  v_reason text := nullif(btrim(p_reason), '');
BEGIN
  IF char_length(coalesce(v_reason, '')) > 500 THEN
    RAISE EXCEPTION 'rejection reason must be 500 characters or fewer' USING errcode = '22023';
  END IF;
  SELECT * INTO a FROM public.project_assignments WHERE id = p_assignment_id AND creator_id = v_user;
  IF a.id IS NULL THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;
  PERFORM public._project_lock(a.project_id);
  SELECT * INTO a FROM public.project_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF a.status = 'cancelled' THEN
    RETURN;
  END IF;
  IF a.status NOT IN ('offered', 'terms_negotiation') THEN
    RAISE EXCEPTION 'this response is no longer available for rejection' USING errcode = '55000';
  END IF;

  PERFORM public._project_close_obligation(o.id, 'cancelled', v_user)
  FROM public.project_funding_obligations o
  WHERE o.assignment_id = a.id AND o.status IN ('open', 'funded');

  UPDATE public.project_assignments
  SET status = 'cancelled', cancelled_at = now(), updated_at = now() WHERE id = a.id;
  PERFORM public._project_log(a.project_id, v_user, 'offer_declined',
    public._project_name(a.worker_id, 'A worker') || ' was not selected', false, a.worker_id,
    jsonb_build_object('assignment_id', a.id));
  PERFORM public._project_notify(a.worker_id, a.project_id,
    'project_assignment:' || a.id::text || ':rejected_by_creator', 'response_not_selected', 'Not selected',
    public._project_name(v_user, 'The project creator') || ' decided not to select you'
      || CASE WHEN v_reason IS NULL THEN ' for this project.' ELSE '. They said: ' || v_reason END,
    NULL, v_user);
END;
$$;

-- Internal: the obligation must already be funded.
CREATE FUNCTION public._project_accept_worker(p_assignment_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  a public.project_assignments%rowtype;
  o public.project_funding_obligations%rowtype;
  t public.project_assignment_terms%rowtype;
BEGIN
  SELECT * INTO a FROM public.project_assignments WHERE id = p_assignment_id FOR UPDATE;
  SELECT * INTO t FROM public.project_assignment_terms WHERE id = a.active_terms_id FOR UPDATE;
  SELECT * INTO o FROM public.project_funding_obligations
  WHERE assignment_id = a.id AND status = 'funded' FOR UPDATE;

  IF o.id IS NULL OR o.terms_id IS DISTINCT FROM t.id OR o.amount_kobo <> t.compensation_total_kobo
     OR public._project_committed_kobo(o.id) <> o.amount_kobo THEN
    RAISE EXCEPTION 'this worker''s fee is not fully funded' USING errcode = '55000';
  END IF;

  UPDATE public.project_assignment_terms SET status = 'agreed', creator_agreed_at = now() WHERE id = t.id;
  UPDATE public.project_assignments
  SET status = 'accepted', compensation_total_kobo = t.compensation_total_kobo,
      accepted_at = now(), updated_at = now()
  WHERE id = a.id;
  UPDATE public.project_funding_obligations SET status = 'executed', closed_at = now() WHERE id = o.id;

  PERFORM public._append_project_group_worker_assigned_message(a.project_id, a.id, a.worker_id, a.creator_id);
  PERFORM public._project_log(a.project_id, a.creator_id, 'worker_accepted',
    public._project_name(a.worker_id, 'A worker') || ' was accepted', true, a.worker_id,
    jsonb_build_object('assignment_id', a.id));
  PERFORM public._project_notify(a.worker_id, a.project_id,
    'project_assignment:' || a.id::text || ':accepted_by_creator', 'response_accepted',
    public._project_name(a.creator_id, 'The project creator') || ' accepted your offer',
    'Your fee is secured. Open the project to start work.',
    format('/project/%s/assignment/%s', a.project_id, a.id), a.creator_id);
END;
$$;

CREATE FUNCTION public._project_lock_reviewable_offer(p_assignment_id uuid, p_creator_id uuid)
RETURNS public.project_assignments LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  a public.project_assignments%rowtype;
  p public.projects%rowtype;
BEGIN
  SELECT * INTO a FROM public.project_assignments
  WHERE id = p_assignment_id AND creator_id = p_creator_id;
  IF a.id IS NULL THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;
  p := public._project_lock(a.project_id);
  PERFORM public._project_assert_live(p);
  PERFORM public._project_expire_due(a.project_id);
  SELECT * INTO a FROM public.project_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF NOT public.project_worker_response_awaiting_creator_review(a.id) THEN
    RAISE EXCEPTION 'this response is no longer available' USING errcode = '55000';
  END IF;
  PERFORM public.assert_users_not_blocked(p_creator_id, a.worker_id);
  RETURN a;
END;
$$;

CREATE FUNCTION public.accept_project_worker_response(p_assignment_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
BEGIN
  IF EXISTS (SELECT 1 FROM public.project_assignments
             WHERE id = p_assignment_id AND creator_id = v_user
               AND status IN ('accepted', 'commenced', 'completed')) THEN
    RETURN;
  END IF;
  PERFORM public._project_lock_reviewable_offer(p_assignment_id, v_user);
  PERFORM public._project_accept_worker(p_assignment_id);
END;
$$;

-- Option A: the creator pays the whole fee and accepts in one step.
CREATE FUNCTION public.fund_and_accept_project_worker(p_assignment_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  a public.project_assignments%rowtype;
  v_obligation uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.project_assignments
             WHERE id = p_assignment_id AND creator_id = v_user
               AND status IN ('accepted', 'commenced', 'completed')) THEN
    RETURN;
  END IF;
  a := public._project_lock_reviewable_offer(p_assignment_id, v_user);
  IF EXISTS (SELECT 1 FROM public.project_funding_obligations
             WHERE assignment_id = a.id AND status IN ('open', 'funded')) THEN
    RAISE EXCEPTION 'a funding decision is already open for this worker' USING errcode = '55000';
  END IF;
  INSERT INTO public.project_funding_obligations
    (project_id, kind, amount_kobo, assignment_id, terms_id, deadline_at, created_by)
  VALUES (a.project_id, 'worker_fee', a.compensation_total_kobo, a.id, a.active_terms_id,
    now() + interval '48 hours', v_user)
  RETURNING id INTO v_obligation;
  PERFORM public._project_set_commitment(v_obligation, v_user, a.compensation_total_kobo);
  PERFORM public._project_accept_worker(a.id);
END;
$$;

-- Option B: open a worker-specific funding decision.
CREATE FUNCTION public.open_project_worker_funding(p_assignment_id uuid, p_window_hours integer DEFAULT 48)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  a public.project_assignments%rowtype;
  p public.projects%rowtype;
  v_id uuid;
  r record;
BEGIN
  IF p_window_hours IS NULL OR p_window_hours NOT IN (48, 72, 168) THEN
    RAISE EXCEPTION 'funding window must be 48 hours, 3 days or 7 days' USING errcode = '22023';
  END IF;
  a := public._project_lock_reviewable_offer(p_assignment_id, v_user);
  SELECT id INTO v_id FROM public.project_funding_obligations
  WHERE assignment_id = a.id AND status IN ('open', 'funded');
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;
  SELECT * INTO p FROM public.projects WHERE id = a.project_id;

  INSERT INTO public.project_funding_obligations
    (project_id, kind, amount_kobo, assignment_id, terms_id, deadline_at, created_by)
  VALUES (a.project_id, 'worker_fee', a.compensation_total_kobo, a.id, a.active_terms_id,
    now() + make_interval(hours => p_window_hours), v_user)
  RETURNING id INTO v_id;

  PERFORM public._project_log(a.project_id, v_user, 'funding_opened',
    format('Funding opened for %s (%s)', public._project_name(a.worker_id, 'a worker'),
      public._project_naira(a.compensation_total_kobo)),
    true, a.worker_id, jsonb_build_object('obligation_id', v_id));
  FOR r IN
    SELECT user_id FROM public.project_contributors WHERE project_id = a.project_id AND status = 'active'
    UNION SELECT invitee_id FROM public.project_contributor_invitations WHERE project_id = a.project_id
  LOOP
    IF r.user_id <> a.worker_id THEN
      PERFORM public._project_notify(r.user_id, a.project_id,
        format('project_obligation:%s:opened:%s', v_id, r.user_id), 'project_funding_opened',
        'Funding needed', format('"%s" needs %s for a worker.', p.title,
          public._project_naira(a.compensation_total_kobo)),
        format('/project/%s?tab=decisions', a.project_id), v_user);
    END IF;
  END LOOP;
  RETURN v_id;
END;
$$;

CREATE FUNCTION public.set_project_commitment(p_obligation_id uuid, p_amount_major numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
BEGIN
  IF p_amount_major IS NULL OR p_amount_major < 0 THEN
    RAISE EXCEPTION 'amount must be zero or more' USING errcode = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.project_funding_obligations WHERE id = p_obligation_id) THEN
    RAISE EXCEPTION 'funding decision not found' USING errcode = 'P0002';
  END IF;
  PERFORM public._project_set_commitment(p_obligation_id, v_user,
    CASE WHEN p_amount_major = 0 THEN 0 ELSE public.ngn_major_to_kobo(p_amount_major) END);
END;
$$;

CREATE FUNCTION public.cancel_project_funding_decision(p_obligation_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  v_project uuid;
BEGIN
  SELECT o.project_id INTO v_project FROM public.project_funding_obligations o
  JOIN public.projects p ON p.id = o.project_id
  WHERE o.id = p_obligation_id AND p.creator_id = v_user;
  IF v_project IS NULL THEN
    RAISE EXCEPTION 'funding decision not found' USING errcode = 'P0002';
  END IF;
  PERFORM public._project_lock(v_project);
  IF NOT EXISTS (SELECT 1 FROM public.project_funding_obligations
                 WHERE id = p_obligation_id AND status IN ('open', 'funded')) THEN
    RAISE EXCEPTION 'this funding decision can no longer be cancelled' USING errcode = '55000';
  END IF;
  PERFORM public._project_close_obligation(p_obligation_id, 'cancelled', v_user);
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Work, payment decisions, disputes
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.project_assignment_open_payment_decision_id(p_assignment_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT id FROM public.project_payment_decisions
  WHERE assignment_id = p_assignment_id AND status = 'open' LIMIT 1;
$$;

-- The submission the creator has not yet accepted or sent back.
CREATE FUNCTION public.project_assignment_pending_submission_id(p_assignment_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT s.id FROM public.project_assignment_submissions s
  WHERE s.assignment_id = p_assignment_id
    AND NOT EXISTS (SELECT 1 FROM public.project_assignment_approvals a WHERE a.submission_id = s.id)
    AND NOT EXISTS (SELECT 1 FROM public.project_assignment_revisions r WHERE r.submission_id = s.id)
  ORDER BY s.created_at DESC LIMIT 1;
$$;

CREATE FUNCTION public.start_project_assignment(p_assignment_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  a public.project_assignments%rowtype;
  t public.project_assignment_terms%rowtype;
  v_now timestamptz := now();
  v_due timestamptz;
BEGIN
  SELECT * INTO a FROM public.project_assignments WHERE id = p_assignment_id AND worker_id = v_user;
  IF a.id IS NULL THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;
  PERFORM public._project_lock(a.project_id);
  SELECT * INTO a FROM public.project_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF a.status = 'commenced' THEN
    RETURN;
  END IF;
  IF a.status <> 'accepted' THEN
    RAISE EXCEPTION 'assignment must be accepted before commencement' USING errcode = '55000';
  END IF;
  SELECT * INTO t FROM public.project_assignment_terms WHERE id = a.active_terms_id;
  v_due := a.due_at;
  IF t.proposed_delivery_duration_seconds > 0 THEN
    v_due := v_now + make_interval(secs => t.proposed_delivery_duration_seconds);
    PERFORM public.assert_delivery_deadline_within_max_from_start(v_due, v_now);
  END IF;
  UPDATE public.project_assignments
  SET status = 'commenced', commenced_at = v_now, due_at = v_due, updated_at = v_now
  WHERE id = a.id;
  PERFORM public._project_log(a.project_id, v_user, 'work_started',
    public._project_name(v_user, 'A worker') || ' started work', false, v_user,
    jsonb_build_object('assignment_id', a.id));
  PERFORM public._project_notify(a.creator_id, a.project_id, 'project_assignment:' || a.id::text || ':started',
    'project_work_update', 'Work started', public._project_name(v_user, 'Your worker') || ' started work.',
    format('/project/%s/assignment/%s', a.project_id, a.id), v_user);
END;
$$;

CREATE FUNCTION public.project_assignment_submission_assert_may_submit(p_assignment_id uuid, p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  a public.project_assignments%rowtype;
BEGIN
  SELECT * INTO a FROM public.project_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF a.id IS NULL OR a.worker_id <> p_user_id THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;
  IF a.status <> 'commenced' THEN
    RAISE EXCEPTION 'assignment is not in progress' USING errcode = '55000';
  END IF;
  IF public.project_assignment_has_open_dispute(p_assignment_id) THEN
    RAISE EXCEPTION 'assignment has an open dispute' USING errcode = '55000';
  END IF;
  IF public.project_assignment_pending_submission_id(p_assignment_id) IS NOT NULL THEN
    RAISE EXCEPTION 'a submission is already awaiting review' USING errcode = '55000';
  END IF;
END;
$$;

CREATE FUNCTION public.discard_project_assignment_submission_drafts(p_assignment_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
BEGIN
  DELETE FROM public.project_group_messages m
  USING public.project_group_conversations g, public.project_assignments a
  WHERE a.id = p_assignment_id AND a.worker_id = v_user
    AND g.project_id = a.project_id AND m.conversation_id = g.id AND m.sender_id = v_user
    AND m.metadata->>'draft_submission' = 'true' AND NOT (m.metadata ? 'submission_id')
    AND (m.metadata->>'assignment_id')::uuid = p_assignment_id;
END;
$$;

CREATE FUNCTION public.begin_project_assignment_submission(
  p_assignment_id uuid, p_note text DEFAULT NULL, p_planned_attachments jsonb DEFAULT '[]'::jsonb
) RETURNS TABLE(message_id uuid, conversation_id uuid, attachment_id uuid, storage_path text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  a public.project_assignments%rowtype;
  v_conversation uuid;
  v_message uuid;
  v_item jsonb;
  v_attachment uuid;
  v_name text;
  v_mime text;
  v_size bigint;
  v_type public.conversation_attachment_type;
  v_path text;
BEGIN
  IF jsonb_typeof(p_planned_attachments) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_planned_attachments) > 10 THEN
    RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
  END IF;
  PERFORM public.project_assignment_submission_assert_may_submit(p_assignment_id, v_user);
  SELECT * INTO a FROM public.project_assignments WHERE id = p_assignment_id;
  v_conversation := public.ensure_project_group_conversation(a.project_id);
  PERFORM public.add_project_group_conversation_member(a.project_id, v_user, 'worker');
  PERFORM public.assert_in_app_profile_photo(v_user);
  PERFORM public.discard_project_assignment_submission_drafts(p_assignment_id);

  INSERT INTO public.project_group_messages (conversation_id, sender_id, message_type, body, metadata)
  VALUES (v_conversation, v_user, 'text', left(btrim(coalesce(p_note, '')), 2000),
    jsonb_build_object('draft_submission', true, 'assignment_id', p_assignment_id::text,
      'assignment_title', coalesce(
        (SELECT title FROM public.project_assignment_terms WHERE id = a.active_terms_id), '')))
  RETURNING id INTO v_message;

  IF jsonb_array_length(p_planned_attachments) = 0 THEN
    message_id := v_message;
    conversation_id := v_conversation;
    RETURN NEXT;
    RETURN;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_planned_attachments) LOOP
    v_name := nullif(btrim(v_item ->> 'file_name'), '');
    v_mime := nullif(btrim(v_item ->> 'mime_type'), '');
    v_type := (v_item ->> 'attachment_type')::public.conversation_attachment_type;
    v_size := (v_item ->> 'file_size')::bigint;
    IF v_mime IS NULL OR v_type IS NULL THEN
      RAISE EXCEPTION 'We couldn''t upload this file. Try again.' USING errcode = '22023';
    END IF;
    PERFORM public.conversation_attachment_validate_planned(v_name, v_mime, v_size, v_type);
    v_attachment := gen_random_uuid();
    v_path := public.conversation_chat_storage_path(
      v_user, v_conversation, v_message, v_attachment, coalesce(v_name, 'attachment'));
    INSERT INTO public.project_group_message_attachments
      (id, message_id, conversation_id, sender_id, storage_path, file_name, mime_type, file_size, attachment_type)
    VALUES (v_attachment, v_message, v_conversation, v_user, v_path, v_name,
      public.conversation_attachment_normalize_mime(v_mime), v_size, v_type);
    message_id := v_message;
    conversation_id := v_conversation;
    attachment_id := v_attachment;
    storage_path := v_path;
    RETURN NEXT;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_project_assignment_submission(p_message_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_authenticated();
  v_conversation uuid;
  v_metadata jsonb;
  v_assignment uuid;
  v_submission uuid;
  v_paths text[];
  v_note text;
  a public.project_assignments%rowtype;
BEGIN
  SELECT conversation_id, metadata, body INTO v_conversation, v_metadata, v_note
  FROM public.project_group_messages WHERE id = p_message_id AND sender_id = v_user FOR UPDATE;
  IF v_conversation IS NULL THEN
    RAISE EXCEPTION 'Could not submit deliverables. Try again.' USING errcode = '42501';
  END IF;
  IF coalesce(v_metadata->>'draft_submission', '') <> 'true' THEN
    SELECT id INTO v_submission FROM public.project_assignment_submissions
    WHERE group_message_id = p_message_id;
    IF v_submission IS NOT NULL THEN
      RETURN v_submission;
    END IF;
    RAISE EXCEPTION 'not a pending assignment submission' USING errcode = '55000';
  END IF;

  v_assignment := (v_metadata->>'assignment_id')::uuid;
  PERFORM public.project_assignment_submission_assert_may_submit(v_assignment, v_user);

  IF EXISTS (SELECT 1 FROM public.project_group_message_attachments
             WHERE message_id = p_message_id AND sender_id = v_user AND uploaded_at IS NULL) THEN
    PERFORM public.complete_request_message_with_attachments(p_message_id);
  END IF;
  SELECT coalesce(array_agg(storage_path ORDER BY created_at), '{}'::text[]) INTO v_paths
  FROM public.project_group_message_attachments
  WHERE message_id = p_message_id AND sender_id = v_user AND uploaded_at IS NOT NULL;
  IF nullif(btrim(v_note), '') IS NULL AND cardinality(v_paths) < 1 THEN
    RAISE EXCEPTION 'Add a message or at least one file' USING errcode = '22023';
  END IF;

  INSERT INTO public.project_assignment_submissions
    (assignment_id, submitted_by, note, evidence_paths, group_message_id)
  VALUES (v_assignment, v_user, nullif(btrim(v_note), ''), v_paths, p_message_id)
  RETURNING id INTO v_submission;

  UPDATE public.project_group_messages SET metadata = NULL, updated_at = now() WHERE id = p_message_id;
  SELECT * INTO a FROM public.project_assignments WHERE id = v_assignment;

  PERFORM public.append_project_group_assignment_system_message(
    v_conversation, 'assignment_submitted:' || v_submission::text,
    format('%s says the work is done', public._project_name(v_user)), v_user,
    jsonb_build_object('submission_id', v_submission::text, 'assignment_id', v_assignment::text,
      'project_id', a.project_id::text,
      'assignment_title', coalesce(
        (SELECT title FROM public.project_assignment_terms WHERE id = a.active_terms_id), '')));
  UPDATE public.project_group_conversations SET updated_at = now() WHERE id = v_conversation;

  PERFORM public._project_log(a.project_id, v_user, 'work_submitted',
    public._project_name(v_user, 'A worker') || ' submitted work', false, v_user,
    jsonb_build_object('assignment_id', a.id, 'submission_id', v_submission));
  PERFORM public._project_notify(a.creator_id, a.project_id, 'project_submission:' || v_submission::text,
    'project_work_update', 'Work submitted',
    public._project_name(v_user, 'Your worker') || ' submitted work for you to review.',
    format('/project/%s/assignment/%s', a.project_id, a.id), v_user);
  RETURN v_submission;
END;
$$;

CREATE FUNCTION public._project_send_back(p_submission_id uuid, p_actor uuid, p_note text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  a public.project_assignments%rowtype;
  v_revision uuid;
BEGIN
  SELECT a2.* INTO a FROM public.project_assignments a2
  JOIN public.project_assignment_submissions s ON s.assignment_id = a2.id
  WHERE s.id = p_submission_id;
  INSERT INTO public.project_assignment_revisions (submission_id, requested_by, note)
  VALUES (p_submission_id, p_actor, coalesce(btrim(p_note), '')) RETURNING id INTO v_revision;
  PERFORM public._project_log(a.project_id, p_actor, 'work_sent_back',
    'Work was sent back to ' || public._project_name(a.worker_id, 'the worker') || ' for changes',
    false, a.worker_id, jsonb_build_object('assignment_id', a.id, 'submission_id', p_submission_id));
  PERFORM public._project_notify(a.worker_id, a.project_id, 'project_revision:' || v_revision::text,
    'project_work_update', 'Changes requested',
    coalesce(nullif(btrim(p_note), ''), 'Open the assignment, update your work and submit again.'),
    format('/project/%s/assignment/%s', a.project_id, a.id));
  RETURN v_revision;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_project_assignment_revision(p_submission_id uuid, p_note text DEFAULT '')
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_authenticated();
  a public.project_assignments%rowtype;
BEGIN
  SELECT a2.* INTO a FROM public.project_assignments a2
  JOIN public.project_assignment_submissions s ON s.assignment_id = a2.id
  WHERE s.id = p_submission_id AND a2.creator_id = v_user;
  IF a.id IS NULL THEN
    RAISE EXCEPTION 'submission not found' USING errcode = 'P0002';
  END IF;
  PERFORM public._project_lock(a.project_id);
  IF public.project_assignment_pending_submission_id(a.id) IS DISTINCT FROM p_submission_id
     OR public.project_assignment_open_payment_decision_id(a.id) IS NOT NULL THEN
    RAISE EXCEPTION 'this submission can no longer be sent back' USING errcode = '55000';
  END IF;
  IF char_length(coalesce(p_note, '')) > 500 THEN
    RAISE EXCEPTION 'note must be 500 characters or fewer' USING errcode = '22023';
  END IF;
  RETURN public._project_send_back(p_submission_id, v_user, p_note);
END;
$$;

-- Pays the worker 90% from the funders' locked money; 10% goes to the platform.
CREATE FUNCTION public._project_release_payment(p_decision_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  d public.project_payment_decisions%rowtype;
  a public.project_assignments%rowtype;
  o public.project_funding_obligations%rowtype;
  v_charge record;
  v_provider bigint;
  v_fee bigint;
  v_reference text;
  v_payment uuid;
  v_tx uuid;
  r record;
BEGIN
  SELECT * INTO d FROM public.project_payment_decisions WHERE id = p_decision_id;
  SELECT * INTO a FROM public.project_assignments WHERE id = d.assignment_id FOR UPDATE;
  SELECT * INTO o FROM public.project_funding_obligations WHERE id = d.obligation_id FOR UPDATE;
  v_reference := 'project_payout:' || o.id::text;

  IF a.status <> 'commenced' OR public.project_assignment_has_open_dispute(a.id)
     OR (SELECT coalesce(sum(amount_kobo), 0) FROM public.project_commitments
         WHERE obligation_id = o.id AND status = 'secured') <> o.amount_kobo THEN
    RAISE EXCEPTION 'payment cannot be released' USING errcode = '55000';
  END IF;

  SELECT * INTO v_charge FROM public.compute_request_charge(public.kobo_to_ngn_major(o.amount_kobo));
  v_fee := public.ngn_major_to_kobo(v_charge.service_fee);
  v_provider := o.amount_kobo - v_fee;

  FOR r IN SELECT * FROM public.project_commitments
           WHERE obligation_id = o.id AND status = 'secured' ORDER BY contributor_id, id
  LOOP
    v_tx := public.wallet_apply_entry(
      format('%s:funder:%s', v_reference, r.id), r.contributor_id, NULL, 'project_settlement',
      0, -r.amount_kobo, 'Project worker paid',
      jsonb_build_object('project_id', a.project_id, 'obligation_id', o.id, 'commitment_id', r.id));
    UPDATE public.wallet_transactions SET project_id = a.project_id WHERE id = v_tx;
    UPDATE public.project_commitments SET status = 'paid', updated_at = now() WHERE id = r.id;
  END LOOP;

  PERFORM public.wallet_credit_kobo(
    v_reference || ':worker', a.worker_id, v_provider, 'project_assignment_payout',
    'Project assignment payment', NULL, NULL,
    jsonb_build_object('project_id', a.project_id, 'assignment_id', a.id));
  IF v_fee > 0 THEN
    PERFORM public.wallet_apply_entry(
      v_reference || ':fee', a.worker_id, NULL, 'service_fee', 0, 0, 'Project service fee',
      jsonb_build_object('project_id', a.project_id, 'assignment_id', a.id), NULL, v_fee);
  END IF;
  UPDATE public.wallet_transactions SET project_id = a.project_id
  WHERE reference IN (v_reference || ':worker', v_reference || ':fee');

  INSERT INTO public.project_assignment_payments
    (assignment_id, provider_kobo, fee_kobo, total_kobo, wallet_reference)
  VALUES (a.id, v_provider, v_fee, o.amount_kobo, v_reference)
  RETURNING id INTO v_payment;
  INSERT INTO public.project_assignment_approvals (submission_id, approved_by, payment_id)
  VALUES (d.submission_id, d.initiated_by, v_payment);
  UPDATE public.project_assignments
  SET status = 'completed', completed_at = now(), updated_at = now() WHERE id = a.id;

  PERFORM public.append_project_group_assignment_system_message(
    public.ensure_project_group_conversation(a.project_id),
    'assignment_payment_released:' || v_payment::text,
    format('Payment has been released to %s', public._project_name(a.worker_id, 'the worker')),
    d.initiated_by,
    jsonb_build_object('submission_id', d.submission_id::text, 'assignment_id', a.id::text,
      'project_id', a.project_id::text, 'payment_id', v_payment::text, 'worker_id', a.worker_id::text));
  PERFORM public._project_log(a.project_id, NULL, 'payment_released',
    format('%s released to %s', public._project_naira(v_provider),
      public._project_name(a.worker_id, 'the worker')), false, a.worker_id,
    jsonb_build_object('assignment_id', a.id, 'payment_id', v_payment));
  PERFORM public._project_log(a.project_id, NULL, 'service_fee',
    format('Service fee of %s retained', public._project_naira(v_fee)), false, NULL,
    jsonb_build_object('assignment_id', a.id, 'payment_id', v_payment, 'fee_kobo', v_fee));
  PERFORM public._project_notify(a.worker_id, a.project_id, 'project_payment:' || v_payment::text,
    'payment_received', 'You were paid',
    format('%s is in your wallet.', public._project_naira(v_provider)),
    format('/project/%s/assignment/%s', a.project_id, a.id));
  RETURN v_payment;
END;
$$;

-- Unanimous: any No fails it; silence at the deadline counts as Yes.
CREATE FUNCTION public._project_resolve_payment_decision(p_decision_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  d public.project_payment_decisions%rowtype;
  v_pending integer;
  v_no integer;
  v_payment uuid;
  r record;
BEGIN
  SELECT * INTO d FROM public.project_payment_decisions WHERE id = p_decision_id FOR UPDATE;
  IF d.status <> 'open' THEN
    RETURN;
  END IF;
  SELECT count(*) FILTER (WHERE vote IS NULL), count(*) FILTER (WHERE vote IS FALSE)
  INTO v_pending, v_no FROM public.project_payment_votes WHERE decision_id = d.id;
  IF v_pending > 0 AND d.closes_at > now() THEN
    RETURN;
  END IF;

  IF v_no > 0 THEN
    UPDATE public.project_payment_decisions SET status = 'failed', resolved_at = now() WHERE id = d.id;
    PERFORM public._project_log(d.project_id, NULL, 'payment_vote_failed',
      'Payment vote did not pass. The money stays secured.', false, NULL,
      jsonb_build_object('decision_id', d.id));
    -- A new vote needs a new submission.
    PERFORM public._project_send_back(d.submission_id, d.initiated_by,
      'A funder did not approve payment. Update your work and submit again.');
  ELSE
    v_payment := public._project_release_payment(d.id);
    UPDATE public.project_payment_decisions
    SET status = 'passed', resolved_at = now(), payment_id = v_payment WHERE id = d.id;
    PERFORM public._project_log(d.project_id, NULL, 'payment_vote_passed', 'Payment vote passed',
      false, NULL, jsonb_build_object('decision_id', d.id));
  END IF;

  FOR r IN SELECT voter_id FROM public.project_payment_votes WHERE decision_id = d.id
           UNION SELECT d.initiated_by
  LOOP
    PERFORM public._project_notify(r.voter_id, d.project_id,
      format('project_vote_outcome:%s:%s', d.id, r.voter_id),
      CASE WHEN v_no > 0 THEN 'project_vote_failed'::public.notification_type
           ELSE 'project_vote_passed'::public.notification_type END,
      CASE WHEN v_no > 0 THEN 'Payment not approved' ELSE 'Payment approved' END,
      CASE WHEN v_no > 0 THEN 'The money stays secured for this worker.'
           ELSE 'The worker has been paid.' END,
      format('/project/%s?tab=decisions', d.project_id));
  END LOOP;
END;
$$;

-- The creator accepts the submitted work, which opens the funders' vote.
CREATE FUNCTION public.open_project_payment_vote(p_submission_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  a public.project_assignments%rowtype;
  o public.project_funding_obligations%rowtype;
  v_id uuid;
  r record;
BEGIN
  SELECT a2.* INTO a FROM public.project_assignments a2
  JOIN public.project_assignment_submissions s ON s.assignment_id = a2.id
  WHERE s.id = p_submission_id AND a2.creator_id = v_user;
  IF a.id IS NULL THEN
    RAISE EXCEPTION 'submission not found' USING errcode = 'P0002';
  END IF;
  PERFORM public._project_lock(a.project_id);

  SELECT id INTO v_id FROM public.project_payment_decisions
  WHERE submission_id = p_submission_id AND status <> 'cancelled';
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;
  IF a.status <> 'commenced'
     OR public.project_assignment_pending_submission_id(a.id) IS DISTINCT FROM p_submission_id THEN
    RAISE EXCEPTION 'this submission is not awaiting review' USING errcode = '55000';
  END IF;
  IF public.project_assignment_has_open_dispute(a.id) THEN
    RAISE EXCEPTION 'assignment has an open dispute' USING errcode = '55000';
  END IF;
  SELECT * INTO o FROM public.project_funding_obligations
  WHERE assignment_id = a.id AND status = 'executed';
  IF EXISTS (
    SELECT 1 FROM public.project_funding_obligations x
    JOIN public.project_commitments c
      ON c.project_id = x.project_id AND c.contributor_id = x.target_user_id
    WHERE x.project_id = a.project_id AND x.kind = 'removal' AND x.status = 'open'
      AND c.obligation_id = o.id AND c.status = 'secured'
  ) THEN
    RAISE EXCEPTION 'finish or cancel the contributor removal first' USING errcode = '55000';
  END IF;

  INSERT INTO public.project_payment_decisions
    (project_id, assignment_id, obligation_id, submission_id, initiated_by, closes_at)
  VALUES (a.project_id, a.id, o.id, p_submission_id, v_user, now() + interval '24 hours')
  RETURNING id INTO v_id;

  INSERT INTO public.project_payment_votes (decision_id, voter_id, vote, voted_at)
  SELECT v_id, c.contributor_id,
    CASE WHEN c.contributor_id = v_user THEN true END,
    CASE WHEN c.contributor_id = v_user THEN now() END
  FROM (SELECT DISTINCT contributor_id FROM public.project_commitments
        WHERE obligation_id = o.id AND status = 'secured') c;

  PERFORM public._project_log(a.project_id, v_user, 'work_accepted',
    'Work from ' || public._project_name(a.worker_id, 'the worker') || ' was accepted; payment vote opened',
    false, a.worker_id, jsonb_build_object('decision_id', v_id, 'assignment_id', a.id));
  FOR r IN SELECT voter_id FROM public.project_payment_votes WHERE decision_id = v_id AND vote IS NULL LOOP
    PERFORM public._project_notify(r.voter_id, a.project_id,
      format('project_vote:%s:%s', v_id, r.voter_id), 'project_vote_requested', 'Approve payment',
      'Vote within 24 hours. No response counts as Yes.',
      format('/project/%s?tab=decisions', a.project_id), v_user);
  END LOOP;

  PERFORM public._project_resolve_payment_decision(v_id);
  RETURN v_id;
END;
$$;

CREATE FUNCTION public.cast_project_payment_vote(p_decision_id uuid, p_vote boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  d public.project_payment_decisions%rowtype;
BEGIN
  IF p_vote IS NULL THEN
    RAISE EXCEPTION 'choose yes or no' USING errcode = '22023';
  END IF;
  SELECT * INTO d FROM public.project_payment_decisions WHERE id = p_decision_id;
  IF d.id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.project_payment_votes WHERE decision_id = p_decision_id AND voter_id = v_user
  ) THEN
    RAISE EXCEPTION 'you are not eligible to vote on this payment' USING errcode = '42501';
  END IF;
  PERFORM public._project_lock(d.project_id);
  SELECT * INTO d FROM public.project_payment_decisions WHERE id = p_decision_id FOR UPDATE;
  IF d.status <> 'open' OR d.closes_at <= now() THEN
    RAISE EXCEPTION 'vote is closed' USING errcode = '55000';
  END IF;
  UPDATE public.project_payment_votes SET vote = p_vote, voted_at = now()
  WHERE decision_id = d.id AND voter_id = v_user AND vote IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ballot already cast' USING errcode = '55000';
  END IF;
  PERFORM public._project_log(d.project_id, v_user, 'vote_cast',
    public._project_name(v_user) || CASE WHEN p_vote THEN ' voted Yes' ELSE ' voted No' END,
    false, v_user, jsonb_build_object('decision_id', d.id, 'vote', p_vote));
  PERFORM public._project_resolve_payment_decision(d.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.report_project_assignment_problem(
  p_assignment_id uuid,
  p_kind public.service_problem_kind DEFAULT 'completion_issue'::public.service_problem_kind,
  p_description text DEFAULT '',
  p_evidence_paths text[] DEFAULT '{}'::text[]
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_authenticated();
  a public.project_assignments%rowtype;
  v_id uuid;
BEGIN
  PERFORM public.assert_dispute_evidence_paths(v_user, coalesce(p_evidence_paths, '{}'));
  SELECT * INTO a FROM public.project_assignments WHERE id = p_assignment_id;
  IF a.id IS NULL OR v_user NOT IN (a.creator_id, a.worker_id) THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;
  PERFORM public._project_lock(a.project_id);
  IF a.status NOT IN ('commenced', 'completed') THEN
    RAISE EXCEPTION 'problems can only be reported on active assignments' USING errcode = '55000';
  END IF;
  SELECT id INTO v_id FROM public.project_assignment_disputes
  WHERE assignment_id = a.id AND status = 'open';
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  INSERT INTO public.project_assignment_disputes (assignment_id, reported_by, kind, description, evidence_paths)
  VALUES (a.id, v_user, p_kind, btrim(coalesce(p_description, '')), coalesce(p_evidence_paths, '{}'))
  RETURNING id INTO v_id;
  -- A dispute blocks release, so any running vote stops without paying anyone.
  UPDATE public.project_payment_decisions SET status = 'cancelled', resolved_at = now()
  WHERE assignment_id = a.id AND status = 'open';

  PERFORM public._project_log(a.project_id, v_user, 'dispute_reported',
    public._project_name(v_user) || ' reported a problem', false, a.worker_id,
    jsonb_build_object('assignment_id', a.id, 'dispute_id', v_id));
  PERFORM public._project_notify(
    CASE WHEN v_user = a.creator_id THEN a.worker_id ELSE a.creator_id END, a.project_id,
    'project_dispute:' || v_id::text, 'problem_reported', 'Problem reported',
    'Payment is on hold for this assignment.',
    format('/project/%s/assignment/%s', a.project_id, a.id), v_user);
  RETURN v_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Contributor removal
-- ---------------------------------------------------------------------------
CREATE FUNCTION public._project_removal_blockers(p_project_id uuid, p_user_id uuid)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN EXISTS (
      SELECT 1 FROM public.project_funding_obligations
      WHERE project_id = p_project_id AND kind = 'removal' AND status = 'open'
    ) THEN 'Another removal is still being funded.' END,
    CASE WHEN EXISTS (
      SELECT 1 FROM public._project_removal_lines(p_project_id, p_user_id) l
      JOIN public.project_payment_decisions d ON d.obligation_id = l.obligation_id AND d.status = 'open'
    ) THEN 'A payment vote is open on a worker they funded.' END,
    CASE WHEN EXISTS (
      SELECT 1 FROM public._project_removal_lines(p_project_id, p_user_id) l
      JOIN public.project_funding_obligations o ON o.id = l.obligation_id AND o.status = 'funded'
    ) THEN 'Accept the funded worker, or cancel that funding, first.' END
  ], NULL);
$$;

CREATE FUNCTION public.preview_project_contributor_removal(p_project_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = p_project_id AND creator_id = v_user) THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;
  RETURN jsonb_build_object(
    'required_kobo', (SELECT coalesce(sum(amount_kobo), 0)
                      FROM public._project_removal_lines(p_project_id, p_user_id)),
    'paid_kobo', (SELECT coalesce(sum(amount_kobo), 0) FROM public.project_commitments
                  WHERE project_id = p_project_id AND contributor_id = p_user_id AND status = 'paid'),
    'reserved_kobo', (SELECT coalesce(sum(amount_kobo), 0) FROM public.project_commitments
                      WHERE project_id = p_project_id AND contributor_id = p_user_id AND status = 'reserved'),
    'lines', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'assignment_id', l.assignment_id,
                'worker_name', public._project_name(a.worker_id, 'Worker'),
                'amount_kobo', l.amount_kobo)), '[]'::jsonb)
              FROM public._project_removal_lines(p_project_id, p_user_id) l
              JOIN public.project_assignments a ON a.id = l.assignment_id),
    'blockers', to_jsonb(public._project_removal_blockers(p_project_id, p_user_id)));
END;
$$;

-- p_mode: 'creator' pays the replacement now; 'funding' opens a funding decision.
-- p_expected_kobo is the figure the creator confirmed in the preview.
CREATE FUNCTION public.start_project_contributor_removal(
  p_project_id uuid, p_user_id uuid, p_reason text, p_mode text,
  p_expected_kobo bigint, p_window_hours integer DEFAULT 48
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  p public.projects%rowtype;
  v_required bigint;
  v_blockers text[];
  v_id uuid;
  r record;
BEGIN
  IF p_mode IS NULL OR p_mode NOT IN ('creator', 'funding') THEN
    RAISE EXCEPTION 'choose how to cover the removal' USING errcode = '22023';
  END IF;
  IF p_window_hours IS NULL OR p_window_hours NOT IN (48, 72, 168) THEN
    RAISE EXCEPTION 'funding window must be 48 hours, 3 days or 7 days' USING errcode = '22023';
  END IF;
  IF char_length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'give a reason of 3 to 500 characters' USING errcode = '22023';
  END IF;
  p := public._project_lock(p_project_id);
  IF p.creator_id <> v_user THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;
  PERFORM public._project_assert_live(p);
  IF p_user_id = p.creator_id THEN
    RAISE EXCEPTION 'you cannot remove yourself' USING errcode = '55000';
  END IF;
  IF NOT public.project_is_contributor(p_project_id, p_user_id)
     AND NOT EXISTS (SELECT 1 FROM public.project_contributor_invitations
                     WHERE project_id = p_project_id AND invitee_id = p_user_id)
     AND NOT EXISTS (SELECT 1 FROM public.project_commitments
                     WHERE project_id = p_project_id AND contributor_id = p_user_id
                       AND status = 'reserved') THEN
    RAISE EXCEPTION 'this person is not a contributor' USING errcode = 'P0002';
  END IF;
  PERFORM public._project_expire_due(p_project_id);

  v_blockers := public._project_removal_blockers(p_project_id, p_user_id);
  IF cardinality(v_blockers) > 0 THEN
    RAISE EXCEPTION '%', v_blockers[1] USING errcode = '55000';
  END IF;
  SELECT coalesce(sum(amount_kobo), 0) INTO v_required
  FROM public._project_removal_lines(p_project_id, p_user_id);
  IF p_expected_kobo IS DISTINCT FROM v_required THEN
    RAISE EXCEPTION 'the settlement amount changed; review it again' USING errcode = '55000';
  END IF;

  INSERT INTO public.project_funding_obligations
    (project_id, kind, amount_kobo, target_user_id, reason, deadline_at, created_by)
  VALUES (p_project_id, 'removal', greatest(v_required, 1), p_user_id, btrim(p_reason),
    now() + make_interval(hours => p_window_hours), v_user)
  RETURNING id INTO v_id;

  -- Their open reservations end now so the settlement figure cannot move.
  FOR r IN SELECT id FROM public.project_commitments
           WHERE project_id = p_project_id AND contributor_id = p_user_id AND status = 'reserved'
  LOOP
    PERFORM public._project_release_commitment(r.id, 'released', 'Contributor removal');
  END LOOP;

  IF v_required = 0 THEN
    PERFORM public._project_execute_removal(v_id);
  ELSIF p_mode = 'creator' THEN
    PERFORM public._project_set_commitment(v_id, v_user, v_required);
  ELSE
    PERFORM public._project_log(p_project_id, v_user, 'removal_funding_opened',
      format('Removal funding opened for %s (%s)', public._project_name(p_user_id),
        public._project_naira(v_required)), false, p_user_id, jsonb_build_object('obligation_id', v_id));
    FOR r IN
      SELECT user_id FROM public.project_contributors
      WHERE project_id = p_project_id AND status = 'active' AND user_id <> p_user_id
      UNION SELECT invitee_id FROM public.project_contributor_invitations
      WHERE project_id = p_project_id AND invitee_id <> p_user_id
    LOOP
      PERFORM public._project_notify(r.user_id, p_project_id,
        format('project_obligation:%s:opened:%s', v_id, r.user_id), 'project_funding_opened',
        'Funding needed', format('"%s" needs %s to settle a contributor removal.', p.title,
          public._project_naira(v_required)),
        format('/project/%s?tab=decisions', p_project_id), v_user);
    END LOOP;
  END IF;
  RETURN v_id;
END;
$$;

CREATE FUNCTION public.unblock_project_contributor(p_project_id uuid, p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  p public.projects%rowtype;
BEGIN
  p := public._project_lock(p_project_id);
  IF p.creator_id <> v_user THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;
  UPDATE public.project_contributors SET status = 'removed'
  WHERE project_id = p_project_id AND user_id = p_user_id AND status = 'blocked';
  IF NOT FOUND THEN
    RETURN;
  END IF;
  PERFORM public._project_log(p_project_id, v_user, 'contributor_unblocked',
    public._project_name(p_user_id) || ' was unblocked', false, p_user_id);
  PERFORM public._project_notify(p_user_id, p_project_id,
    format('project_unblock:%s:%s:%s', p_project_id, p_user_id, extract(epoch FROM now())),
    'project_membership', 'You can contribute again',
    format('You were unblocked on "%s".', p.title), NULL, v_user);
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. Closure and scheduled maintenance
-- ---------------------------------------------------------------------------
CREATE FUNCTION public._project_closure_blockers(p_project_id uuid)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT coalesce(array_agg(line ORDER BY sort, line), '{}') FROM (
    SELECT 1 AS sort, format('%s still has an active assignment%s.',
        public._project_name(a.worker_id, 'A worker'),
        CASE WHEN public.project_assignment_pending_submission_id(a.id) IS NOT NULL
          THEN ' with work waiting for review' ELSE '' END) AS line
    FROM public.project_assignments a
    WHERE a.project_id = p_project_id AND a.status IN ('accepted', 'commenced')
    UNION ALL
    SELECT 2, 'A payment vote is still open.' FROM public.project_payment_decisions
    WHERE project_id = p_project_id AND status = 'open'
    UNION ALL
    SELECT 3, 'A reported problem is unresolved.' FROM public.project_assignment_disputes d
    JOIN public.project_assignments a ON a.id = d.assignment_id
    WHERE a.project_id = p_project_id AND d.status = 'open'
    UNION ALL
    SELECT 4, format('A funding decision for %s still holds money.', public._project_naira(o.amount_kobo))
    FROM public.project_funding_obligations o
    WHERE o.project_id = p_project_id AND o.status IN ('open', 'funded')
      AND public._project_committed_kobo(o.id) > 0
    UNION ALL
    SELECT 5, 'Money is still secured for a worker.' FROM public.project_commitments c
    WHERE c.project_id = p_project_id AND c.status = 'secured'
      AND NOT EXISTS (SELECT 1 FROM public.project_assignments a
        JOIN public.project_funding_obligations o ON o.assignment_id = a.id
        WHERE o.id = c.obligation_id AND a.status IN ('accepted', 'commenced'))
  ) b;
$$;

CREATE FUNCTION public.get_project_closure_blockers(p_project_id uuid)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = p_project_id AND creator_id = v_user) THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;
  PERFORM public._project_expire_due(p_project_id);
  RETURN public._project_closure_blockers(p_project_id);
END;
$$;

CREATE FUNCTION public.close_project(p_project_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  p public.projects%rowtype;
  v_blockers text[];
  r record;
BEGIN
  p := public._project_lock(p_project_id);
  IF p.creator_id <> v_user THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;
  IF p.status = 'closed' THEN
    RETURN;
  END IF;
  PERFORM public._project_expire_due(p_project_id);
  v_blockers := public._project_closure_blockers(p_project_id);
  IF cardinality(v_blockers) > 0 THEN
    RAISE EXCEPTION '%', v_blockers[1] USING errcode = '55000';
  END IF;

  PERFORM public._project_close_obligation(id, 'cancelled', v_user)
  FROM public.project_funding_obligations WHERE project_id = p_project_id AND status = 'open';

  FOR r IN
    UPDATE public.project_assignments
    SET status = 'cancelled', cancelled_at = now(), updated_at = now()
    WHERE project_id = p_project_id AND status IN ('offered', 'terms_negotiation')
    RETURNING id, worker_id
  LOOP
    PERFORM public._project_notify(r.worker_id, p_project_id,
      'project_assignment:' || r.id::text || ':project_closed', 'response_not_selected',
      'Project closed', format('"%s" was closed, so your offer ended.', p.title), NULL, v_user);
  END LOOP;

  UPDATE public.projects SET status = 'closed', closed_at = now(), updated_at = now()
  WHERE id = p_project_id;
  PERFORM public._project_log(p_project_id, v_user, 'project_closed', 'Project closed', true);
  FOR r IN
    SELECT user_id FROM public.project_contributors WHERE project_id = p_project_id AND status = 'active'
    UNION SELECT worker_id FROM public.project_assignments
    WHERE project_id = p_project_id AND status = 'completed'
  LOOP
    PERFORM public._project_notify(r.user_id, p_project_id,
      format('project_closed:%s:%s', p_project_id, r.user_id), 'project_closed', 'Project closed',
      format('"%s" is now closed.', p.title), NULL, v_user);
  END LOOP;
END;
$$;

-- Idempotent: every branch checks state under the project lock before acting.
CREATE FUNCTION public.run_project_maintenance(p_limit integer DEFAULT 100)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  r record;
  v record;
  v_expired integer := 0;
  v_resolved integer := 0;
  v_reminded integer := 0;
  v_failed integer := 0;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 THEN
    RAISE EXCEPTION 'limit must be at least 1' USING errcode = '22023';
  END IF;

  FOR r IN
    SELECT DISTINCT project_id FROM public.project_funding_obligations
    WHERE (status = 'open' AND deadline_at <= now())
       OR (status = 'funded' AND kind = 'worker_fee' AND accept_by_at <= now())
    LIMIT p_limit
  LOOP
    BEGIN
      PERFORM public._project_lock(r.project_id);
      v_expired := v_expired + public._project_expire_due(r.project_id);
    EXCEPTION WHEN OTHERS THEN
      v_failed := v_failed + 1;
      RAISE WARNING 'project % expiry failed: %', r.project_id, SQLERRM;
    END;
  END LOOP;

  FOR r IN
    SELECT id, project_id FROM public.project_payment_decisions
    WHERE status = 'open' AND closes_at <= now() ORDER BY closes_at LIMIT p_limit
  LOOP
    BEGIN
      PERFORM public._project_lock(r.project_id);
      PERFORM public._project_resolve_payment_decision(r.id);
      v_resolved := v_resolved + 1;
    EXCEPTION WHEN OTHERS THEN
      v_failed := v_failed + 1;
      RAISE WARNING 'payment decision % failed: %', r.id, SQLERRM;
    END;
  END LOOP;

  FOR r IN
    UPDATE public.project_payment_decisions SET reminder_sent_at = now()
    WHERE id IN (
      SELECT id FROM public.project_payment_decisions
      WHERE status = 'open' AND reminder_sent_at IS NULL AND closes_at <= now() + interval '6 hours'
      LIMIT p_limit FOR UPDATE SKIP LOCKED)
    RETURNING id, project_id
  LOOP
    FOR v IN SELECT voter_id FROM public.project_payment_votes WHERE decision_id = r.id AND vote IS NULL LOOP
      PERFORM public._project_notify(v.voter_id, r.project_id,
        format('project_vote_reminder:%s:%s', r.id, v.voter_id), 'project_vote_reminder',
        'Payment vote closing soon', 'No response counts as Yes.',
        format('/project/%s?tab=decisions', r.project_id));
      v_reminded := v_reminded + 1;
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object('expired', v_expired, 'resolved', v_resolved,
    'reminded', v_reminded, 'failed', v_failed);
END;
$$;
