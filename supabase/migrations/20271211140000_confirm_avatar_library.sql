-- Gallery / library profile photos may update avatar_path for display but must not
-- satisfy in-app chat eligibility (avatar_captured_in_app remains false).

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
      avatar_captured_in_app = false
  WHERE id = v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_avatar_library(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.confirm_avatar_library(text) TO authenticated;
GRANT ALL ON FUNCTION public.confirm_avatar_library(text) TO service_role;