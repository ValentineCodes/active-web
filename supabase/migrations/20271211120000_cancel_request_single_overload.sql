-- PostgREST/PostgreSQL cannot resolve cancel_request(uuid) vs cancel_request(uuid, text DEFAULT NULL).
-- Drop the two-argument overload; keep the original one-argument cancel_request(p_request_id uuid).

DROP FUNCTION IF EXISTS public.cancel_request(uuid, text);
DROP FUNCTION IF EXISTS public.cancel_request(uuid);
DROP FUNCTION IF EXISTS public.cancel_service(uuid, text);
DROP FUNCTION IF EXISTS public.cancel_service(uuid);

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

  PERFORM public.finalize_request_cancellation(
    p_request_id,
    v_user_id,
    'cancel_request:' || p_request_id::text,
    'cancel:' || p_request_id::text
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_service(p_request_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  RAISE EXCEPTION 'active engagements cannot be ended through cancel; report an issue instead'
    USING errcode = '55000';
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_request(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_request(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.cancel_service(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_service(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_service(uuid) TO service_role;