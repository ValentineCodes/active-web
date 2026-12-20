-- Profile photo for messaging/responses: any in-app avatar (camera or library), not live-capture only.

CREATE OR REPLACE FUNCTION public.assert_in_app_profile_photo(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_user_id
      AND p.avatar_path IS NOT NULL
      AND btrim(p.avatar_path) <> ''
  ) THEN
    RAISE EXCEPTION 'add a profile photo in the app before messaging' USING errcode = '55000';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.assert_in_app_profile_photo(uuid) IS
  'Requires profiles.avatar_path (set via confirm_avatar_capture or confirm_avatar_library).';

CREATE OR REPLACE FUNCTION public.confirm_avatar_library(p_storage_path text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  IF p_storage_path IS NULL OR btrim(p_storage_path) = '' THEN
    RAISE EXCEPTION 'storage path is required' USING errcode = '22023';
  END IF;

  IF (storage.foldername(p_storage_path))[1] IS DISTINCT FROM v_user_id::text THEN
    RAISE EXCEPTION 'avatar path must live under your user folder' USING errcode = '42501';
  END IF;

  UPDATE public.profiles
  SET avatar_path = p_storage_path,
      avatar_captured_in_app = true
  WHERE id = v_user_id;
END;
$$;