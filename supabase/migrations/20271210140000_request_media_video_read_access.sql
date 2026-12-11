-- Ensure marketplace post videos are readable cross-user (visibility helpers + bucket MIME cap).

GRANT EXECUTE ON FUNCTION public.request_media_visible_to_party(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.project_media_visible_to_party(uuid, text) TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'request-media',
  'request-media',
  false,
  52428800,
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'video/mp4',
    'video/quicktime',
    'video/webm',
    'video/3gpp',
    'video/3gpp2'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;