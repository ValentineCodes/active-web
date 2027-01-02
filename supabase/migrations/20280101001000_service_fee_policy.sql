-- Admin-configurable service fee (0-30%, default 0). Replaces the hardcoded 10%.

ALTER TYPE public.admin_audit_entity_type ADD VALUE IF NOT EXISTS 'service_fee_policy';

CREATE TABLE public.service_fee_policy (
  id integer PRIMARY KEY CHECK (id = 1),
  rate numeric(5,4) NOT NULL DEFAULT 0 CHECK (rate >= 0 AND rate <= 0.30),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL
);

INSERT INTO public.service_fee_policy (id) VALUES (1);

ALTER TABLE public.service_fee_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.service_fee_policy FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.service_fee_policy TO service_role;

CREATE FUNCTION public.get_service_fee_rate()
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT p.rate FROM public.service_fee_policy p WHERE p.id = 1;
$$;

REVOKE ALL ON FUNCTION public.get_service_fee_rate() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_service_fee_rate() TO service_role;

CREATE OR REPLACE FUNCTION public.compute_request_charge(p_provider_amount numeric)
RETURNS TABLE (
  provider_amount numeric,
  service_fee numeric,
  total numeric
)
LANGUAGE sql
STABLE
SET search_path TO ''
AS $$
  SELECT
    p_provider_amount - round(p_provider_amount * public.get_service_fee_rate(), 0) AS provider_amount,
    round(p_provider_amount * public.get_service_fee_rate(), 0) AS service_fee,
    p_provider_amount AS total;
$$;

CREATE FUNCTION public.get_public_service_fee_rate()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT jsonb_build_object('rate', public.get_service_fee_rate());
$$;

REVOKE ALL ON FUNCTION public.get_public_service_fee_rate() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_public_service_fee_rate() TO authenticated, service_role;

CREATE FUNCTION public.admin_get_service_fee_policy()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_policy public.service_fee_policy;
BEGIN
  PERFORM public.admin_require_permission('settings');
  SELECT * INTO v_policy FROM public.service_fee_policy WHERE id = 1;
  RETURN jsonb_build_object(
    'rate', v_policy.rate,
    'updated_at', v_policy.updated_at,
    'updated_by', v_policy.updated_by
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_service_fee_policy() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_service_fee_policy() TO authenticated, service_role;

CREATE FUNCTION public.admin_update_service_fee_policy(p_rate numeric, p_idempotency_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_key text := btrim(p_idempotency_key);
  v_before numeric;
  v_after numeric;
BEGIN
  PERFORM public.admin_require_permission('settings');

  IF v_key IS NULL OR v_key = '' THEN
    RAISE EXCEPTION 'idempotency key is required' USING errcode = '22023';
  END IF;

  IF EXISTS (SELECT 1 FROM public.admin_audit_events a WHERE a.idempotency_key = v_key) THEN
    RETURN public.admin_get_service_fee_policy();
  END IF;

  IF p_rate IS NULL OR p_rate < 0 OR p_rate > 0.30 THEN
    RAISE EXCEPTION 'rate must be between 0 and 0.30' USING errcode = '22023';
  END IF;

  SELECT rate INTO v_before FROM public.service_fee_policy WHERE id = 1 FOR UPDATE;

  UPDATE public.service_fee_policy
  SET rate = p_rate, updated_at = now(), updated_by = auth.uid()
  WHERE id = 1
  RETURNING rate INTO v_after;

  PERFORM public.admin_record_audit_event(
    'service_fee_policy_update',
    'service_fee_policy'::public.admin_audit_entity_type,
    NULL,
    NULL,
    v_key,
    jsonb_build_object(
      'before', jsonb_build_object('rate', v_before),
      'after', jsonb_build_object('rate', v_after)
    )
  );

  RETURN public.admin_get_service_fee_policy();
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_service_fee_policy(numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_service_fee_policy(numeric, text) TO authenticated, service_role;

-- Same as before, except a zero fee no longer writes a "Service fee retained" timeline entry.
CREATE OR REPLACE FUNCTION public._project_release_payment(p_decision_id uuid)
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
  IF v_fee > 0 THEN
    PERFORM public._project_log(a.project_id, NULL, 'service_fee',
      format('Service fee of %s retained', public._project_naira(v_fee)), false, NULL,
      jsonb_build_object('assignment_id', a.id, 'payment_id', v_payment, 'fee_kobo', v_fee));
  END IF;
  PERFORM public._project_notify(a.worker_id, a.project_id, 'project_payment:' || v_payment::text,
    'payment_received', 'You were paid',
    format('%s is in your wallet.', public._project_naira(v_provider)),
    format('/project/%s/assignment/%s', a.project_id, a.id));
  RETURN v_payment;
END;
$$;
