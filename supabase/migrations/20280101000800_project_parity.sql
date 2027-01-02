-- Projects in places that only covered requests: new-post alerts, completion figures,
-- a reminder for submitted work, and the project on wallet records.
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'project_matching';
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'project_submission_reminder';

-- Tell people who follow a tag about a new public project, by the same distance rule as requests.
CREATE OR REPLACE FUNCTION public._project_notify_tag_subscribers()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  p public.projects%rowtype;
  v_user uuid;
BEGIN
  SELECT * INTO p FROM public.projects WHERE id = NEW.id;
  IF p.id IS NULL OR p.status <> 'live' OR p.funding_visibility <> 'public' THEN
    RETURN NULL;
  END IF;

  FOR v_user IN
    SELECT DISTINCT u.user_id
    FROM public.user_notification_tag_interests u
    JOIN public.project_tags pt ON pt.project_id = p.id AND pt.tag_id = u.tag_id
    JOIN public.profiles viewer ON viewer.id = u.user_id
    WHERE u.user_id <> p.creator_id
      AND viewer.discovery_location IS NOT NULL
      AND extensions.ST_DWithin(p.location, viewer.discovery_location, public.discovery_radius_m())
      AND NOT public.users_block_each_other(u.user_id, p.creator_id)
  LOOP
    PERFORM public._project_notify(v_user, p.id,
      format('project:%s:tag_interest', p.id), 'project_matching',
      'New project', format('A new project may interest you: %s.', quote_literal(left(btrim(p.title), 120))),
      NULL, p.creator_id);
  END LOOP;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION public._project_notify_tag_subscribers() FROM PUBLIC, anon, authenticated;

-- Deferred to commit, because a project's tags are saved after the project itself.
DROP TRIGGER IF EXISTS projects_notify_tag_subscribers ON public.projects;
CREATE CONSTRAINT TRIGGER projects_notify_tag_subscribers
  AFTER INSERT ON public.projects
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public._project_notify_tag_subscribers();

CREATE OR REPLACE FUNCTION public.provider_completion_percent(p_user_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT CASE WHEN sum(total) = 0 THEN NULL
    ELSE round(100.0 * sum(completed) / sum(total))::integer END
  FROM (
    SELECT
      count(*) FILTER (WHERE status = 'completed') AS completed,
      count(*) FILTER (WHERE status IN ('completed', 'no_show')) AS total
    FROM public.requests
    WHERE selected_user_id = p_user_id
    UNION ALL
    -- A project no-show: accepted, never submitted, and cancelled after it was due.
    SELECT
      count(*) FILTER (WHERE a.status = 'completed'),
      count(*) FILTER (WHERE a.status = 'completed' OR (
        a.status = 'cancelled' AND a.accepted_at IS NOT NULL AND a.cancelled_at > a.due_at
        AND NOT EXISTS (SELECT 1 FROM public.project_assignment_submissions s
                        WHERE s.assignment_id = a.id)))
    FROM public.project_assignments a
    WHERE a.worker_id = p_user_id
  ) stats;
$function$;

CREATE OR REPLACE FUNCTION public.requester_completion_percent(p_user_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT CASE WHEN sum(total) = 0 THEN NULL
    ELSE round(100.0 * sum(completed) / sum(total))::integer END
  FROM (
    SELECT
      count(*) FILTER (WHERE status = 'completed') AS completed,
      count(*) FILTER (WHERE status IN ('completed', 'no_show')) AS total
    FROM public.requests
    WHERE requester_id = p_user_id
    UNION ALL
    -- A project no-show: accepted, never submitted, and cancelled after it was due.
    SELECT
      count(*) FILTER (WHERE a.status = 'completed'),
      count(*) FILTER (WHERE a.status = 'completed' OR (
        a.status = 'cancelled' AND a.accepted_at IS NOT NULL AND a.cancelled_at > a.due_at
        AND NOT EXISTS (SELECT 1 FROM public.project_assignment_submissions s
                        WHERE s.assignment_id = a.id)))
    FROM public.project_assignments a
    WHERE a.creator_id = p_user_id
  ) stats;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_profile(p_username text)
 RETURNS TABLE(user_id uuid, username text, display_name text, bio text, avatar_path text, rating_average numeric, rating_count integer, jobs_completed integer, requests_completed integer, identity_verified boolean, crown_tier text, points_main integer, shield_remaining integer, crown_public boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_normalized text := lower(btrim(coalesce(p_username, '')));
  v_viewer uuid := auth.uid();
  v_row public.profiles%rowtype;
  v_rep public.user_reputation%rowtype;
BEGIN
  IF v_normalized = '' OR v_normalized !~ '^[a-z0-9_]+$' THEN
    RETURN;
  END IF;

  SELECT * INTO v_row
  FROM public.profiles p
  WHERE lower(p.username::text) = v_normalized;

  IF v_row.id IS NULL THEN
    RETURN;
  END IF;

  PERFORM public.ensure_user_reputation_row(v_row.id);
  SELECT * INTO v_rep FROM public.user_reputation ur WHERE ur.user_id = v_row.id;

  RETURN QUERY
  SELECT
    v_row.id,
    v_row.username::text,
    v_row.display_name,
    v_row.bio,
    v_row.avatar_path,
    v_row.rating_average,
    v_row.rating_count,
    coalesce(v_row.jobs_completed, 0) + (
      SELECT count(*)::integer FROM public.project_assignments a
      WHERE a.worker_id = v_row.id AND a.status = 'completed'),
    coalesce(v_row.requests_completed, 0) + (
      SELECT count(*)::integer FROM public.project_assignments a
      WHERE a.creator_id = v_row.id AND a.status = 'completed'),
    public.user_marketplace_identity_verified(v_row.id),
    CASE
      WHEN v_rep.crown_public OR v_row.id = v_viewer
        THEN public.crown_tier_for_points(v_rep.points_main)
      ELSE 'hidden'::text
    END,
    CASE WHEN v_rep.crown_public OR v_row.id = v_viewer THEN v_rep.points_main ELSE NULL END,
    CASE WHEN v_rep.crown_public OR v_row.id = v_viewer THEN v_rep.shield_remaining ELSE NULL END,
    v_rep.crown_public;
END;
$function$;

ALTER TABLE public.project_assignment_submissions ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz;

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

  RETURN jsonb_build_object('expired', v_expired, 'resolved', v_resolved,
    'reminded', v_reminded, 'failed', v_failed);
END;
$function$;

CREATE OR REPLACE VIEW public.my_wallet_activity WITH (security_invoker = on) AS
 SELECT id,
    COALESCE((metadata ->> 'legacy_kind'::text), (type)::text) AS kind,
    kobo_to_ngn_major(COALESCE(((metadata ->> 'available_delta_kobo'::text))::bigint, (0)::bigint)) AS available_delta,
    kobo_to_ngn_major(COALESCE(((metadata ->> 'locked_delta_kobo'::text))::bigint, (0)::bigint)) AS locked_delta,
    kobo_to_ngn_major(COALESCE(((metadata ->> 'pending_delta_kobo'::text))::bigint, (0)::bigint)) AS pending_delta,
    request_id,
    created_at,
    project_id
   FROM wallet_transactions wt
  WHERE (user_id = auth.uid());

-- Analytics: only accepted work can count as unsuccessful, as with requests.
CREATE OR REPLACE FUNCTION public.get_my_personal_analytics(p_period_start timestamp with time zone, p_period_end timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_window interval;
  v_trunc text;
  v_financial jsonb;
  v_series jsonb;
  v_marketplace jsonb;
  v_engagements_completed bigint;
  v_engagements_unsuccessful bigint;
  v_completion_rate numeric;
  v_denom bigint;
  v_earned_kobo bigint;
  v_spent_kobo bigint;
BEGIN
  IF p_period_start IS NULL OR p_period_end IS NULL THEN
    RAISE EXCEPTION 'period bounds are required' USING errcode = '22023';
  END IF;

  IF p_period_end <= p_period_start THEN
    RAISE EXCEPTION 'period end must be after period start' USING errcode = '22023';
  END IF;

  v_window := p_period_end - p_period_start;

  IF v_window > interval '366 days' THEN
    RAISE EXCEPTION 'period window cannot exceed 366 days' USING errcode = '22023';
  END IF;

  v_trunc := CASE WHEN v_window > interval '90 days' THEN 'week' ELSE 'day' END;

  SELECT
    coalesce((
      SELECT sum(src.amount_kobo)::bigint
      FROM (
        SELECT pl.provider_amount AS amount_kobo
        FROM public.requests r
        JOIN public.request_responses rr ON rr.id = r.accepted_response_id
        JOIN public.payment_locks pl ON pl.request_id = r.id
        WHERE rr.responder_id = v_user_id
          AND r.status = 'completed'::public.request_status
          AND r.completed_at >= p_period_start
          AND r.completed_at < p_period_end
        UNION ALL
        SELECT wt.amount AS amount_kobo
        FROM public.wallet_transactions wt
        WHERE wt.user_id = v_user_id
          AND wt.type = 'payout'::public.wallet_transaction_type
          AND wt.status = 'completed'::public.wallet_transaction_status
          AND wt.request_id IS NULL
          AND wt.created_at >= p_period_start
          AND wt.created_at < p_period_end
      ) src
    ), 0),
    coalesce((
      SELECT sum(src.amount_kobo)::bigint
      FROM (
        SELECT coalesce(
          pl.total,
          CASE
            WHEN r.offered_amount IS NOT NULL AND r.offered_amount > 0
              THEN (round(r.offered_amount * 100))::bigint
            ELSE NULL
          END
        ) AS amount_kobo
        FROM public.requests r
        LEFT JOIN public.payment_locks pl ON pl.request_id = r.id
        WHERE r.requester_id = v_user_id
          AND r.status = 'completed'::public.request_status
          AND r.completed_at >= p_period_start
          AND r.completed_at < p_period_end
          AND coalesce(
            pl.total,
            CASE
              WHEN r.offered_amount IS NOT NULL AND r.offered_amount > 0
                THEN (round(r.offered_amount * 100))::bigint
              ELSE NULL
            END
          ) IS NOT NULL
        UNION ALL
        SELECT wt.amount AS amount_kobo
        FROM public.wallet_transactions wt
        WHERE wt.user_id = v_user_id
          AND wt.type IN (
            'escrow_lock'::public.wallet_transaction_type,
            'escrow_top_up'::public.wallet_transaction_type
          )
          AND wt.status = 'completed'::public.wallet_transaction_status
          AND wt.request_id IS NULL
          AND wt.created_at >= p_period_start
          AND wt.created_at < p_period_end
      ) src
    ), 0)
  INTO v_earned_kobo, v_spent_kobo;

  SELECT jsonb_build_object(
    'earned_kobo', v_earned_kobo,
    'spent_kobo', v_spent_kobo,
    'refund_kobo', coalesce((
      SELECT sum(wt.amount)::bigint
      FROM public.wallet_transactions wt
      WHERE wt.user_id = v_user_id
        AND wt.type = 'refund'::public.wallet_transaction_type
        AND wt.status = 'completed'::public.wallet_transaction_status
        AND wt.created_at >= p_period_start
        AND wt.created_at < p_period_end
    ), 0),
    'withdrawn_kobo', coalesce((
      SELECT sum(ww.amount_kobo)::bigint
      FROM public.wallet_withdrawals ww
      WHERE ww.user_id = v_user_id
        AND ww.status = 'completed'::public.wallet_withdrawal_status
        AND coalesce(ww.completed_at, ww.updated_at) >= p_period_start
        AND coalesce(ww.completed_at, ww.updated_at) < p_period_end
    ), 0),
    'pending_withdrawal_kobo', coalesce((
      SELECT sum(ww.amount_kobo)::bigint
      FROM public.wallet_withdrawals ww
      WHERE ww.user_id = v_user_id
        AND ww.status IN (
          'pending'::public.wallet_withdrawal_status,
          'processing'::public.wallet_withdrawal_status
        )
    ), 0)
  )
  INTO v_financial;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'bucket_date', to_char(b.bucket_start, 'YYYY-MM-DD'),
        'earned_kobo', coalesce(e.earned_kobo, 0),
        'spent_kobo', coalesce(s.spent_kobo, 0)
      )
      ORDER BY b.bucket_start
    ),
    '[]'::jsonb
  )
  INTO v_series
  FROM (
    SELECT gs AS bucket_start
    FROM generate_series(
      date_trunc(v_trunc, p_period_start),
      date_trunc(v_trunc, p_period_end - interval '1 microsecond'),
      ('1 ' || v_trunc)::interval
    ) gs
  ) b
  LEFT JOIN (
    SELECT
      parts.bucket_start,
      sum(parts.earned_kobo)::bigint AS earned_kobo
    FROM (
      SELECT
        date_trunc(v_trunc, r.completed_at) AS bucket_start,
        pl.provider_amount AS earned_kobo
      FROM public.requests r
      JOIN public.request_responses rr ON rr.id = r.accepted_response_id
      JOIN public.payment_locks pl ON pl.request_id = r.id
      WHERE rr.responder_id = v_user_id
        AND r.status = 'completed'::public.request_status
        AND r.completed_at >= p_period_start
        AND r.completed_at < p_period_end
      UNION ALL
      SELECT
        date_trunc(v_trunc, wt.created_at) AS bucket_start,
        wt.amount AS earned_kobo
      FROM public.wallet_transactions wt
      WHERE wt.user_id = v_user_id
        AND wt.type = 'payout'::public.wallet_transaction_type
        AND wt.status = 'completed'::public.wallet_transaction_status
        AND wt.request_id IS NULL
        AND wt.created_at >= p_period_start
        AND wt.created_at < p_period_end
    ) parts
    GROUP BY parts.bucket_start
  ) e ON e.bucket_start = b.bucket_start
  LEFT JOIN (
    SELECT
      parts.bucket_start,
      sum(parts.spent_kobo)::bigint AS spent_kobo
    FROM (
      SELECT
        date_trunc(v_trunc, r.completed_at) AS bucket_start,
        coalesce(
          pl.total,
          CASE
            WHEN r.offered_amount IS NOT NULL AND r.offered_amount > 0
              THEN (round(r.offered_amount * 100))::bigint
            ELSE NULL
          END
        ) AS spent_kobo
      FROM public.requests r
      LEFT JOIN public.payment_locks pl ON pl.request_id = r.id
      WHERE r.requester_id = v_user_id
        AND r.status = 'completed'::public.request_status
        AND r.completed_at >= p_period_start
        AND r.completed_at < p_period_end
        AND coalesce(
          pl.total,
          CASE
            WHEN r.offered_amount IS NOT NULL AND r.offered_amount > 0
              THEN (round(r.offered_amount * 100))::bigint
            ELSE NULL
          END
        ) IS NOT NULL
      UNION ALL
      SELECT
        date_trunc(v_trunc, wt.created_at) AS bucket_start,
        wt.amount AS spent_kobo
      FROM public.wallet_transactions wt
      WHERE wt.user_id = v_user_id
        AND wt.type IN (
          'escrow_lock'::public.wallet_transaction_type,
          'escrow_top_up'::public.wallet_transaction_type
        )
        AND wt.status = 'completed'::public.wallet_transaction_status
        AND wt.request_id IS NULL
        AND wt.created_at >= p_period_start
        AND wt.created_at < p_period_end
    ) parts
    GROUP BY parts.bucket_start
  ) s ON s.bucket_start = b.bucket_start;

  SELECT
    coalesce((
      SELECT count(*)::bigint
      FROM public.requests r
      LEFT JOIN public.request_responses rr ON rr.id = r.accepted_response_id
      WHERE r.status = 'completed'::public.request_status
        AND r.completed_at >= p_period_start
        AND r.completed_at < p_period_end
        AND (r.requester_id = v_user_id OR rr.responder_id = v_user_id)
    ), 0)
    + coalesce((
      SELECT count(*)::bigint
      FROM public.project_assignments a
      WHERE a.worker_id = v_user_id
        AND a.status = 'completed'::public.project_assignment_status
        AND a.completed_at >= p_period_start
        AND a.completed_at < p_period_end
    ), 0)
  INTO v_engagements_completed;

  SELECT
    coalesce((
      SELECT count(*)::bigint
      FROM public.requests r
      LEFT JOIN public.request_responses rr ON rr.id = r.accepted_response_id
      WHERE r.accepted_at IS NOT NULL
        AND r.status IN (
          'cancelled'::public.request_status,
          'disputed'::public.request_status,
          'no_show'::public.request_status
        )
        AND coalesce(r.cancelled_at, r.updated_at) >= p_period_start
        AND coalesce(r.cancelled_at, r.updated_at) < p_period_end
        AND (r.requester_id = v_user_id OR rr.responder_id = v_user_id)
    ), 0)
    + coalesce((
      SELECT count(*)::bigint
      FROM public.project_assignments a
      WHERE a.worker_id = v_user_id
        AND a.status = 'cancelled'::public.project_assignment_status
        -- A declined or withdrawn offer was never a job.
        AND a.accepted_at IS NOT NULL
        AND a.cancelled_at >= p_period_start
        AND a.cancelled_at < p_period_end
    ), 0)
  INTO v_engagements_unsuccessful;

  v_denom := v_engagements_completed + v_engagements_unsuccessful;

  IF v_denom >= 3 THEN
    v_completion_rate := round((v_engagements_completed::numeric / v_denom::numeric) * 100.0, 1);
  ELSE
    v_completion_rate := NULL;
  END IF;

  SELECT jsonb_build_object(
    'requests_created', coalesce((
      SELECT count(*)::bigint
      FROM public.requests r
      WHERE r.requester_id = v_user_id
        AND r.created_at >= p_period_start
        AND r.created_at < p_period_end
    ), 0),
    'requests_fulfilled', coalesce((
      SELECT count(*)::bigint
      FROM public.requests r
      WHERE r.requester_id = v_user_id
        AND r.status = 'completed'::public.request_status
        AND r.completed_at >= p_period_start
        AND r.completed_at < p_period_end
    ), 0),
    'responses_submitted', coalesce((
      SELECT count(*)::bigint
      FROM public.request_responses rr
      WHERE rr.responder_id = v_user_id
        AND rr.created_at >= p_period_start
        AND rr.created_at < p_period_end
    ), 0),
    'responses_accepted', coalesce((
      SELECT count(*)::bigint
      FROM public.requests r
      JOIN public.request_responses rr ON rr.id = r.accepted_response_id
      WHERE rr.responder_id = v_user_id
        AND r.accepted_at >= p_period_start
        AND r.accepted_at < p_period_end
    ), 0),
    'projects_joined', coalesce((
      SELECT count(*)::bigint
      FROM public.project_assignments a
      WHERE a.worker_id = v_user_id
        AND a.created_at >= p_period_start
        AND a.created_at < p_period_end
    ), 0),
    'projects_completed', coalesce((
      SELECT count(*)::bigint
      FROM public.project_assignments a
      WHERE a.worker_id = v_user_id
        AND a.status = 'completed'::public.project_assignment_status
        AND a.completed_at >= p_period_start
        AND a.completed_at < p_period_end
    ), 0),
    'engagements_completed', v_engagements_completed,
    'engagements_unsuccessful', v_engagements_unsuccessful,
    'completion_rate_percent', v_completion_rate
  )
  INTO v_marketplace;

  RETURN jsonb_build_object(
    'financial', v_financial,
    'financial_series', v_series,
    'marketplace', v_marketplace,
    'bucket_unit', v_trunc
  );
END;
$function$;
