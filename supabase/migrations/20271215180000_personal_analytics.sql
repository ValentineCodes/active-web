-- Personal analytics: period-scoped aggregates for the PWA dashboard.

CREATE OR REPLACE FUNCTION public.get_my_personal_analytics(
  p_period_start timestamptz,
  p_period_end timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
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

  SELECT jsonb_build_object(
    'earned_kobo', coalesce((
      SELECT sum(wt.amount)::bigint
      FROM public.wallet_transactions wt
      WHERE wt.user_id = v_user_id
        AND wt.type = 'payout'::public.wallet_transaction_type
        AND wt.status = 'completed'::public.wallet_transaction_status
        AND wt.created_at >= p_period_start
        AND wt.created_at < p_period_end
    ), 0),
    'spent_kobo', coalesce((
      SELECT sum(wt.amount)::bigint
      FROM public.wallet_transactions wt
      WHERE wt.user_id = v_user_id
        AND wt.type IN (
          'escrow_lock'::public.wallet_transaction_type,
          'escrow_top_up'::public.wallet_transaction_type
        )
        AND wt.status = 'completed'::public.wallet_transaction_status
        AND wt.created_at >= p_period_start
        AND wt.created_at < p_period_end
    ), 0),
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
      date_trunc(v_trunc, wt.created_at) AS bucket_start,
      sum(wt.amount)::bigint AS earned_kobo
    FROM public.wallet_transactions wt
    WHERE wt.user_id = v_user_id
      AND wt.type = 'payout'::public.wallet_transaction_type
      AND wt.status = 'completed'::public.wallet_transaction_status
      AND wt.created_at >= p_period_start
      AND wt.created_at < p_period_end
    GROUP BY 1
  ) e ON e.bucket_start = b.bucket_start
  LEFT JOIN (
    SELECT
      date_trunc(v_trunc, wt.created_at) AS bucket_start,
      sum(wt.amount)::bigint AS spent_kobo
    FROM public.wallet_transactions wt
    WHERE wt.user_id = v_user_id
      AND wt.type IN (
        'escrow_lock'::public.wallet_transaction_type,
        'escrow_top_up'::public.wallet_transaction_type
      )
      AND wt.status = 'completed'::public.wallet_transaction_status
      AND wt.created_at >= p_period_start
      AND wt.created_at < p_period_end
    GROUP BY 1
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
$$;

GRANT EXECUTE ON FUNCTION public.get_my_personal_analytics(timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_personal_analytics(timestamptz, timestamptz) TO service_role;

DROP FUNCTION IF EXISTS public.list_my_reputation_history(integer, integer);

CREATE OR REPLACE FUNCTION public.list_my_reputation_history(
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0,
  p_period_start timestamptz DEFAULT NULL,
  p_period_end timestamptz DEFAULT NULL
)
RETURNS TABLE(
  ledger_id uuid,
  delta_main integer,
  delta_shield integer,
  reason text,
  source text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_limit integer := LEAST(GREATEST(coalesce(p_limit, 50), 1), 100);
  v_offset integer := GREATEST(coalesce(p_offset, 0), 0);
BEGIN
  IF (p_period_start IS NULL) <> (p_period_end IS NULL) THEN
    RAISE EXCEPTION 'period start and end must both be set or both null' USING errcode = '22023';
  END IF;

  IF p_period_start IS NOT NULL AND p_period_end <= p_period_start THEN
    RAISE EXCEPTION 'period end must be after period start' USING errcode = '22023';
  END IF;

  RETURN QUERY
  SELECT
    l.id,
    l.delta_main,
    l.delta_shield,
    l.reason,
    l.source,
    l.created_at
  FROM public.reputation_ledger l
  WHERE l.user_id = v_user_id
    AND (
      p_period_start IS NULL
      OR (l.created_at >= p_period_start AND l.created_at < p_period_end)
    )
  ORDER BY l.created_at DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

GRANT EXECUTE ON FUNCTION public.list_my_reputation_history(integer, integer, timestamptz, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_reputation_history(integer, integer, timestamptz, timestamptz) TO service_role;