-- The same coordinates, or the same bank and account number, cannot be saved again.

CREATE OR REPLACE FUNCTION public.upsert_saved_location(
  p_saved_location_id uuid,
  p_alias text,
  p_location_label text,
  p_latitude double precision,
  p_longitude double precision,
  p_is_default boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_location extensions.geography := public.assert_coordinates(p_latitude, p_longitude);
  v_label text := btrim(p_location_label);
  v_alias text := nullif(btrim(p_alias), '');
  v_count integer;
  v_id uuid;
BEGIN
  IF char_length(v_label) < 2 OR char_length(v_label) > 120 THEN
    RAISE EXCEPTION 'location label must be between 2 and 120 characters' USING errcode = '22023';
  END IF;

  IF p_saved_location_id IS NULL THEN
    IF EXISTS (
      SELECT 1
      FROM public.saved_locations s
      WHERE s.user_id = v_user_id
        AND extensions.st_y(s.location::extensions.geometry) = p_latitude
        AND extensions.st_x(s.location::extensions.geometry) = p_longitude
    ) THEN
      RAISE EXCEPTION 'This place is already saved.' USING errcode = '22023';
    END IF;

    SELECT count(*)::integer INTO v_count
    FROM public.saved_locations
    WHERE user_id = v_user_id;

    IF v_count >= 5 THEN
      RAISE EXCEPTION 'you may save at most 5 places' USING errcode = '22023';
    END IF;

    INSERT INTO public.saved_locations (
      user_id,
      alias,
      location_label,
      location,
      is_default,
      last_used_at
    )
    VALUES (
      v_user_id,
      v_alias,
      v_label,
      v_location,
      coalesce(p_is_default, false),
      now()
    )
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.saved_locations s
    SET
      alias = v_alias,
      location_label = v_label,
      location = v_location,
      is_default = coalesce(p_is_default, s.is_default),
      last_used_at = now()
    WHERE s.id = p_saved_location_id
      AND s.user_id = v_user_id
    RETURNING s.id INTO v_id;

    IF v_id IS NULL THEN
      RAISE EXCEPTION 'saved place not found' USING errcode = '22023';
    END IF;
  END IF;

  IF coalesce(p_is_default, false) THEN
    UPDATE public.saved_locations
    SET is_default = false
    WHERE user_id = v_user_id
      AND id <> v_id;
  END IF;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.insert_user_bank_account(
  p_user_id uuid,
  p_bank_code text,
  p_bank_name text,
  p_account_number text,
  p_account_name text,
  p_paystack_recipient_code text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_count integer;
  v_id uuid;
  v_make_default boolean;
  v_now timestamptz := now();
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id is required' USING errcode = '22023';
  END IF;

  IF p_account_number IS NULL OR p_account_number !~ '^[0-9]{10}$' THEN
    RAISE EXCEPTION 'account number must be 10 digits' USING errcode = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.user_bank_accounts a
    WHERE a.user_id = p_user_id
      AND a.bank_code = btrim(p_bank_code)
      AND a.account_number = p_account_number
  ) THEN
    RAISE EXCEPTION 'This account is already saved.' USING errcode = '22023';
  END IF;

  SELECT count(*)::int
    INTO v_count
  FROM public.user_bank_accounts a
  WHERE a.user_id = p_user_id;

  v_make_default := v_count = 0;

  IF v_count >= 5 THEN
    RAISE EXCEPTION 'You can save up to 5 bank accounts' USING errcode = '22023';
  END IF;

  INSERT INTO public.user_bank_accounts (
    user_id,
    bank_code,
    bank_name,
    account_number,
    account_name,
    paystack_recipient_code,
    is_default,
    created_at,
    updated_at,
    resolved_at
  )
  VALUES (
    p_user_id,
    btrim(p_bank_code),
    btrim(p_bank_name),
    p_account_number,
    btrim(p_account_name),
    btrim(p_paystack_recipient_code),
    v_make_default,
    v_now,
    v_now,
    v_now
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;
