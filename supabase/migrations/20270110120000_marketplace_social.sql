-- Marketplace social: content reports, user blocks, browse filtering, admin queue.

ALTER TYPE public.admin_audit_entity_type ADD VALUE IF NOT EXISTS 'marketplace_content_report';

CREATE TYPE public.marketplace_content_subject_type AS ENUM ('request', 'project');

CREATE TYPE public.marketplace_content_report_reason AS ENUM (
  'spam',
  'misleading',
  'harassment',
  'inappropriate',
  'safety',
  'other'
);

CREATE TYPE public.marketplace_content_report_status AS ENUM ('open', 'resolved');

CREATE TABLE public.marketplace_content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reported_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  subject_type public.marketplace_content_subject_type NOT NULL,
  subject_id uuid NOT NULL,
  subject_author_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  reason public.marketplace_content_report_reason NOT NULL,
  description text NOT NULL DEFAULT '',
  status public.marketplace_content_report_status NOT NULL DEFAULT 'open',
  resolution text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT marketplace_content_reports_description_check CHECK (char_length(description) <= 4000)
);

CREATE UNIQUE INDEX marketplace_content_reports_one_open_per_reporter_idx
  ON public.marketplace_content_reports (reported_by, subject_type, subject_id)
  WHERE status = 'open'::public.marketplace_content_report_status;

CREATE INDEX marketplace_content_reports_author_idx
  ON public.marketplace_content_reports (subject_author_id, created_at DESC);

CREATE INDEX marketplace_content_reports_status_idx
  ON public.marketplace_content_reports (status, created_at DESC);

CREATE TABLE public.marketplace_content_report_investigations (
  content_report_id uuid PRIMARY KEY
    REFERENCES public.marketplace_content_reports (id) ON DELETE CASCADE,
  assigned_admin_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  queue_status public.service_problem_investigation_status NOT NULL DEFAULT 'triage',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL
);

CREATE TABLE public.admin_marketplace_content_report_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_report_id uuid NOT NULL
    REFERENCES public.marketplace_content_reports (id) ON DELETE CASCADE,
  author_admin_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE RESTRICT,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admin_marketplace_content_report_notes_body_check CHECK (char_length(btrim(body)) >= 3)
);

CREATE INDEX admin_marketplace_content_report_notes_report_idx
  ON public.admin_marketplace_content_report_notes (content_report_id, created_at DESC);

ALTER TABLE public.marketplace_content_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_content_report_investigations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_marketplace_content_report_notes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.marketplace_content_reports FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.marketplace_content_report_investigations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.admin_marketplace_content_report_notes FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.marketplace_content_reports TO service_role;
GRANT ALL ON TABLE public.marketplace_content_report_investigations TO service_role;
GRANT ALL ON TABLE public.admin_marketplace_content_report_notes TO service_role;

CREATE TABLE public.user_blocks (
  blocker_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT user_blocks_not_self CHECK (blocker_id <> blocked_id)
);

CREATE INDEX user_blocks_blocked_idx ON public.user_blocks (blocked_id);

ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_blocks FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.user_blocks TO service_role;

CREATE OR REPLACE FUNCTION public.users_block_each_other(p_user_a uuid, p_user_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT
    p_user_a IS NOT NULL
    AND p_user_b IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.user_blocks ub
      WHERE (ub.blocker_id = p_user_a AND ub.blocked_id = p_user_b)
         OR (ub.blocker_id = p_user_b AND ub.blocked_id = p_user_a)
    );
$$;

CREATE OR REPLACE FUNCTION public.assert_users_not_blocked(p_user_a uuid, p_user_b uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  IF public.users_block_each_other(p_user_a, p_user_b) THEN
    RAISE EXCEPTION 'you cannot interact with this user' USING errcode = '42501';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_conversation_users_not_blocked(
  p_conversation_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_other uuid;
BEGIN
  SELECT CASE
    WHEN c.requester_id = p_user_id THEN c.selected_user_id
    ELSE c.requester_id
  END
  INTO v_other
  FROM public.request_conversations c
  WHERE c.id = p_conversation_id
    AND p_user_id IN (c.requester_id, c.selected_user_id);

  IF v_other IS NOT NULL THEN
    PERFORM public.assert_users_not_blocked(p_user_id, v_other);
    RETURN;
  END IF;

  SELECT CASE
    WHEN pc.creator_id = p_user_id THEN pc.worker_id
    ELSE pc.creator_id
  END
  INTO v_other
  FROM public.project_conversations pc
  WHERE pc.id = p_conversation_id
    AND p_user_id IN (pc.creator_id, pc.worker_id);

  IF v_other IS NOT NULL THEN
    PERFORM public.assert_users_not_blocked(p_user_id, v_other);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.marketplace_content_subject_is_reportable(
  p_subject_type public.marketplace_content_subject_type,
  p_subject_id uuid,
  OUT author_id uuid,
  OUT title text
)
RETURNS record
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  IF p_subject_type = 'request'::public.marketplace_content_subject_type THEN
    SELECT r.requester_id, r.title
    INTO author_id, title
    FROM public.requests r
    WHERE r.id = p_subject_id
      AND r.status = 'posted'::public.request_status
      AND r.expires_at > now()
      AND r.offered_amount IS NOT NULL
      AND r.offered_amount > 0
      AND r.payment_status IN (
        'not_required'::public.payment_status,
        'locked'::public.payment_status
      );
    RETURN;
  END IF;

  SELECT pr.creator_id, pr.title
  INTO author_id, title
  FROM public.projects pr
  WHERE pr.id = p_subject_id
    AND pr.status = 'live'::public.project_status
    AND pr.funding_visibility = 'public'::public.project_funding_visibility
    AND pr.funding_status IN (
      'open'::public.project_funding_status,
      'target_met'::public.project_funding_status,
      'fully_funded'::public.project_funding_status
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.report_marketplace_content(
  p_subject_type public.marketplace_content_subject_type,
  p_subject_id uuid,
  p_reason public.marketplace_content_report_reason,
  p_description text DEFAULT ''
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_author_id uuid;
  v_title text;
  v_description text := coalesce(p_description, '');
  v_report_id uuid;
BEGIN
  SELECT s.author_id, s.title
  INTO v_author_id, v_title
  FROM public.marketplace_content_subject_is_reportable(p_subject_type, p_subject_id) s;

  IF v_author_id IS NULL THEN
    RAISE EXCEPTION 'post not found' USING errcode = 'P0002';
  END IF;

  IF v_author_id = v_user_id THEN
    RAISE EXCEPTION 'post not found' USING errcode = 'P0002';
  END IF;

  IF p_reason = 'other'::public.marketplace_content_report_reason
     AND char_length(btrim(v_description)) < 10 THEN
    RAISE EXCEPTION 'please describe what went wrong (at least 10 characters)' USING errcode = '22023';
  END IF;

  INSERT INTO public.marketplace_content_reports (
    reported_by,
    subject_type,
    subject_id,
    subject_author_id,
    reason,
    description
  )
  VALUES (
    v_user_id,
    p_subject_type,
    p_subject_id,
    v_author_id,
    p_reason,
    btrim(v_description)
  )
  RETURNING id INTO v_report_id;

  INSERT INTO public.marketplace_content_report_investigations (content_report_id)
  VALUES (v_report_id)
  ON CONFLICT (content_report_id) DO NOTHING;

  RETURN v_report_id;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'you already reported this post' USING errcode = '23505';
END;
$$;

CREATE OR REPLACE FUNCTION public.block_user(p_blocked_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  IF p_blocked_id IS NULL OR p_blocked_id = v_user_id THEN
    RAISE EXCEPTION 'user not found' USING errcode = 'P0002';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_blocked_id) THEN
    RAISE EXCEPTION 'user not found' USING errcode = 'P0002';
  END IF;

  INSERT INTO public.user_blocks (blocker_id, blocked_id)
  VALUES (v_user_id, p_blocked_id)
  ON CONFLICT (blocker_id, blocked_id) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.unblock_user(p_blocked_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
BEGIN
  DELETE FROM public.user_blocks ub
  WHERE ub.blocker_id = v_user_id
    AND ub.blocked_id = p_blocked_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_my_blocked_users()
RETURNS TABLE(
  user_id uuid,
  display_name text,
  avatar_path text,
  blocked_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT
    ub.blocked_id,
    p.display_name,
    p.avatar_path,
    ub.created_at
  FROM public.user_blocks ub
  INNER JOIN public.profiles p ON p.id = ub.blocked_id
  WHERE ub.blocker_id = public.assert_authenticated()
  ORDER BY ub.created_at DESC;
$$;

-- Browse / search: hide blocked authors for signed-in viewers.

CREATE OR REPLACE FUNCTION public.browse_nearby_requests(
  p_latitude double precision,
  p_longitude double precision,
  p_limit integer DEFAULT NULL,
  p_offset integer DEFAULT 0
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

CREATE OR REPLACE FUNCTION public.browse_open_requests(
  p_limit integer DEFAULT NULL,
  p_offset integer DEFAULT 0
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

CREATE OR REPLACE FUNCTION public.search_requests(
  p_query text,
  p_latitude double precision,
  p_longitude double precision,
  p_limit integer DEFAULT NULL,
  p_offset integer DEFAULT 0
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
  ),
  needle AS (
    SELECT btrim(coalesce(p_query, '')) AS q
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
    r.created_at
  FROM viewer
  CROSS JOIN needle
  JOIN public.requests r
    ON needle.q <> ''
   AND r.status = 'posted'
   AND r.expires_at > now()
   AND r.offered_amount IS NOT NULL
   AND r.offered_amount > 0
   AND r.payment_status IN (
     'not_required'::public.payment_status,
     'locked'::public.payment_status
   )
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
   AND (
     r.title ILIKE '%' || needle.q || '%'
     OR r.description ILIKE '%' || needle.q || '%'
     OR EXISTS (
       SELECT 1
       FROM public.request_tags rt
       INNER JOIN public.tags t ON t.id = rt.tag_id
       WHERE rt.request_id = r.id
         AND t.is_active
         AND (
           t.name ILIKE '%' || needle.q || '%'
           OR t.slug ILIKE '%' || regexp_replace(needle.q, '^#', '') || '%'
         )
     )
   )
  JOIN public.profiles p ON p.id = r.requester_id
  ORDER BY extensions.ST_Distance(r.location, viewer.location) ASC, r.created_at DESC
  LIMIT COALESCE(p_limit, 100)
  OFFSET GREATEST(p_offset, 0);
$$;

CREATE OR REPLACE FUNCTION public.browse_request(
  p_request_id uuid,
  p_latitude double precision,
  p_longitude double precision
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
  tag_slugs text[],
  posted_at timestamp with time zone,
  respond_allowed boolean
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
    public.request_tag_slugs(r.id),
    r.created_at,
    CASE
      WHEN viewer.user_id IS NULL THEN false
      ELSE extensions.ST_DWithin(r.location, viewer.location, public.discovery_radius_m())
    END
  FROM viewer
  JOIN public.requests r
    ON r.id = p_request_id
   AND r.status = 'posted'
   AND r.expires_at > now()
   AND r.offered_amount IS NOT NULL
   AND r.offered_amount > 0
   AND r.payment_status IN (
     'not_required'::public.payment_status,
     'locked'::public.payment_status
   )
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
  JOIN public.profiles p ON p.id = r.requester_id;
$$;

CREATE OR REPLACE FUNCTION public.browse_open_projects(
  p_limit integer DEFAULT NULL,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  project_id uuid,
  title text,
  description text,
  attachment_path text,
  funding_status public.project_funding_status,
  budget_total_kobo bigint,
  min_funding_target_kobo bigint,
  contributed_total_kobo bigint,
  funding_deadline_at timestamptz,
  creator_id uuid,
  creator_display_name text,
  creator_avatar_path text,
  viewer_is_creator boolean,
  location_label text,
  posted_at timestamptz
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
    pr.id,
    pr.title,
    pr.description,
    pr.attachment_path,
    pr.funding_status,
    pr.budget_total_kobo,
    pr.min_funding_target_kobo,
    pool.contributed_total_kobo,
    pr.funding_deadline_at,
    pr.creator_id,
    p.display_name,
    p.avatar_path,
    pr.creator_id IS NOT DISTINCT FROM viewer.user_id,
    pr.location_label,
    pr.created_at
  FROM viewer
  CROSS JOIN public.projects pr
  JOIN public.project_funding_pools pool ON pool.project_id = pr.id
  JOIN public.profiles p ON p.id = pr.creator_id
  WHERE (
    viewer.user_id IS NOT NULL
    AND pr.creator_id = viewer.user_id
    AND pr.status IN (
      'draft'::public.project_status,
      'live'::public.project_status
    )
  )
  OR (
    pr.status = 'live'::public.project_status
    AND pr.funding_visibility = 'public'::public.project_funding_visibility
    AND pr.funding_status IN (
      'open'::public.project_funding_status,
      'target_met'::public.project_funding_status,
      'fully_funded'::public.project_funding_status
    )
    AND (
      viewer.user_id IS NULL
      OR NOT public.users_block_each_other(viewer.user_id, pr.creator_id)
    )
  )
  ORDER BY pr.created_at DESC
  LIMIT COALESCE(p_limit, 2147483647)
  OFFSET GREATEST(p_offset, 0);
$$;

CREATE OR REPLACE FUNCTION public.search_projects(
  p_query text,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  project_id uuid,
  title text,
  description text,
  funding_status public.project_funding_status,
  funding_visibility public.project_funding_visibility,
  budget_total_kobo bigint,
  min_funding_target_kobo bigint,
  funding_deadline_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_limit integer := LEAST(GREATEST(coalesce(p_limit, 20), 1), 50);
  v_offset integer := GREATEST(coalesce(p_offset, 0), 0);
  v_viewer_id uuid := public.optional_onboarded_viewer_id();
BEGIN
  IF v_q = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    pr.id,
    pr.title,
    pr.description,
    pr.funding_status,
    pr.funding_visibility,
    pr.budget_total_kobo,
    pr.min_funding_target_kobo,
    pr.funding_deadline_at
  FROM public.projects pr
  WHERE pr.status = 'live'::public.project_status
    AND pr.funding_visibility = 'public'::public.project_funding_visibility
    AND pr.funding_status IN (
      'open'::public.project_funding_status,
      'target_met'::public.project_funding_status,
      'fully_funded'::public.project_funding_status
    )
    AND (
      v_viewer_id IS NULL
      OR NOT public.users_block_each_other(v_viewer_id, pr.creator_id)
    )
    AND (
      lower(pr.title) LIKE '%' || v_q || '%'
      OR lower(coalesce(pr.description, '')) LIKE '%' || v_q || '%'
    )
  ORDER BY pr.created_at DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

-- Messaging block enforcement

CREATE OR REPLACE FUNCTION public.open_pre_handshake_conversation(p_response_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_request_id uuid;
  v_requester_id uuid;
  v_responder_id uuid;
  v_request_status public.request_status;
  v_response_status public.response_status;
  v_expires_at timestamptz;
  v_conversation_id uuid;
BEGIN
  SELECT rr.request_id, rr.responder_id, rr.status, r.requester_id, r.status, r.expires_at
    INTO v_request_id, v_responder_id, v_response_status, v_requester_id, v_request_status, v_expires_at
  FROM public.request_responses rr
  JOIN public.requests r ON r.id = rr.request_id
  WHERE rr.id = p_response_id
  FOR UPDATE OF rr, r;

  IF v_request_id IS NULL THEN
    RAISE EXCEPTION 'response not found' USING errcode = 'P0002';
  END IF;

  IF v_requester_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'only the request owner can start a discussion' USING errcode = '42501';
  END IF;

  PERFORM public.assert_users_not_blocked(v_user_id, v_responder_id);

  IF v_response_status IS DISTINCT FROM 'pending'::public.response_status THEN
    RAISE EXCEPTION 'this response is no longer available for discussion' USING errcode = '55000';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.requests r
    WHERE r.id = v_request_id
      AND r.selected_user_id IS NOT NULL
      AND r.status = ANY (public.attending_request_statuses())
  ) THEN
    RAISE EXCEPTION 'this request already has a selected helper' USING errcode = '55000';
  END IF;

  IF v_request_status NOT IN (
    'posted'::public.request_status,
    'searching'::public.request_status,
    'awaiting_review'::public.request_status
  ) THEN
    RAISE EXCEPTION 'this request is no longer open for discussion' USING errcode = '55000';
  END IF;

  IF v_request_status IN ('posted'::public.request_status, 'searching'::public.request_status)
     AND v_expires_at <= now() THEN
    RAISE EXCEPTION 'this request is no longer open for discussion' USING errcode = '55000';
  END IF;

  INSERT INTO public.request_conversations (
    request_id,
    requester_id,
    selected_user_id,
    response_id,
    created_at,
    updated_at
  )
  VALUES (
    v_request_id,
    v_requester_id,
    v_responder_id,
    p_response_id,
    now(),
    now()
  )
  ON CONFLICT (response_id) DO NOTHING
  RETURNING id INTO v_conversation_id;

  IF v_conversation_id IS NULL THEN
    SELECT c.id INTO v_conversation_id
    FROM public.request_conversations c
    WHERE c.response_id = p_response_id;
  END IF;

  RETURN v_conversation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.open_project_pre_handshake_conversation(p_assignment_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_assignment public.project_assignments%rowtype;
  v_conversation_id uuid;
BEGIN
  SELECT * INTO v_assignment
  FROM public.project_assignments a
  WHERE a.id = p_assignment_id
  FOR UPDATE;

  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;

  IF v_assignment.creator_id <> v_user_id THEN
    RAISE EXCEPTION 'only the project creator can start a discussion' USING errcode = '42501';
  END IF;

  PERFORM public.assert_users_not_blocked(v_user_id, v_assignment.worker_id);

  IF v_assignment.status NOT IN (
    'offered'::public.project_assignment_status,
    'terms_negotiation'::public.project_assignment_status
  ) THEN
    RAISE EXCEPTION 'this response is no longer available for discussion' USING errcode = '55000';
  END IF;

  INSERT INTO public.project_conversations (
    project_id,
    creator_id,
    worker_id,
    assignment_id
  )
  VALUES (
    v_assignment.project_id,
    v_assignment.creator_id,
    v_assignment.worker_id,
    p_assignment_id
  )
  ON CONFLICT (assignment_id) DO NOTHING
  RETURNING id INTO v_conversation_id;

  IF v_conversation_id IS NULL THEN
    SELECT c.id INTO v_conversation_id
    FROM public.project_conversations c
    WHERE c.assignment_id = p_assignment_id;
  END IF;

  IF v_conversation_id IS NULL THEN
    RAISE EXCEPTION 'conversation could not be opened' USING errcode = '55000';
  END IF;

  RETURN v_conversation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.send_request_message(
  p_conversation_id uuid,
  p_body text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_body text := btrim(p_body);
  v_message_id uuid;
BEGIN
  PERFORM public.assert_in_app_profile_photo(v_user_id);

  IF v_body = '' THEN
    RAISE EXCEPTION 'message cannot be empty' USING errcode = '22023';
  END IF;

  IF char_length(v_body) > 2000 THEN
    RAISE EXCEPTION 'message is too long' USING errcode = '22023';
  END IF;

  IF NOT public.request_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    RAISE EXCEPTION 'conversation not found or not accessible' USING errcode = '42501';
  END IF;

  IF NOT public.conversation_sending_allowed(p_conversation_id) THEN
    RAISE EXCEPTION 'this conversation is read-only' USING errcode = '55000';
  END IF;

  PERFORM public.assert_conversation_users_not_blocked(p_conversation_id, v_user_id);

  IF public.project_group_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    INSERT INTO public.project_group_messages (
      conversation_id,
      sender_id,
      message_type,
      body
    )
    VALUES (
      p_conversation_id,
      v_user_id,
      'text'::public.conversation_message_type,
      v_body
    )
    RETURNING id INTO v_message_id;

    UPDATE public.project_group_conversations
    SET updated_at = now()
    WHERE id = p_conversation_id;

    RETURN v_message_id;
  END IF;

  IF public.project_conversation_is_accessible(p_conversation_id, v_user_id) THEN
    INSERT INTO public.project_messages (
      conversation_id,
      sender_id,
      message_type,
      body
    )
    VALUES (
      p_conversation_id,
      v_user_id,
      'text'::public.conversation_message_type,
      v_body
    )
    RETURNING id INTO v_message_id;

    UPDATE public.project_conversations
    SET updated_at = now()
    WHERE id = p_conversation_id;

    RETURN v_message_id;
  END IF;

  INSERT INTO public.request_messages (
    conversation_id,
    sender_id,
    message_type,
    body
  )
  VALUES (
    p_conversation_id,
    v_user_id,
    'text'::public.conversation_message_type,
    v_body
  )
  RETURNING id INTO v_message_id;

  RETURN v_message_id;
END;
$$;

-- Admin content report RPCs

CREATE OR REPLACE FUNCTION public.admin_upsert_marketplace_content_report_investigation(
  p_report_id uuid,
  p_assigned_admin_id uuid,
  p_queue_status public.service_problem_investigation_status
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'not authorized' USING errcode = '42501';
  END IF;

  INSERT INTO public.marketplace_content_report_investigations (
    content_report_id,
    assigned_admin_id,
    queue_status,
    updated_at,
    updated_by
  )
  VALUES (
    p_report_id,
    p_assigned_admin_id,
    p_queue_status,
    now(),
    v_actor
  )
  ON CONFLICT (content_report_id) DO UPDATE
  SET
    assigned_admin_id = EXCLUDED.assigned_admin_id,
    queue_status = EXCLUDED.queue_status,
    updated_at = now(),
    updated_by = v_actor;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_content_reports(
  p_query text DEFAULT '',
  p_filter text DEFAULT 'all',
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_total integer;
  v_items jsonb;
  v_actor uuid := auth.uid();
BEGIN
  PERFORM public.admin_require_permission('reports');

  SELECT count(*)::int
  INTO v_total
  FROM public.marketplace_content_reports cr
  INNER JOIN public.profiles reporter ON reporter.id = cr.reported_by
  INNER JOIN public.profiles author ON author.id = cr.subject_author_id
  LEFT JOIN public.marketplace_content_report_investigations inv ON inv.content_report_id = cr.id
  WHERE (
    v_q = ''
    OR cr.id::text ILIKE '%' || v_q || '%'
    OR cr.subject_id::text ILIKE '%' || v_q || '%'
    OR reporter.display_name ILIKE '%' || v_q || '%'
    OR author.display_name ILIKE '%' || v_q || '%'
    OR cr.reason::text ILIKE '%' || v_q || '%'
  )
  AND public.admin_report_filter_matches(
    cr.status::text,
    NULL::timestamptz,
    inv.assigned_admin_id,
    inv.queue_status::text,
    v_actor,
    p_filter
  );

  SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.created_at DESC), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT
      cr.id,
      cr.reason::text AS kind,
      cr.status::text AS status,
      cr.resolution,
      cr.description,
      cr.created_at,
      cr.resolved_at,
      NULL::timestamptz AS respond_by,
      cr.reported_by,
      reporter.display_name AS reporter_name,
      cr.subject_type::text,
      cr.subject_id,
      cr.subject_author_id,
      author.display_name AS subject_author_name,
      CASE
        WHEN cr.subject_type = 'request'::public.marketplace_content_subject_type THEN (
          SELECT r.title FROM public.requests r WHERE r.id = cr.subject_id
        )
        ELSE (
          SELECT pr.title FROM public.projects pr WHERE pr.id = cr.subject_id
        )
      END AS subject_title,
      inv.assigned_admin_id,
      coalesce(inv.queue_status::text, 'triage') AS queue_status,
      public.admin_report_queue_label(
        cr.status::text,
        NULL::timestamptz,
        inv.queue_status::text,
        inv.assigned_admin_id
      ) AS queue_label
    FROM public.marketplace_content_reports cr
    INNER JOIN public.profiles reporter ON reporter.id = cr.reported_by
    INNER JOIN public.profiles author ON author.id = cr.subject_author_id
    LEFT JOIN public.marketplace_content_report_investigations inv ON inv.content_report_id = cr.id
    WHERE (
      v_q = ''
      OR cr.id::text ILIKE '%' || v_q || '%'
      OR cr.subject_id::text ILIKE '%' || v_q || '%'
      OR reporter.display_name ILIKE '%' || v_q || '%'
      OR author.display_name ILIKE '%' || v_q || '%'
      OR cr.reason::text ILIKE '%' || v_q || '%'
    )
    AND public.admin_report_filter_matches(
      cr.status::text,
      NULL::timestamptz,
      inv.assigned_admin_id,
      inv.queue_status::text,
      v_actor,
      p_filter
    )
    ORDER BY cr.created_at DESC
    LIMIT GREATEST(1, LEAST(coalesce(p_limit, 25), 100))
    OFFSET GREATEST(coalesce(p_offset, 0), 0)
  ) t;

  RETURN jsonb_build_object(
    'total', v_total,
    'limit', GREATEST(1, LEAST(coalesce(p_limit, 25), 100)),
    'offset', GREATEST(coalesce(p_offset, 0), 0),
    'items', v_items
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_content_report(p_report_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_report jsonb;
BEGIN
  PERFORM public.admin_require_permission('reports');

  IF p_report_id IS NULL THEN
    RAISE EXCEPTION 'report_id is required' USING errcode = '22023';
  END IF;

  SELECT jsonb_build_object(
    'id', cr.id,
    'reason', cr.reason::text,
    'status', cr.status::text,
    'resolution', cr.resolution,
    'description', cr.description,
    'reported_by', cr.reported_by,
    'subject_type', cr.subject_type::text,
    'subject_id', cr.subject_id,
    'subject_author_id', cr.subject_author_id,
    'created_at', cr.created_at,
    'resolved_at', cr.resolved_at,
    'queue_status', coalesce(inv.queue_status::text, 'triage'),
    'queue_label', public.admin_report_queue_label(
      cr.status::text,
      NULL::timestamptz,
      inv.queue_status::text,
      inv.assigned_admin_id
    ),
    'assigned_admin_id', inv.assigned_admin_id,
    'reporter_name', reporter.display_name,
    'subject_author_name', author.display_name,
    'subject_title', CASE
      WHEN cr.subject_type = 'request'::public.marketplace_content_subject_type THEN (
        SELECT r.title FROM public.requests r WHERE r.id = cr.subject_id
      )
      ELSE (
        SELECT pr.title FROM public.projects pr WHERE pr.id = cr.subject_id
      )
    END
  )
  INTO v_report
  FROM public.marketplace_content_reports cr
  INNER JOIN public.profiles reporter ON reporter.id = cr.reported_by
  INNER JOIN public.profiles author ON author.id = cr.subject_author_id
  LEFT JOIN public.marketplace_content_report_investigations inv ON inv.content_report_id = cr.id
  WHERE cr.id = p_report_id;

  IF v_report IS NULL THEN
    RAISE EXCEPTION 'report not found' USING errcode = 'P0002';
  END IF;

  PERFORM public.admin_record_audit_event(
    'report_view',
    'marketplace_content_report'::public.admin_audit_entity_type,
    p_report_id,
    NULL,
    'content-report-view:' || p_report_id::text || ':' || auth.uid()::text || ':' || to_char(now(), 'YYYYMMDDHH24'),
    jsonb_build_object('includes_evidence', false)
  );

  RETURN jsonb_build_object(
    'report', v_report,
    'notes', coalesce((
      SELECT jsonb_agg(row_to_json(x) ORDER BY x.created_at DESC)
      FROM (
        SELECT n.id, n.body, n.created_at, n.author_admin_id, admin_p.display_name AS author_name
        FROM public.admin_marketplace_content_report_notes n
        LEFT JOIN public.profiles admin_p ON admin_p.id = n.author_admin_id
        WHERE n.content_report_id = p_report_id
        ORDER BY n.created_at DESC
        LIMIT 100
      ) x
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_assign_content_report(
  p_report_id uuid,
  p_admin_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_report public.marketplace_content_reports%rowtype;
BEGIN
  PERFORM public.admin_require_permission('reports');

  SELECT * INTO v_report
  FROM public.marketplace_content_reports cr
  WHERE cr.id = p_report_id;

  IF v_report.id IS NULL THEN
    RAISE EXCEPTION 'report not found' USING errcode = 'P0002';
  END IF;

  IF v_report.status <> 'open'::public.marketplace_content_report_status THEN
    RAISE EXCEPTION 'only open reports can be assigned' USING errcode = '55000';
  END IF;

  IF p_admin_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM public.admin_members am
       WHERE am.user_id = p_admin_id
         AND am.role IN ('super_admin'::public.admin_role, 'support_admin'::public.admin_role)
     ) THEN
    RAISE EXCEPTION 'assignee must be a support administrator' USING errcode = '22023';
  END IF;

  PERFORM public.admin_upsert_marketplace_content_report_investigation(
    p_report_id,
    p_admin_id,
    CASE
      WHEN p_admin_id IS NULL THEN 'triage'::public.service_problem_investigation_status
      ELSE 'under_review'::public.service_problem_investigation_status
    END
  );

  PERFORM public.admin_record_audit_event(
    'report_assign',
    'marketplace_content_report'::public.admin_audit_entity_type,
    p_report_id,
    NULL,
    'content-report-assign:' || p_report_id::text || ':' || coalesce(p_admin_id::text, 'none') || ':' || auth.uid()::text,
    jsonb_build_object('assigned_admin_id', p_admin_id)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_content_report_investigation(
  p_report_id uuid,
  p_queue_status public.service_problem_investigation_status,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_report public.marketplace_content_reports%rowtype;
  v_assignee uuid;
BEGIN
  PERFORM public.admin_require_permission('reports');

  SELECT * INTO v_report
  FROM public.marketplace_content_reports cr
  WHERE cr.id = p_report_id;

  IF v_report.id IS NULL THEN
    RAISE EXCEPTION 'report not found' USING errcode = 'P0002';
  END IF;

  IF v_report.status <> 'open'::public.marketplace_content_report_status THEN
    RAISE EXCEPTION 'only open reports can be updated' USING errcode = '55000';
  END IF;

  IF p_queue_status = 'escalated'::public.service_problem_investigation_status
     AND (p_reason IS NULL OR char_length(btrim(p_reason)) < 10) THEN
    RAISE EXCEPTION 'escalation requires a reason of at least 10 characters' USING errcode = '22023';
  END IF;

  SELECT inv.assigned_admin_id
  INTO v_assignee
  FROM public.marketplace_content_report_investigations inv
  WHERE inv.content_report_id = p_report_id;

  PERFORM public.admin_upsert_marketplace_content_report_investigation(
    p_report_id,
    v_assignee,
    p_queue_status
  );

  PERFORM public.admin_record_audit_event(
    'report_investigation_status',
    'marketplace_content_report'::public.admin_audit_entity_type,
    p_report_id,
    CASE WHEN p_reason IS NULL THEN NULL ELSE btrim(p_reason) END,
    'content-report-status:' || p_report_id::text || ':' || p_queue_status::text || ':' || auth.uid()::text || ':' || floor(extract(epoch from now()))::text,
    jsonb_build_object('queue_status', p_queue_status::text)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_add_content_report_note(
  p_report_id uuid,
  p_body text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  PERFORM public.admin_require_permission('reports');

  IF p_body IS NULL OR char_length(btrim(p_body)) < 3 THEN
    RAISE EXCEPTION 'note must be at least 3 characters' USING errcode = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.marketplace_content_reports cr WHERE cr.id = p_report_id
  ) THEN
    RAISE EXCEPTION 'report not found' USING errcode = 'P0002';
  END IF;

  INSERT INTO public.admin_marketplace_content_report_notes (
    content_report_id,
    author_admin_id,
    body
  )
  VALUES (p_report_id, v_actor, btrim(p_body));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_resolve_content_report(
  p_report_id uuid,
  p_outcome text,
  p_admin_note text,
  p_idempotency_key text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_report public.marketplace_content_reports%rowtype;
BEGIN
  PERFORM public.admin_require_permission('reports');

  IF p_admin_note IS NULL OR char_length(btrim(p_admin_note)) < 10 THEN
    RAISE EXCEPTION 'findings note must be at least 10 characters' USING errcode = '22023';
  END IF;

  SELECT * INTO v_report
  FROM public.marketplace_content_reports cr
  WHERE cr.id = p_report_id
  FOR UPDATE;

  IF v_report.id IS NULL THEN
    RAISE EXCEPTION 'report not found' USING errcode = 'P0002';
  END IF;

  IF v_report.status = 'resolved'::public.marketplace_content_report_status THEN
    RETURN;
  END IF;

  UPDATE public.marketplace_content_reports cr
  SET
    status = 'resolved'::public.marketplace_content_report_status,
    resolution = coalesce(nullif(btrim(p_outcome), ''), 'resolved'),
    resolved_at = now()
  WHERE cr.id = p_report_id;

  PERFORM public.admin_record_audit_event(
    'report_resolve',
    'marketplace_content_report'::public.admin_audit_entity_type,
    p_report_id,
    btrim(p_admin_note),
    'content-report-resolve:' || p_idempotency_key,
    jsonb_build_object('outcome', p_outcome)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.users_block_each_other(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.users_block_each_other(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.report_marketplace_content(
  public.marketplace_content_subject_type, uuid, public.marketplace_content_report_reason, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_marketplace_content(
  public.marketplace_content_subject_type, uuid, public.marketplace_content_report_reason, text
) TO authenticated;

REVOKE ALL ON FUNCTION public.block_user(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.block_user(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.unblock_user(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unblock_user(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.list_my_blocked_users() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_my_blocked_users() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_list_content_reports(text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_content_reports(text, text, integer, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_get_content_report(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_content_report(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_assign_content_report(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_assign_content_report(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_update_content_report_investigation(
  uuid, public.service_problem_investigation_status, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_content_report_investigation(
  uuid, public.service_problem_investigation_status, text
) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_add_content_report_note(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_add_content_report_note(uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.admin_resolve_content_report(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_resolve_content_report(uuid, text, text, text) TO authenticated, service_role;