-- Guest/authenticated read: allow storage paths referenced in gist body JSON, not only hero columns.

CREATE OR REPLACE FUNCTION public.gist_body_contains_media_path(
  p_body jsonb,
  p_author_id uuid,
  p_path text
) RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$
  SELECT
    p_path IS NOT NULL
    AND btrim(p_path) <> ''
    AND split_part(p_path, '/', 1) = p_author_id::text
    AND split_part(p_path, '/', 2) IN ('drafts', 'gists')
    AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements(
        CASE
          WHEN jsonb_typeof(p_body -> 'content') = 'array' THEN p_body -> 'content'
          ELSE '[]'::jsonb
        END
      ) AS block
      WHERE (
        block ->> 'type' = 'gistImage'
        AND block -> 'attrs' ->> 'storagePath' = p_path
      )
      OR (
        block ->> 'type' = 'gistVideo'
        AND (
          block -> 'attrs' ->> 'storagePath' = p_path
          OR block -> 'attrs' ->> 'posterPath' = p_path
        )
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.gist_media_is_published(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gists g
    WHERE g.attachment_path = p_name
       OR g.video_path = p_name
       OR g.video_poster_path = p_name
       OR public.gist_body_contains_media_path(g.body, g.author_id, p_name)
  );
$$;

REVOKE ALL ON FUNCTION public.gist_body_contains_media_path(jsonb, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gist_body_contains_media_path(jsonb, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gist_body_contains_media_path(jsonb, uuid, text) TO anon;
GRANT EXECUTE ON FUNCTION public.gist_body_contains_media_path(jsonb, uuid, text) TO service_role;