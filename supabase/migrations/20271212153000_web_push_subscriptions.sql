-- Web Push (VAPID) subscriptions for PWA; delivery via Edge Function (web-push).

CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO postgres, service_role;

CREATE TABLE IF NOT EXISTS private.notification_delivery_config (
  key text PRIMARY KEY,
  value text NOT NULL
);

REVOKE ALL ON TABLE private.notification_delivery_config FROM PUBLIC;
GRANT SELECT ON TABLE private.notification_delivery_config TO postgres, service_role;

INSERT INTO private.notification_delivery_config (key, value)
VALUES
  (
    'web_push_deliver_url',
    'http://host.docker.internal:54321/functions/v1/web-push-deliver'
  ),
  (
    'web_push_delivery_secret',
    'local-web-push-delivery-secret-change-me'
  )
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.web_push_subscriptions (
  endpoint text NOT NULL,
  user_id uuid NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  expiration_time timestamp with time zone,
  user_agent text,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT web_push_subscriptions_pkey PRIMARY KEY (endpoint),
  CONSTRAINT web_push_subscriptions_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles (id) ON DELETE CASCADE
);

ALTER TABLE public.web_push_subscriptions OWNER TO postgres;

CREATE INDEX IF NOT EXISTS web_push_subscriptions_user_id_idx
  ON public.web_push_subscriptions (user_id, updated_at DESC);

ALTER TABLE public.web_push_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "manage own web push subscriptions"
  ON public.web_push_subscriptions
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.web_push_subscriptions TO authenticated;
GRANT ALL ON TABLE public.web_push_subscriptions TO service_role;

CREATE OR REPLACE FUNCTION public.upsert_web_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_expiration_time timestamp with time zone DEFAULT NULL,
  p_user_agent text DEFAULT NULL
) RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  IF p_endpoint IS NULL OR btrim(p_endpoint) = '' THEN
    RAISE EXCEPTION 'endpoint is required' USING errcode = '22023';
  END IF;
  IF p_p256dh IS NULL OR btrim(p_p256dh) = '' THEN
    RAISE EXCEPTION 'p256dh is required' USING errcode = '22023';
  END IF;
  IF p_auth IS NULL OR btrim(p_auth) = '' THEN
    RAISE EXCEPTION 'auth is required' USING errcode = '22023';
  END IF;

  INSERT INTO public.web_push_subscriptions (
    endpoint,
    user_id,
    p256dh,
    auth,
    expiration_time,
    user_agent,
    updated_at
  )
  VALUES (
    btrim(p_endpoint),
    v_user_id,
    btrim(p_p256dh),
    btrim(p_auth),
    p_expiration_time,
    nullif(btrim(coalesce(p_user_agent, '')), ''),
    now()
  )
  ON CONFLICT (endpoint) DO UPDATE
  SET
    user_id = excluded.user_id,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    expiration_time = excluded.expiration_time,
    user_agent = excluded.user_agent,
    updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_web_push_subscription(p_endpoint text)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  IF p_endpoint IS NULL OR btrim(p_endpoint) = '' THEN
    RETURN;
  END IF;

  DELETE FROM public.web_push_subscriptions w
  WHERE w.endpoint = btrim(p_endpoint)
    AND w.user_id = v_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_my_web_push_subscriptions()
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  DELETE FROM public.web_push_subscriptions w
  WHERE w.user_id = v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_web_push_subscription(
  text, text, text, timestamp with time zone, text
) FROM PUBLIC;

GRANT ALL ON FUNCTION public.upsert_web_push_subscription(
  text, text, text, timestamp with time zone, text
) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.delete_web_push_subscription(text) FROM PUBLIC;

GRANT ALL ON FUNCTION public.delete_web_push_subscription(text)
  TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.delete_my_web_push_subscriptions() FROM PUBLIC;

GRANT ALL ON FUNCTION public.delete_my_web_push_subscriptions()
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.prune_invalid_web_push_subscriptions(p_endpoints text[])
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $$
BEGIN
  IF p_endpoints IS NULL OR cardinality(p_endpoints) < 1 THEN
    RETURN;
  END IF;

  DELETE FROM public.web_push_subscriptions w
  WHERE w.endpoint = ANY (p_endpoints);
END;
$$;

REVOKE ALL ON FUNCTION public.prune_invalid_web_push_subscriptions(text[]) FROM PUBLIC;

GRANT ALL ON FUNCTION public.prune_invalid_web_push_subscriptions(text[])
  TO service_role;

CREATE OR REPLACE FUNCTION public.deliver_web_push(
  p_recipient_user_id uuid,
  p_title text,
  p_body text,
  p_url text,
  p_type public.notification_type,
  p_request_id uuid,
  p_response_id uuid,
  p_payment_transition_id uuid,
  p_wallet_ledger_id uuid,
  p_related_user_id uuid,
  p_metadata jsonb DEFAULT NULL
) RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $$
DECLARE
  v_deliver_url text;
  v_secret text;
  v_payload jsonb;
BEGIN
  IF NOT public.notification_type_should_push(p_type) THEN
    RETURN;
  END IF;

  IF NOT public.user_push_delivery_allowed(p_recipient_user_id, p_type) THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.web_push_subscriptions w
    WHERE w.user_id = p_recipient_user_id
  ) THEN
    RETURN;
  END IF;

  SELECT c.value
    INTO v_deliver_url
  FROM private.notification_delivery_config c
  WHERE c.key = 'web_push_deliver_url';

  SELECT c.value
    INTO v_secret
  FROM private.notification_delivery_config c
  WHERE c.key = 'web_push_delivery_secret';

  IF v_deliver_url IS NULL OR v_secret IS NULL OR btrim(v_deliver_url) = '' THEN
    RETURN;
  END IF;

  v_payload := jsonb_strip_nulls(
    jsonb_build_object(
      'recipient_user_id', p_recipient_user_id,
      'title', p_title,
      'body', p_body,
      'url', p_url,
      'type', p_type,
      'request_id', p_request_id,
      'response_id', p_response_id,
      'payment_transition_id', p_payment_transition_id,
      'wallet_ledger_id', p_wallet_ledger_id,
      'related_user_id', p_related_user_id,
      'metadata', p_metadata
    )
  );

  PERFORM net.http_post(
    url := v_deliver_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'X-Web-Push-Delivery-Secret', v_secret
    ),
    body := v_payload
  );
END;
$$;

REVOKE ALL ON FUNCTION public.deliver_web_push(
  uuid, text, text, text, public.notification_type,
  uuid, uuid, uuid, uuid, uuid, jsonb
) FROM PUBLIC;

GRANT ALL ON FUNCTION public.deliver_web_push(
  uuid, text, text, text, public.notification_type,
  uuid, uuid, uuid, uuid, uuid, jsonb
) TO service_role;

CREATE OR REPLACE FUNCTION public.set_notification_preferences(
  p_push_notifications_enabled boolean,
  p_message_push_enabled boolean,
  p_push_payments_wallet_enabled boolean,
  p_push_calls_enabled boolean,
  p_push_tips_reminders_enabled boolean
) RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  UPDATE public.profiles
  SET push_notifications_enabled = p_push_notifications_enabled,
      message_push_enabled = p_message_push_enabled,
      push_payments_wallet_enabled = p_push_payments_wallet_enabled,
      push_calls_enabled = p_push_calls_enabled,
      push_tips_reminders_enabled = p_push_tips_reminders_enabled
  WHERE id = v_user_id;

  IF NOT (
    p_push_notifications_enabled
    OR p_message_push_enabled
    OR p_push_payments_wallet_enabled
    OR p_push_calls_enabled
    OR p_push_tips_reminders_enabled
  ) THEN
    DELETE FROM public.push_tokens pt
    WHERE pt.user_id = v_user_id;

    DELETE FROM public.web_push_subscriptions w
    WHERE w.user_id = v_user_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_notification(
  p_recipient_user_id uuid,
  p_event_key text,
  p_type public.notification_type,
  p_title text,
  p_body text,
  p_url text DEFAULT NULL,
  p_request_id uuid DEFAULT NULL,
  p_response_id uuid DEFAULT NULL,
  p_payment_transition_id uuid DEFAULT NULL,
  p_wallet_ledger_id uuid DEFAULT NULL,
  p_related_user_id uuid DEFAULT NULL,
  p_metadata jsonb DEFAULT NULL,
  p_deliver_push boolean DEFAULT true
) RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $$
DECLARE
  v_dedupe_key text;
  v_notification_id uuid;
BEGIN
  IF p_recipient_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF p_event_key IS NULL OR btrim(p_event_key) = '' THEN
    RAISE EXCEPTION 'notification event_key is required' USING errcode = '22023';
  END IF;

  IF char_length(btrim(p_title)) < 1 OR char_length(btrim(p_title)) > 120 THEN
    RAISE EXCEPTION 'notification title must be 1-120 characters' USING errcode = '22023';
  END IF;

  IF char_length(p_body) > 500 THEN
    RAISE EXCEPTION 'notification body must be at most 500 characters' USING errcode = '22023';
  END IF;

  v_dedupe_key := public.notification_dedupe_key(p_type, p_recipient_user_id, p_event_key);

  IF char_length(v_dedupe_key) > 240 THEN
    RAISE EXCEPTION 'notification dedupe key is too long' USING errcode = '22023';
  END IF;

  INSERT INTO public.notification_inbox (
    user_id,
    dedupe_key,
    type,
    title,
    body,
    url,
    request_id,
    response_id,
    payment_transition_id,
    wallet_ledger_id,
    related_user_id,
    metadata
  )
  VALUES (
    p_recipient_user_id,
    v_dedupe_key,
    p_type,
    btrim(p_title),
    p_body,
    p_url,
    p_request_id,
    p_response_id,
    p_payment_transition_id,
    p_wallet_ledger_id,
    p_related_user_id,
    p_metadata
  )
  ON CONFLICT (dedupe_key) DO NOTHING
  RETURNING id INTO v_notification_id;

  IF v_notification_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF p_deliver_push AND public.notification_type_should_push(p_type) THEN
    PERFORM public.deliver_expo_push(
      p_recipient_user_id,
      btrim(p_title),
      p_body,
      p_url,
      p_type,
      p_request_id,
      p_response_id,
      p_payment_transition_id,
      p_wallet_ledger_id,
      p_related_user_id,
      p_metadata
    );
    PERFORM public.deliver_web_push(
      p_recipient_user_id,
      btrim(p_title),
      p_body,
      p_url,
      p_type,
      p_request_id,
      p_response_id,
      p_payment_transition_id,
      p_wallet_ledger_id,
      p_related_user_id,
      p_metadata
    );
  END IF;

  RETURN v_notification_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_request_response_notification(
  p_requester_id uuid,
  p_request_id uuid,
  p_latest_response_id uuid,
  p_latest_responder_id uuid,
  p_pending_count integer
) RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $$
DECLARE
  v_dedupe_key text;
  v_type public.notification_type;
  v_title text;
  v_body text;
  v_request_title text;
  v_url text;
  v_metadata jsonb;
  v_prior_count integer;
  v_deliver_push boolean := false;
BEGIN
  IF p_requester_id IS NULL OR p_request_id IS NULL THEN
    RETURN;
  END IF;

  IF p_pending_count < 1 THEN
    RETURN;
  END IF;

  SELECT left(btrim(r.title), 80)
    INTO v_request_title
  FROM public.requests r
  WHERE r.id = p_request_id;

  IF v_request_title IS NULL THEN
    RETURN;
  END IF;

  v_dedupe_key := public.request_response_notifications_dedupe_key(p_requester_id, p_request_id);
  v_url := format('/request/%s', p_request_id);
  v_metadata := jsonb_build_object('pending_response_count', p_pending_count);

  IF p_pending_count = 1 THEN
    v_type := 'response_received'::public.notification_type;
    v_title := 'Someone responded';
    v_body := format(
      'Someone offered to help with "%s".',
      replace(v_request_title, '"', '''')
    );
  ELSE
    v_type := 'new_responses'::public.notification_type;
    v_title := 'New responses';
    v_body := format('You have %s people offering to help.', p_pending_count);
  END IF;

  SELECT (ni.metadata ->> 'pending_response_count')::integer
    INTO v_prior_count
  FROM public.notification_inbox ni
  WHERE ni.dedupe_key = v_dedupe_key;

  INSERT INTO public.notification_inbox (
    user_id,
    dedupe_key,
    type,
    title,
    body,
    url,
    request_id,
    response_id,
    related_user_id,
    metadata
  )
  VALUES (
    p_requester_id,
    v_dedupe_key,
    v_type,
    v_title,
    v_body,
    v_url,
    p_request_id,
    p_latest_response_id,
    p_latest_responder_id,
    v_metadata
  )
  ON CONFLICT (dedupe_key) DO UPDATE
  SET
    type = excluded.type,
    title = excluded.title,
    body = excluded.body,
    url = excluded.url,
    request_id = excluded.request_id,
    response_id = excluded.response_id,
    related_user_id = excluded.related_user_id,
    metadata = excluded.metadata,
    read_at = CASE
      WHEN coalesce((public.notification_inbox.metadata ->> 'pending_response_count')::integer, 0)
             < p_pending_count
        THEN NULL
      ELSE public.notification_inbox.read_at
    END,
    created_at = CASE
      WHEN coalesce((public.notification_inbox.metadata ->> 'pending_response_count')::integer, 0)
             < p_pending_count
        THEN now()
      ELSE public.notification_inbox.created_at
    END;

  v_deliver_push := v_prior_count IS NULL;

  IF NOT v_deliver_push
     AND coalesce(v_prior_count, 0) < 2
     AND p_pending_count >= 2 THEN
    v_deliver_push := true;
  END IF;

  IF v_deliver_push AND public.notification_type_should_push(v_type) THEN
    PERFORM public.deliver_expo_push(
      p_requester_id,
      v_title,
      v_body,
      v_url,
      v_type,
      p_request_id,
      p_latest_response_id,
      NULL,
      NULL,
      p_latest_responder_id,
      v_metadata
    );
    PERFORM public.deliver_web_push(
      p_requester_id,
      v_title,
      v_body,
      v_url,
      v_type,
      p_request_id,
      p_latest_response_id,
      NULL,
      NULL,
      p_latest_responder_id,
      v_metadata
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.deliver_web_push(
  uuid, text, text, text, public.notification_type,
  uuid, uuid, uuid, uuid, uuid, jsonb
) FROM anon, authenticated;