-- Gist body videos are full-length (detail page only); drop feed 10s cap on stored metadata.

ALTER TABLE public.gists
  DROP CONSTRAINT IF EXISTS gists_video_duration_cap;

ALTER TABLE public.gists
  ADD CONSTRAINT gists_video_duration_cap CHECK (
    video_duration_ms IS NULL
    OR video_duration_ms >= 1
  );

CREATE OR REPLACE FUNCTION public.assert_gist_post_video_input(
  p_user_id uuid,
  p_video_path text,
  p_video_poster_path text,
  p_video_duration_ms integer
) RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $$
BEGIN
  IF p_video_path IS NULL OR btrim(p_video_path) = '' THEN
    IF p_video_poster_path IS NOT NULL OR p_video_duration_ms IS NOT NULL THEN
      RAISE EXCEPTION 'video metadata requires a video path' USING errcode = '22023';
    END IF;
    RETURN;
  END IF;

  PERFORM public.assert_gist_published_media_path(p_user_id, p_video_path);

  IF p_video_duration_ms IS NULL OR p_video_duration_ms < 1 THEN
    RAISE EXCEPTION 'gist video duration is required' USING errcode = '22023';
  END IF;

  IF p_video_poster_path IS NOT NULL AND btrim(p_video_poster_path) <> '' THEN
    PERFORM public.assert_gist_published_media_path(p_user_id, p_video_poster_path);
  END IF;
END;
$$;