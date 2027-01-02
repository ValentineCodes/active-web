-- Funders may change their vote while the window is open, and an approved payment
-- waits for someone to release it: the creator at once, contributors 24 hours later.

ALTER TABLE public.project_payment_decisions
  ADD COLUMN ready_at timestamptz,
  -- When the last vote first came in. Later changes of mind do not restart the 24 hours.
  ADD COLUMN voting_completed_at timestamptz,
  ADD COLUMN release_opened_notified_at timestamptz;

-- One notice per person for a change in where a decision stands.
CREATE FUNCTION public._project_notify_decision(
  p_decision_id uuid, p_key text, p_type public.notification_type,
  p_title text, p_creator_body text, p_body text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  d public.project_payment_decisions%rowtype;
  v_worker uuid;
  r record;
BEGIN
  SELECT * INTO d FROM public.project_payment_decisions WHERE id = p_decision_id;
  SELECT a.worker_id INTO v_worker FROM public.project_assignments a WHERE a.id = d.assignment_id;
  FOR r IN SELECT voter_id AS user_id FROM public.project_payment_votes WHERE decision_id = d.id
           UNION SELECT d.initiated_by
           UNION SELECT v_worker
  LOOP
    PERFORM public._project_notify(r.user_id, d.project_id,
      format('%s:%s:%s', p_key, d.id, r.user_id), p_type, p_title,
      CASE WHEN r.user_id = d.initiated_by THEN p_creator_body ELSE p_body END,
      CASE WHEN r.user_id = v_worker
        THEN format('/project/%s/assignment/%s', d.project_id, d.assignment_id)
        ELSE format('/project/%s?tab=decisions', d.project_id) END);
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public._project_notify_decision(uuid, text, public.notification_type, text, text, text)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._project_resolve_payment_decision(p_decision_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  d public.project_payment_decisions%rowtype;
  v_pending integer;
  v_no integer;
  v_others integer;
BEGIN
  SELECT * INTO d FROM public.project_payment_decisions WHERE id = p_decision_id FOR UPDATE;
  IF d.status <> 'open' THEN
    RETURN;
  END IF;
  SELECT count(*) FILTER (WHERE vote IS NULL), count(*) FILTER (WHERE vote IS FALSE),
         count(*) FILTER (WHERE voter_id <> d.initiated_by)
  INTO v_pending, v_no, v_others FROM public.project_payment_votes WHERE decision_id = d.id;

  IF d.voting_completed_at IS NULL AND (v_pending = 0 OR d.closes_at <= now()) THEN
    UPDATE public.project_payment_decisions
    SET voting_completed_at = least(now(), d.closes_at) WHERE id = d.id;
    IF v_no > 0 AND d.closes_at > now() THEN
      PERFORM public._project_notify_decision(d.id, 'project_vote_all_in', 'project_vote_requested',
        'All votes are in', 'A funder voted No. It can still be changed until the vote closes.',
        'A funder voted No. It can still be changed until the vote closes.');
    END IF;
  END IF;

  -- While the window is open a No can still be changed, so nothing is final.
  IF d.closes_at > now() AND (v_pending > 0 OR v_no > 0) THEN
    IF d.ready_at IS NOT NULL THEN
      UPDATE public.project_payment_decisions
      SET ready_at = NULL WHERE id = d.id;
      PERFORM public._project_notify_decision(d.id,
        'project_vote_held:' || extract(epoch FROM d.ready_at)::text,
        'project_vote_requested', 'Payment on hold',
        'A funder changed their vote, so it cannot be released yet.',
        'A funder changed their vote, so it cannot be released yet.');
    END IF;
    RETURN;
  END IF;

  IF v_no > 0 THEN
    UPDATE public.project_payment_decisions
    SET status = 'failed', resolved_at = now(), ready_at = NULL WHERE id = d.id;
    PERFORM public._project_log(d.project_id, NULL, 'payment_vote_failed',
      'Payment vote did not pass. The money stays secured.', false, NULL,
      jsonb_build_object('decision_id', d.id));
    -- A new vote needs a new submission.
    PERFORM public._project_send_back(d.submission_id, d.initiated_by,
      'A funder did not approve payment. Update your work and submit again.');
    PERFORM public._project_notify_decision(d.id, 'project_vote_outcome', 'project_vote_failed',
      'Payment not approved', 'The money stays secured for this worker.',
      'The money stays secured for this worker.');
  ELSIF v_others = 0 THEN
    -- The creator funded it alone, so accepting the work is the release.
    PERFORM public._project_finish_payment_decision(d.id);
  ELSIF d.ready_at IS NULL THEN
    UPDATE public.project_payment_decisions SET ready_at = least(now(), d.closes_at) WHERE id = d.id;
    PERFORM public._project_notify_decision(d.id,
      'project_vote_ready:' || extract(epoch FROM clock_timestamp())::text,
      'project_vote_passed', 'Payment approved',
      'Release it to pay the worker.',
      'Waiting for the project creator to release it.');
  END IF;
END;
$$;

CREATE FUNCTION public._project_finish_payment_decision(p_decision_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  d public.project_payment_decisions%rowtype;
  v_payment uuid;
BEGIN
  SELECT * INTO d FROM public.project_payment_decisions WHERE id = p_decision_id;
  v_payment := public._project_release_payment(d.id);
  UPDATE public.project_payment_decisions
  SET status = 'passed', resolved_at = now(), payment_id = v_payment WHERE id = d.id;
  PERFORM public._project_log(d.project_id, NULL, 'payment_vote_passed', 'Payment vote passed',
    false, NULL, jsonb_build_object('decision_id', d.id));
  PERFORM public._project_notify_decision(d.id, 'project_vote_outcome', 'project_vote_passed',
    'Payment released', 'The worker has been paid.', 'The worker has been paid.');
END;
$$;

REVOKE ALL ON FUNCTION public._project_finish_payment_decision(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public._may_release_project_payment(p_decision_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.project_payment_decisions d
    JOIN public.projects p ON p.id = d.project_id
    WHERE d.id = p_decision_id
      AND (p.creator_id = p_user_id
        OR (d.voting_completed_at <= now() - interval '24 hours'
          AND (public.project_is_contributor(p.id, p_user_id) OR EXISTS (
            SELECT 1 FROM public.project_payment_votes v
            WHERE v.decision_id = d.id AND v.voter_id = p_user_id)))));
$$;

REVOKE ALL ON FUNCTION public._may_release_project_payment(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.release_project_payment_decision(p_decision_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  d public.project_payment_decisions%rowtype;
BEGIN
  SELECT * INTO d FROM public.project_payment_decisions WHERE id = p_decision_id;
  IF d.id IS NULL THEN
    RAISE EXCEPTION 'payment decision not found' USING errcode = 'P0002';
  END IF;
  PERFORM public._project_lock(d.project_id);
  PERFORM public._project_resolve_payment_decision(d.id);
  SELECT * INTO d FROM public.project_payment_decisions WHERE id = p_decision_id FOR UPDATE;
  IF d.status = 'passed' THEN
    RETURN;
  END IF;
  IF d.status <> 'open' OR d.ready_at IS NULL THEN
    RAISE EXCEPTION 'this payment is not ready to release' USING errcode = '55000';
  END IF;
  IF NOT public._may_release_project_payment(d.id, v_user) THEN
    RAISE EXCEPTION 'you cannot release this payment yet' USING errcode = '42501';
  END IF;
  PERFORM public._project_finish_payment_decision(d.id);
END;
$$;

REVOKE ALL ON FUNCTION public.release_project_payment_decision(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_project_payment_decision(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.cast_project_payment_vote(p_decision_id uuid, p_vote boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  d public.project_payment_decisions%rowtype;
  v_previous boolean;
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
  SELECT vote INTO v_previous FROM public.project_payment_votes
  WHERE decision_id = d.id AND voter_id = v_user;
  IF v_previous IS NOT DISTINCT FROM p_vote THEN
    RETURN;
  END IF;
  UPDATE public.project_payment_votes SET vote = p_vote, voted_at = now()
  WHERE decision_id = d.id AND voter_id = v_user;
  PERFORM public._project_log(d.project_id, v_user, 'vote_cast',
    public._project_name(v_user)
      || CASE WHEN v_previous IS NULL THEN ' voted ' ELSE ' changed their vote to ' END
      || CASE WHEN p_vote THEN 'Yes' ELSE 'No' END,
    false, v_user, jsonb_build_object('decision_id', d.id, 'vote', p_vote));
  PERFORM public._project_resolve_payment_decision(d.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_project_decisions(p_project_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_authenticated();
  p public.projects%rowtype;
  v_creator boolean;
  v_member boolean;
  v_may_fund boolean;
  v_funding jsonb;
  v_payments jsonb;
BEGIN
  PERFORM public.assert_may_view_project(p_project_id, v_user);
  IF public._project_has_due(p_project_id) THEN
    PERFORM public._project_lock(p_project_id);
    PERFORM public._project_expire_due(p_project_id);
  END IF;
  SELECT * INTO p FROM public.projects WHERE id = p_project_id;
  v_creator := p.creator_id = v_user;
  v_member := v_creator OR public.project_is_contributor(p.id, v_user);
  v_may_fund := public.project_may_fund(p.id, v_user);

  SELECT coalesce(jsonb_agg(x.row ORDER BY x.live DESC, x.created_at DESC), '[]'::jsonb) INTO v_funding
  FROM (
    SELECT o.created_at, o.status IN ('open', 'funded') AS live, jsonb_build_object(
      'id', o.id, 'kind', o.kind, 'status', o.status, 'assignment_id', o.assignment_id,
      'worker', public._project_person(a.worker_id),
      'target', CASE WHEN o.kind = 'removal' THEN public._project_person(o.target_user_id) END,
      'reason', CASE WHEN v_member THEN o.reason END,
      'settlement', CASE WHEN v_member THEN o.settlement END,
      'amount_kobo', o.amount_kobo,
      'committed_kobo', public._project_committed_kobo(o.id),
      'deadline_at', o.deadline_at, 'accept_by_at', o.accept_by_at, 'created_at', o.created_at,
      'participants', CASE WHEN v_member OR v_may_fund THEN (
        SELECT coalesce(jsonb_agg(public._project_person(c.contributor_id) || jsonb_build_object(
          'amount_kobo', c.amount_kobo, 'status', c.status, 'at', c.updated_at)
          ORDER BY c.created_at), '[]'::jsonb)
        FROM public.project_commitments c WHERE c.obligation_id = o.id) ELSE '[]'::jsonb END,
      'my_commitment_kobo', (SELECT coalesce(sum(c.amount_kobo), 0) FROM public.project_commitments c
        WHERE c.obligation_id = o.id AND c.contributor_id = v_user AND c.status = 'reserved'),
      'may_commit', o.status = 'open' AND v_may_fund
        AND a.worker_id IS DISTINCT FROM v_user AND o.target_user_id IS DISTINCT FROM v_user,
      'may_accept', v_creator AND o.kind = 'worker_fee' AND o.status = 'funded',
      'may_cancel', v_creator AND o.status IN ('open', 'funded')
    ) AS row
    FROM public.project_funding_obligations o
    LEFT JOIN public.project_assignments a ON a.id = o.assignment_id
    WHERE o.project_id = p.id
      AND (o.target_user_id IS DISTINCT FROM v_user)
      AND (v_member OR v_may_fund OR a.worker_id = v_user)
  ) x;

  SELECT coalesce(jsonb_agg(x.row ORDER BY x.live DESC, x.created_at DESC), '[]'::jsonb) INTO v_payments
  FROM (
    SELECT d.created_at, d.status = 'open' AS live, jsonb_build_object(
      'id', d.id, 'status', d.status, 'assignment_id', d.assignment_id,
      'worker', public._project_person(a.worker_id),
      'submission', CASE WHEN v_member OR a.worker_id = v_user THEN
        jsonb_build_object('note', s.note, 'submitted_at', s.created_at,
          'message_id', s.group_message_id,
          'conversation_id', (SELECT gm.conversation_id FROM public.project_group_messages gm
            WHERE gm.id = s.group_message_id)) END,
      'total_kobo', o.amount_kobo, 'closes_at', d.closes_at, 'resolved_at', d.resolved_at,
      'votes', (SELECT coalesce(jsonb_agg(public._project_person(v.voter_id)
          || jsonb_build_object('vote', v.vote) ORDER BY v.voter_id), '[]'::jsonb)
        FROM public.project_payment_votes v WHERE v.decision_id = d.id),
      'may_vote', d.status = 'open' AND d.closes_at > now() AND EXISTS (
        SELECT 1 FROM public.project_payment_votes v
        WHERE v.decision_id = d.id AND v.voter_id = v_user),
      'my_vote', (SELECT v.vote FROM public.project_payment_votes v
        WHERE v.decision_id = d.id AND v.voter_id = v_user),
      'ready_at', d.ready_at,
      'contributors_may_release_at', d.voting_completed_at + interval '24 hours',
      'may_release', d.status = 'open' AND d.ready_at IS NOT NULL
        AND public._may_release_project_payment(d.id, v_user)
    ) AS row
    FROM public.project_payment_decisions d
    JOIN public.project_assignments a ON a.id = d.assignment_id
    JOIN public.project_funding_obligations o ON o.id = d.obligation_id
    JOIN public.project_assignment_submissions s ON s.id = d.submission_id
    WHERE d.project_id = p.id
      AND (v_creator OR a.worker_id = v_user OR EXISTS (
        SELECT 1 FROM public.project_payment_votes v WHERE v.decision_id = d.id AND v.voter_id = v_user))
  ) x;

  RETURN jsonb_build_object(
    'viewer_id', v_user, 'viewer_is_creator', v_creator, 'project_status', p.status,
    'min_contribution_kobo', p.min_contribution_kobo, 'funding', v_funding, 'payments', v_payments);
END;
$$;

CREATE OR REPLACE FUNCTION public.run_project_maintenance(p_limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    WHERE status = 'open' AND closes_at <= now() AND ready_at IS NULL ORDER BY closes_at LIMIT p_limit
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

  -- Submitted work the owner has not answered after a day: remind them once.
  FOR r IN
    UPDATE public.project_assignment_submissions SET reminder_sent_at = now()
    WHERE id IN (
      SELECT s.id FROM public.project_assignment_submissions s
      JOIN public.project_assignments a ON a.id = s.assignment_id AND a.status = 'commenced'
      WHERE s.reminder_sent_at IS NULL
        AND s.created_at <= now() - interval '24 hours'
        AND s.id = public.project_assignment_pending_submission_id(a.id)
        AND NOT public.project_assignment_has_open_dispute(a.id)
        AND NOT EXISTS (SELECT 1 FROM public.project_payment_decisions d
                        WHERE d.assignment_id = a.id AND d.status = 'open')
      LIMIT p_limit FOR UPDATE OF s SKIP LOCKED)
    RETURNING id, assignment_id
  LOOP
    SELECT a.project_id, a.creator_id, a.worker_id INTO v
    FROM public.project_assignments a WHERE a.id = r.assignment_id;
    PERFORM public._project_notify(v.creator_id, v.project_id,
      format('project_submission_reminder:%s', r.id), 'project_submission_reminder',
      'Work is waiting for you', 'Approve it or request changes.',
      format('/project/%s/assignment/%s', v.project_id, r.assignment_id));
    v_reminded := v_reminded + 1;
  END LOOP;

  -- A day after approval, tell the contributors they can release it themselves.
  FOR r IN
    UPDATE public.project_payment_decisions SET release_opened_notified_at = now()
    WHERE id IN (
      SELECT id FROM public.project_payment_decisions
      WHERE status = 'open' AND ready_at IS NOT NULL
        AND voting_completed_at <= now() - interval '24 hours'
        AND release_opened_notified_at IS NULL
      LIMIT p_limit FOR UPDATE SKIP LOCKED)
    RETURNING id, project_id, initiated_by
  LOOP
    PERFORM public._project_notify(u.user_id, r.project_id,
      format('project_release_opened:%s:%s', r.id, u.user_id),
      'project_vote_passed'::public.notification_type, 'Payment can be released',
      CASE WHEN u.user_id = r.initiated_by
        THEN 'Contributors can now release this payment too.'
        ELSE 'It has waited 24 hours. You can now release it.' END,
      format('/project/%s?tab=decisions', r.project_id))
    FROM (
      SELECT c.contributor_id AS user_id FROM public.project_commitments c
        WHERE c.project_id = r.project_id
          AND public.project_is_contributor(r.project_id, c.contributor_id)
      UNION SELECT pv.voter_id FROM public.project_payment_votes pv WHERE pv.decision_id = r.id
      UNION SELECT r.initiated_by
    ) u;
  END LOOP;

  RETURN jsonb_build_object('expired', v_expired, 'resolved', v_resolved,
    'reminded', v_reminded, 'failed', v_failed);
END;
$function$;
