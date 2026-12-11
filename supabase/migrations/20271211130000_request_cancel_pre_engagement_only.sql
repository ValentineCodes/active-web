-- Requester cancel is only allowed before a helper is engaged (draft / posted / awaiting_review).

CREATE OR REPLACE FUNCTION public.cancel_request(p_request_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_requester_id uuid;
  v_status public.request_status;
BEGIN
  SELECT r.requester_id, r.status
    INTO v_requester_id, v_status
  FROM public.requests r
  WHERE r.id = p_request_id
  FOR UPDATE;

  IF v_requester_id IS NULL THEN
    RAISE EXCEPTION 'request not found' USING errcode = 'P0002';
  END IF;

  IF v_requester_id <> v_user_id THEN
    RAISE EXCEPTION 'request not found' USING errcode = 'P0002';
  END IF;

  IF v_status = 'completion_pending' THEN
    RAISE EXCEPTION 'you cannot cancel while completion is being confirmed'
      USING errcode = '55000';
  END IF;

  IF v_status IN (
    'accepted'::public.request_status,
    'in_progress'::public.request_status
  ) THEN
    RAISE EXCEPTION 'this request cannot be cancelled while someone is helping'
      USING errcode = '55000';
  END IF;

  PERFORM public.finalize_request_cancellation(
    p_request_id,
    v_user_id,
    'cancel_request:' || p_request_id::text,
    'cancel:' || p_request_id::text
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_request_cancellation(
  p_request_id uuid,
  p_actor_id uuid,
  p_status_event_key text,
  p_payment_idempotency_key text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_status public.request_status;
  v_selected_user_id uuid;
  v_requester_id uuid;
  v_payment public.payment_status;
  v_responder_ids uuid[];
  v_responder_id uuid;
BEGIN
  IF p_status_event_key IS NULL OR btrim(p_status_event_key) = '' THEN
    RAISE EXCEPTION 'idempotency key is required' USING errcode = '22023';
  END IF;

  IF p_payment_idempotency_key IS NULL OR btrim(p_payment_idempotency_key) = '' THEN
    RAISE EXCEPTION 'payment idempotency key is required' USING errcode = '22023';
  END IF;

  SELECT r.status, r.selected_user_id, r.requester_id, r.payment_status
    INTO v_status, v_selected_user_id, v_requester_id, v_payment
  FROM public.requests r
  WHERE r.id = p_request_id
  FOR UPDATE;

  IF v_status IS NULL THEN
    RAISE EXCEPTION 'request not found' USING errcode = 'P0002';
  END IF;

  IF v_status = 'cancelled' THEN
    RETURN false;
  END IF;

  IF v_status = 'completed' THEN
    RAISE EXCEPTION 'a completed request cannot be cancelled' USING errcode = '55000';
  END IF;

  IF v_status IN ('expired', 'no_show', 'disputed') THEN
    RAISE EXCEPTION 'a request cannot be cancelled once it is %', v_status USING errcode = '55000';
  END IF;

  IF v_status = 'completion_pending' THEN
    RAISE EXCEPTION 'you cannot cancel while completion is being confirmed' USING errcode = '55000';
  END IF;

  IF v_status IN (
    'accepted'::public.request_status,
    'in_progress'::public.request_status
  ) THEN
    RAISE EXCEPTION 'this request cannot be cancelled while someone is helping' USING errcode = '55000';
  END IF;

  IF v_status NOT IN (
    'draft'::public.request_status,
    'posted'::public.request_status,
    'awaiting_review'::public.request_status
  ) THEN
    RAISE EXCEPTION 'a request cannot be cancelled once it is %', v_status USING errcode = '55000';
  END IF;

  IF v_status IN ('posted', 'awaiting_review') THEN
    SELECT coalesce(array_agg(DISTINCT rr.responder_id), '{}')
      INTO v_responder_ids
    FROM public.request_responses rr
    WHERE rr.request_id = p_request_id
      AND rr.status = 'pending';
  END IF;

  UPDATE public.request_responses
  SET status = CASE
                 WHEN status = 'accepted' THEN 'declined'::public.response_status
                 ELSE 'expired'::public.response_status
               END,
      resolved_at = coalesce(resolved_at, now())
  WHERE request_id = p_request_id
    AND status IN ('pending', 'accepted');

  UPDATE public.requests
  SET status = 'cancelled',
      cancelled_at = now(),
      selected_user_id = NULL,
      accepted_response_id = NULL,
      completion_confirm_by = NULL
  WHERE id = p_request_id;

  PERFORM public.record_request_status_event(
    p_request_id,
    p_actor_id,
    v_status,
    'cancelled'::public.request_status,
    p_status_event_key
  );

  IF v_payment IN ('locked', 'pending') THEN
    PERFORM public.apply_payment_transition(
      p_request_id,
      'refunded'::public.payment_status,
      p_payment_idempotency_key
    );
  END IF;

  IF v_selected_user_id IS NOT NULL THEN
    PERFORM public.release_provider(v_selected_user_id);
  END IF;

  IF v_status IN ('posted', 'awaiting_review') AND p_actor_id = v_requester_id THEN
    FOREACH v_responder_id IN ARRAY v_responder_ids
    LOOP
      PERFORM public.create_notification(
        v_responder_id,
        'cancel:' || p_status_event_key || ':responder:' || v_responder_id::text,
        'request_cancelled'::public.notification_type,
        'Request cancelled',
        'A request you responded to was cancelled.',
        format('/respond/%s', p_request_id),
        p_request_id,
        NULL,
        NULL,
        NULL,
        NULL,
        jsonb_build_object('link', 'respond'),
        true
      );
    END LOOP;
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_request(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_request(uuid) TO service_role;