-- Home feed service filters: apply selected service labels in browse request RPCs.

CREATE OR REPLACE FUNCTION public.request_matches_browse_service_labels(
  p_request_id uuid,
  p_service_labels text[]
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT
    p_service_labels IS NULL
    OR cardinality(p_service_labels) = 0
    OR EXISTS (
      SELECT 1
      FROM unnest(public.request_tag_slugs(p_request_id)) AS req_label
      WHERE lower(req_label) = ANY (
        SELECT lower(filter_label)
        FROM unnest(p_service_labels) AS filter_label
      )
    );
$$;

REVOKE ALL ON FUNCTION public.request_matches_browse_service_labels(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_matches_browse_service_labels(uuid, text[]) TO anon;
GRANT EXECUTE ON FUNCTION public.request_matches_browse_service_labels(uuid, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_matches_browse_service_labels(uuid, text[]) TO service_role;

DROP FUNCTION IF EXISTS public.browse_nearby_requests(double precision, double precision, integer, integer);

CREATE OR REPLACE FUNCTION public.browse_nearby_requests(
  p_latitude double precision,
  p_longitude double precision,
  p_limit integer DEFAULT NULL,
  p_offset integer DEFAULT 0,
  p_service_labels text[] DEFAULT NULL
)
RETURNS TABLE(
  request_id uuid,
  title text,
  description text,
  scheduled_for timestamp with time zone,
  offered_amount numeric,
  currency text,
  location_label text,
  distance_m integer,
  requester_id uuid,
  requester_display_name text,
  requester_avatar_path text,
  requester_bio text,
  requester_rating_average numeric,
  requester_rating_count integer,
  requester_completion_percent integer,
  requester_identity_verified boolean,
  attachment_path text,
  video_path text,
  video_poster_path text,
  video_duration_ms integer,
  tag_slugs text[],
  posted_at timestamp with time zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  WITH viewer AS (
    SELECT
      public.optional_onboarded_viewer_id() AS user_id,
      public.assert_coordinates(p_latitude, p_longitude) AS location
  )
  SELECT
    r.id,
    r.title,
    r.description,
    r.scheduled_for,
    r.offered_amount,
    r.currency,
    r.location_label,
    public.bucket_distance_m(extensions.ST_Distance(r.location, viewer.location)),
    r.requester_id,
    p.display_name,
    p.avatar_path,
    p.bio,
    p.rating_average,
    p.rating_count,
    public.requester_completion_percent(r.requester_id),
    public.user_marketplace_identity_verified(p.id),
    r.attachment_path,
    r.video_path,
    r.video_poster_path,
    r.video_duration_ms,
    public.request_tag_slugs(r.id),
    r.created_at
  FROM viewer
  JOIN public.requests r
    ON r.status = 'posted'
   AND r.expires_at > now()
   AND r.offered_amount IS NOT NULL
   AND r.offered_amount > 0
   AND r.payment_status IN (
     'not_required'::public.payment_status,
     'locked'::public.payment_status
   )
   AND public.request_matches_browse_service_labels(r.id, p_service_labels)
   AND (
     viewer.user_id IS NULL
     OR NOT public.users_block_each_other(viewer.user_id, r.requester_id)
   )
   AND (
     viewer.user_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.request_responses rr
       WHERE rr.request_id = r.id
         AND rr.responder_id = viewer.user_id
         AND rr.status IN (
           'pending'::public.response_status,
           'accepted'::public.response_status,
           'declined'::public.response_status
         )
     )
   )
  JOIN public.profiles p ON p.id = r.requester_id
  ORDER BY extensions.ST_Distance(r.location, viewer.location) ASC, r.created_at DESC
  LIMIT COALESCE(p_limit, 2147483647)
  OFFSET GREATEST(p_offset, 0);
$$;

DROP FUNCTION IF EXISTS public.browse_open_requests(integer, integer);

CREATE OR REPLACE FUNCTION public.browse_open_requests(
  p_limit integer DEFAULT NULL,
  p_offset integer DEFAULT 0,
  p_service_labels text[] DEFAULT NULL
)
RETURNS TABLE(
  request_id uuid,
  title text,
  description text,
  scheduled_for timestamp with time zone,
  offered_amount numeric,
  currency text,
  location_label text,
  distance_m integer,
  requester_id uuid,
  requester_display_name text,
  requester_avatar_path text,
  requester_bio text,
  requester_rating_average numeric,
  requester_rating_count integer,
  requester_completion_percent integer,
  requester_identity_verified boolean,
  attachment_path text,
  video_path text,
  video_poster_path text,
  video_duration_ms integer,
  tag_slugs text[],
  posted_at timestamp with time zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  WITH viewer AS (
    SELECT public.optional_onboarded_viewer_id() AS user_id
  )
  SELECT
    r.id,
    r.title,
    r.description,
    r.scheduled_for,
    r.offered_amount,
    r.currency,
    r.location_label,
    NULL::integer,
    r.requester_id,
    p.display_name,
    p.avatar_path,
    p.bio,
    p.rating_average,
    p.rating_count,
    public.requester_completion_percent(r.requester_id),
    public.user_marketplace_identity_verified(p.id),
    r.attachment_path,
    r.video_path,
    r.video_poster_path,
    r.video_duration_ms,
    public.request_tag_slugs(r.id),
    r.created_at
  FROM viewer
  JOIN public.requests r
    ON r.status = 'posted'
   AND r.expires_at > now()
   AND r.offered_amount IS NOT NULL
   AND r.offered_amount > 0
   AND r.payment_status IN (
     'not_required'::public.payment_status,
     'locked'::public.payment_status
   )
   AND public.request_matches_browse_service_labels(r.id, p_service_labels)
   AND (
     viewer.user_id IS NULL
     OR NOT public.users_block_each_other(viewer.user_id, r.requester_id)
   )
   AND (
     viewer.user_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.request_responses rr
       WHERE rr.request_id = r.id
         AND rr.responder_id = viewer.user_id
         AND rr.status IN (
           'pending'::public.response_status,
           'accepted'::public.response_status,
           'declined'::public.response_status
         )
     )
   )
  JOIN public.profiles p ON p.id = r.requester_id
  ORDER BY r.created_at DESC
  LIMIT COALESCE(p_limit, 2147483647)
  OFFSET GREATEST(p_offset, 0);
$$;

GRANT EXECUTE ON FUNCTION public.browse_nearby_requests(
  double precision,
  double precision,
  integer,
  integer,
  text[]
) TO anon;
GRANT EXECUTE ON FUNCTION public.browse_nearby_requests(
  double precision,
  double precision,
  integer,
  integer,
  text[]
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.browse_nearby_requests(
  double precision,
  double precision,
  integer,
  integer,
  text[]
) TO service_role;

GRANT EXECUTE ON FUNCTION public.browse_open_requests(integer, integer, text[]) TO anon;
GRANT EXECUTE ON FUNCTION public.browse_open_requests(integer, integer, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.browse_open_requests(integer, integer, text[]) TO service_role;