-- Optional ≤10s post video for requests and projects (photo + video independent).

ALTER TABLE public.requests
  ADD COLUMN IF NOT EXISTS video_path text,
  ADD COLUMN IF NOT EXISTS video_poster_path text,
  ADD COLUMN IF NOT EXISTS video_duration_ms integer;

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS video_path text,
  ADD COLUMN IF NOT EXISTS video_poster_path text,
  ADD COLUMN IF NOT EXISTS video_duration_ms integer;

ALTER TABLE public.requests DROP CONSTRAINT IF EXISTS requests_video_consistency;
ALTER TABLE public.requests ADD CONSTRAINT requests_video_consistency CHECK (
  (video_path IS NULL AND video_poster_path IS NULL AND video_duration_ms IS NULL)
  OR (
    video_path IS NOT NULL
    AND video_duration_ms IS NOT NULL
    AND video_duration_ms BETWEEN 1 AND 10000
    AND split_part(video_path, '/', 1) = requester_id::text
    AND split_part(video_path, '/', 2) = 'drafts'
  )
);

ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_video_consistency;
ALTER TABLE public.projects ADD CONSTRAINT projects_video_consistency CHECK (
  (video_path IS NULL AND video_poster_path IS NULL AND video_duration_ms IS NULL)
  OR (
    video_path IS NOT NULL
    AND video_duration_ms IS NOT NULL
    AND video_duration_ms BETWEEN 1 AND 10000
    AND split_part(video_path, '/', 1) = creator_id::text
    AND split_part(video_path, '/', 2) = 'drafts'
  )
);

CREATE OR REPLACE FUNCTION public.assert_request_media_draft_path(
  p_user_id uuid,
  p_path text
) RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $$
BEGIN
  IF p_path IS NULL THEN
    RETURN;
  END IF;
  IF split_part(p_path, '/', 1) <> p_user_id::text
     OR split_part(p_path, '/', 2) <> 'drafts' THEN
    RAISE EXCEPTION 'invalid attachment path' USING errcode = '22023';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_post_video_input(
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

  PERFORM public.assert_request_media_draft_path(p_user_id, p_video_path);

  IF p_video_duration_ms IS NULL
     OR p_video_duration_ms < 1
     OR p_video_duration_ms > 10000 THEN
    RAISE EXCEPTION 'video must be between 1ms and 10 seconds' USING errcode = '22023';
  END IF;

  IF p_video_poster_path IS NOT NULL AND btrim(p_video_poster_path) <> '' THEN
    PERFORM public.assert_request_media_draft_path(p_user_id, p_video_poster_path);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_listing_media_paths_match(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.requests r
    WHERE r.attachment_path = p_name
       OR r.video_path = p_name
       OR r.video_poster_path = p_name
  )
  OR EXISTS (
    SELECT 1 FROM public.projects pr
    WHERE pr.attachment_path = p_name
       OR pr.video_path = p_name
       OR pr.video_poster_path = p_name
  );
$$;

CREATE OR REPLACE FUNCTION public.request_media_visible_to_party(
  p_user_id uuid,
  p_name text
) RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.service_problems sp
    JOIN public.requests r ON r.id = sp.request_id
    WHERE p_name = ANY (sp.evidence_paths)
      AND (r.requester_id = p_user_id OR r.selected_user_id = p_user_id)
  )
  OR EXISTS (
    SELECT 1
    FROM public.requests r
    WHERE (r.attachment_path = p_name OR r.video_path = p_name OR r.video_poster_path = p_name)
      AND (
        r.requester_id = p_user_id
        OR r.selected_user_id = p_user_id
        OR EXISTS (
          SELECT 1
          FROM public.request_responses rr
          WHERE rr.request_id = r.id
            AND rr.responder_id = p_user_id
        )
        OR (
          r.status = 'posted'
          AND r.expires_at > now()
          AND r.requester_id <> p_user_id
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.project_media_visible_to_party(
  p_user_id uuid,
  p_name text
) RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.projects pr
    WHERE (pr.attachment_path = p_name OR pr.video_path = p_name OR pr.video_poster_path = p_name)
      AND (
        pr.creator_id = p_user_id
        OR EXISTS (
          SELECT 1
          FROM public.project_contributions pc
          WHERE pc.project_id = pr.id AND pc.contributor_id = p_user_id
        )
        OR EXISTS (
          SELECT 1
          FROM public.project_assignments a
          WHERE a.project_id = pr.id AND a.worker_id = p_user_id
        )
        OR (
          pr.status = 'live'::public.project_status
          AND (
            pr.funding_visibility = 'public'::public.project_funding_visibility
            OR EXISTS (
              SELECT 1
              FROM public.project_contributor_invitations inv
              WHERE inv.project_id = pr.id AND inv.invitee_id = p_user_id
            )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.guest_can_read_marketplace_media(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.requests r
    WHERE (r.attachment_path = p_name OR r.video_path = p_name OR r.video_poster_path = p_name)
      AND r.status = 'posted'::public.request_status
      AND r.expires_at > now()
      AND r.offered_amount IS NOT NULL
      AND r.offered_amount > 0
      AND r.payment_status IN (
        'not_required'::public.payment_status,
        'locked'::public.payment_status
      )
  )
  OR EXISTS (
    SELECT 1
    FROM public.projects pr
    WHERE (pr.attachment_path = p_name OR pr.video_path = p_name OR pr.video_poster_path = p_name)
      AND pr.status = 'live'::public.project_status
      AND pr.funding_visibility = 'public'::public.project_funding_visibility
      AND pr.funding_status IN (
        'open'::public.project_funding_status,
        'target_met'::public.project_funding_status,
        'fully_funded'::public.project_funding_status
      )
  );
$$;

DROP VIEW IF EXISTS public.my_requests;

CREATE VIEW public.my_requests WITH (security_invoker = on) AS
 SELECT
    r.id AS request_id,
    r.title,
    r.description,
    r.scheduled_for,
    r.offered_amount,
    r.agreed_provider_amount,
    r.currency,
    r.payment_status,
    r.location_label,
    extensions.st_y((r.location)::extensions.geometry) AS latitude,
    extensions.st_x((r.location)::extensions.geometry) AS longitude,
        CASE
            WHEN ((r.status = 'posted'::public.request_status) AND (r.expires_at <= now())) THEN 'expired'::public.request_status
            ELSE r.status
        END AS status,
    r.selected_user_id,
    r.source_request_id,
    r.attachment_path,
    r.video_path,
    r.video_poster_path,
    r.video_duration_ms,
    public.request_tag_slugs(r.id) AS tag_slugs,
    ( SELECT (count(*))::integer AS count
           FROM public.request_responses rr
          WHERE ((rr.request_id = r.id) AND (rr.status = 'pending'::public.response_status))) AS pending_response_count,
    r.first_response_at,
    public.request_allows_requester_edit(r.status, r.expires_at, r.accepted_at, r.id) AS is_editable,
    (EXISTS ( SELECT 1
           FROM public.ratings g
          WHERE ((g.request_id = r.id) AND (g.rater_id = ( SELECT auth.uid() AS uid))))) AS is_rated,
    r.created_at,
    r.updated_at,
    r.submitted_at,
    r.expires_at,
    r.accepted_at,
    r.started_at,
    r.completed_at,
    r.cancelled_at,
    my_rating.stars AS my_rating_stars,
    my_rating.comment AS my_rating_comment
   FROM public.requests r
   LEFT JOIN public.ratings my_rating
     ON my_rating.request_id = r.id
    AND my_rating.rater_id = r.requester_id
  WHERE (r.requester_id = ( SELECT auth.uid() AS uid));

GRANT ALL ON TABLE public.my_requests TO anon;
GRANT ALL ON TABLE public.my_requests TO authenticated;
GRANT ALL ON TABLE public.my_requests TO service_role;



DROP FUNCTION IF EXISTS public.create_request(
  text,
  text,
  double precision,
  double precision,
  text,
  timestamp with time zone,
  numeric,
  uuid,
  text,
  uuid[],
  public.payment_structure,
  jsonb,
  timestamp with time zone
);

CREATE OR REPLACE FUNCTION public.create_request(
  p_title text,
  p_description text,
  p_latitude double precision,
  p_longitude double precision,
  p_location_label text,
  p_scheduled_for timestamp with time zone DEFAULT NULL,
  p_offered_amount numeric DEFAULT NULL,
  p_source_request_id uuid DEFAULT NULL,
  p_attachment_path text DEFAULT NULL,
  p_tag_ids uuid[] DEFAULT '{}'::uuid[],
  p_payment_structure public.payment_structure DEFAULT 'single',
  p_milestones jsonb DEFAULT NULL,
  p_expires_at timestamp with time zone DEFAULT NULL,
  p_video_path text DEFAULT NULL,
  p_video_poster_path text DEFAULT NULL,
  p_video_duration_ms integer DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_location extensions.geography := public.assert_coordinates(p_latitude, p_longitude);
  v_description text := nullif(btrim(p_description), '');
  v_request_id uuid;
  v_source public.requests%rowtype;
  v_proposal_id uuid;
  v_expires_at timestamptz;
BEGIN
  IF char_length(btrim(p_title)) < 3 OR char_length(btrim(p_title)) > 120 THEN
    RAISE EXCEPTION 'title must be between 3 and 120 characters' USING errcode = '22023';
  END IF;

  IF v_description IS NOT NULL
     AND (char_length(v_description) < 1 OR char_length(v_description) > 1000) THEN
    RAISE EXCEPTION 'description must be between 1 and 1000 characters' USING errcode = '22023';
  END IF;

  IF p_offered_amount IS NULL OR p_offered_amount <= 0 THEN
    RAISE EXCEPTION 'offer amount must be greater than zero' USING errcode = '22023';
  END IF;

  IF p_payment_structure = 'milestone'::public.payment_structure THEN
    IF p_milestones IS NULL THEN
      RAISE EXCEPTION 'milestone requests require milestones' USING errcode = '22023';
    END IF;
    IF NOT public.milestone_items_sum_matches_total(p_milestones, p_offered_amount) THEN
      RAISE EXCEPTION 'milestone amounts must equal the offer total' USING errcode = '22023';
    END IF;
  ELSIF p_milestones IS NOT NULL THEN
    RAISE EXCEPTION 'milestones are only allowed for milestone payment structure' USING errcode = '22023';
  END IF;

  IF p_scheduled_for IS NOT NULL AND p_scheduled_for < now() - interval '5 minutes' THEN
    RAISE EXCEPTION 'scheduled time is in the past' USING errcode = '22023';
  END IF;

  IF p_scheduled_for IS NOT NULL AND p_scheduled_for > now() + interval '30 days' THEN
    RAISE EXCEPTION 'scheduled time is too far in the future' USING errcode = '22023';
  END IF;

  v_expires_at := coalesce(p_expires_at, public.request_expires_at(p_scheduled_for));

  IF v_expires_at IS NULL OR v_expires_at <= now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'response deadline must be at least 5 minutes in the future' USING errcode = '22023';
  END IF;

  IF v_expires_at > now() + interval '30 days' THEN
    RAISE EXCEPTION 'response deadline is too far in the future' USING errcode = '22023';
  END IF;

  IF p_attachment_path IS NOT NULL THEN
    PERFORM public.assert_request_media_draft_path(v_user_id, p_attachment_path);
  END IF;

  PERFORM public.assert_post_video_input(
    v_user_id,
    p_video_path,
    p_video_poster_path,
    p_video_duration_ms
  );

  IF p_source_request_id IS NOT NULL THEN
    SELECT * INTO v_source
    FROM public.requests
    WHERE id = p_source_request_id AND requester_id = v_user_id;

    IF v_source.id IS NULL THEN
      RAISE EXCEPTION 'source request not found' USING errcode = 'P0002';
    END IF;

    IF NOT (
      v_source.status = 'completed'
      OR v_source.status = 'expired'
    ) THEN
      RAISE EXCEPTION 'only expired or completed requests can be reused' USING errcode = '55000';
    END IF;
  END IF;

  IF (
    SELECT count(*) FROM public.requests
    WHERE requester_id = v_user_id
      AND (
        status IN ('accepted', 'in_progress', 'completion_pending')
        OR (status = 'posted' AND expires_at > now())
      )
  ) >= 5 THEN
    RAISE EXCEPTION 'you already have 5 open requests' USING errcode = '55000';
  END IF;

  PERFORM public.ensure_wallet_account(v_user_id);

  INSERT INTO public.requests (
    requester_id,
    title,
    description,
    scheduled_for,
    offered_amount,
    payment_status,
    payment_structure,
    location,
    location_label,
    status,
    submitted_at,
    expires_at,
    source_request_id,
    attachment_path,
    video_path,
    video_poster_path,
    video_duration_ms
  )
  VALUES (
    v_user_id,
    btrim(p_title),
    v_description,
    p_scheduled_for,
    p_offered_amount,
    'not_required'::public.payment_status,
    p_payment_structure,
    v_location,
    btrim(p_location_label),
    'posted',
    now(),
    v_expires_at,
    p_source_request_id,
    p_attachment_path,
    p_video_path,
    p_video_poster_path,
    p_video_duration_ms
  )
  RETURNING id INTO v_request_id;

  PERFORM public.attach_tags_to_request(v_request_id, p_tag_ids);

  IF p_payment_structure = 'milestone'::public.payment_structure THEN
    INSERT INTO public.request_milestone_proposals (request_id, response_id, status)
    VALUES (v_request_id, NULL, 'draft'::public.milestone_proposal_status)
    RETURNING id INTO v_proposal_id;

    PERFORM public.replace_milestone_proposal_items(v_proposal_id, p_milestones);
  END IF;

  PERFORM public.notify_tag_interest_subscribers(v_request_id);

  RETURN v_request_id;
END;
$$;

DROP FUNCTION IF EXISTS public.update_request(
  uuid,
  text,
  text,
  double precision,
  double precision,
  text,
  timestamp with time zone,
  numeric,
  text,
  uuid[]
);

CREATE OR REPLACE FUNCTION public.update_request(
  p_request_id uuid,
  p_title text,
  p_description text,
  p_latitude double precision,
  p_longitude double precision,
  p_location_label text,
  p_scheduled_for timestamp with time zone DEFAULT NULL,
  p_offered_amount numeric DEFAULT NULL,
  p_attachment_path text DEFAULT NULL,
  p_tag_ids uuid[] DEFAULT '{}'::uuid[],
  p_video_path text DEFAULT NULL,
  p_video_poster_path text DEFAULT NULL,
  p_video_duration_ms integer DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_description text := nullif(btrim(p_description), '');
  v_request public.requests%rowtype;
  v_rows integer;
  v_new_expires_at timestamptz;
BEGIN
  IF char_length(btrim(p_title)) < 3 OR char_length(btrim(p_title)) > 120 THEN
    RAISE EXCEPTION 'title must be between 3 and 120 characters' USING errcode = '22023';
  END IF;

  IF v_description IS NOT NULL
     AND (char_length(v_description) < 1 OR char_length(v_description) > 1000) THEN
    RAISE EXCEPTION 'description must be between 1 and 1000 characters' USING errcode = '22023';
  END IF;

  IF p_offered_amount IS NULL OR p_offered_amount <= 0 THEN
    RAISE EXCEPTION 'offer amount must be greater than zero' USING errcode = '22023';
  END IF;

  IF p_scheduled_for IS NOT NULL AND p_scheduled_for < now() - interval '5 minutes' THEN
    RAISE EXCEPTION 'scheduled time is in the past' USING errcode = '22023';
  END IF;

  IF p_scheduled_for IS NOT NULL AND p_scheduled_for > now() + interval '30 days' THEN
    RAISE EXCEPTION 'scheduled time is too far in the future' USING errcode = '22023';
  END IF;

  IF p_attachment_path IS NOT NULL AND btrim(p_attachment_path) <> '' THEN
    PERFORM public.assert_request_media_draft_path(v_user_id, p_attachment_path);
  END IF;

  IF p_video_path IS NOT NULL AND btrim(p_video_path) <> '' THEN
    PERFORM public.assert_post_video_input(
      v_user_id,
      p_video_path,
      p_video_poster_path,
      p_video_duration_ms
    );
  ELSIF p_video_path IS NOT NULL AND btrim(p_video_path) = '' THEN
    -- clearing video
    NULL;
  ELSIF p_video_poster_path IS NOT NULL OR p_video_duration_ms IS NOT NULL THEN
    RAISE EXCEPTION 'video metadata requires a video path' USING errcode = '22023';
  END IF;

  SELECT * INTO v_request
  FROM public.requests r
  WHERE r.id = p_request_id
    AND r.requester_id = v_user_id
  FOR UPDATE;

  IF v_request.id IS NULL THEN
    RAISE EXCEPTION 'request not found' USING errcode = 'P0002';
  END IF;

  IF NOT public.request_allows_requester_edit(
    v_request.status,
    v_request.expires_at,
    v_request.accepted_at,
    p_request_id
  ) THEN
    RAISE EXCEPTION 'this request can no longer be edited' USING errcode = '55000';
  END IF;

  IF p_scheduled_for IS NOT DISTINCT FROM v_request.scheduled_for THEN
    v_new_expires_at := v_request.expires_at;
  ELSE
    v_new_expires_at := public.request_expires_at(p_scheduled_for);
  END IF;

  UPDATE public.requests
  SET title = btrim(p_title),
      description = v_description,
      scheduled_for = p_scheduled_for,
      offered_amount = p_offered_amount,
      attachment_path = CASE
        WHEN p_attachment_path IS NOT NULL AND btrim(p_attachment_path) = '' THEN NULL
        ELSE COALESCE(p_attachment_path, attachment_path)
      END,

      video_path = CASE
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) = '' THEN NULL
        ELSE COALESCE(p_video_path, video_path)
      END,
      video_poster_path = CASE
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) = '' THEN NULL
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) <> '' THEN COALESCE(p_video_poster_path, video_poster_path)
        WHEN p_video_path IS NULL THEN video_poster_path
        ELSE video_poster_path
      END,
      video_duration_ms = CASE
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) = '' THEN NULL
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) <> '' THEN COALESCE(p_video_duration_ms, video_duration_ms)
        ELSE video_duration_ms
      END,
      expires_at = v_new_expires_at,
      updated_at = now()
  WHERE id = p_request_id
    AND requester_id = v_user_id
    AND accepted_at IS NULL
    AND status IN (
      'posted'::public.request_status,
      'searching'::public.request_status
    )
    AND expires_at > now()
    AND NOT EXISTS (
      SELECT 1
      FROM public.request_responses rr
      WHERE rr.request_id = p_request_id
        AND rr.status = 'pending'::public.response_status
    );

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'this request can no longer be edited' USING errcode = '55000';
  END IF;

  IF v_new_expires_at IS DISTINCT FROM v_request.expires_at THEN
    UPDATE public.request_responses rr
    SET expires_at = v_new_expires_at
    WHERE rr.request_id = p_request_id
      AND rr.status = 'pending'::public.response_status;
  END IF;

  DELETE FROM public.request_tags WHERE request_id = p_request_id;
  PERFORM public.attach_tags_to_request(p_request_id, p_tag_ids);
END;
$$;

DROP FUNCTION IF EXISTS public.create_project(
  text,
  text,
  text,
  uuid[],
  public.project_funding_visibility,
  numeric,
  numeric,
  numeric,
  date,
  time,
  text,
  double precision,
  double precision,
  text
);

CREATE OR REPLACE FUNCTION public.create_project(
  p_title text,
  p_description text DEFAULT NULL,
  p_attachment_path text DEFAULT NULL,
  p_video_path text DEFAULT NULL,
  p_video_poster_path text DEFAULT NULL,
  p_video_duration_ms integer DEFAULT NULL,
  p_tag_ids uuid[] DEFAULT '{}'::uuid[],
  p_funding_visibility public.project_funding_visibility DEFAULT 'invite_only'::public.project_funding_visibility,
  p_budget_total_major numeric DEFAULT NULL,
  p_min_funding_target_major numeric DEFAULT NULL,
  p_min_contribution_major numeric DEFAULT NULL,
  p_funding_deadline_local_date date DEFAULT NULL,
  p_funding_deadline_local_time time DEFAULT NULL,
  p_funding_timezone text DEFAULT 'Africa/Lagos',
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_location_label text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_project_id uuid;
  v_budget bigint;
  v_min_target bigint;
  v_min_contribution bigint;
  v_deadline timestamptz;
  v_location extensions.geography;
  v_location_label text;
BEGIN
  PERFORM public.assert_premium_project_creation_entitlement(v_user_id);

  IF p_latitude IS NULL OR p_longitude IS NULL THEN
    RAISE EXCEPTION 'project location coordinates are required' USING errcode = '22023';
  END IF;

  v_location_label := nullif(btrim(p_location_label), '');
  IF v_location_label IS NULL THEN
    RAISE EXCEPTION 'project location label is required' USING errcode = '22023';
  END IF;

  v_location := public.assert_coordinates(p_latitude, p_longitude);

  v_budget := public.ngn_major_to_kobo(p_budget_total_major);
  v_min_target := public.ngn_major_to_kobo(p_min_funding_target_major);
  v_min_contribution := public.ngn_major_to_kobo(p_min_contribution_major);
  PERFORM public.validate_project_budget_kobo(v_budget, v_min_target, v_min_contribution);

  IF p_funding_deadline_local_date IS NULL THEN
    RAISE EXCEPTION 'funding deadline date is required' USING errcode = '22023';
  END IF;

  v_deadline := public.project_funding_deadline_at(
    p_funding_deadline_local_date,
    p_funding_timezone,
    p_funding_deadline_local_time
  );

  IF v_deadline <= now() THEN
    RAISE EXCEPTION 'funding deadline must be in the future' USING errcode = '55000';
  END IF;

  IF v_deadline > now() + public.project_funding_period_interval() THEN
    RAISE EXCEPTION 'funding deadline exceeds the maximum period' USING errcode = '55000';
  END IF;

  IF v_deadline < now() + public.project_funding_min_period_interval() THEN
    RAISE EXCEPTION 'funding deadline is below the minimum period' USING errcode = '55000';
  END IF;

  PERFORM public.assert_post_video_input(v_user_id, p_video_path, p_video_poster_path, p_video_duration_ms);

  IF (
    SELECT count(*) FROM public.projects
    WHERE creator_id = v_user_id
      AND status IN (
        'draft'::public.project_status,
        'live'::public.project_status
      )
  ) >= 5 THEN
    RAISE EXCEPTION 'you already have 5 open projects' USING errcode = '55000';
  END IF;

  INSERT INTO public.projects (
    creator_id,
    title,
    description,
    attachment_path,
    video_path,
    video_poster_path,
    video_duration_ms,
    funding_visibility,
    budget_total_kobo,
    min_funding_target_kobo,
    min_contribution_kobo,
    funding_deadline_at,
    funding_timezone,
    location,
    location_label,
    status,
    funding_status,
    funding_opened_at
  )
  VALUES (
    v_user_id,
    btrim(p_title),
    nullif(btrim(p_description), ''),
    p_attachment_path,
    p_video_path,
    p_video_poster_path,
    p_video_duration_ms,
    p_funding_visibility,
    v_budget,
    v_min_target,
    v_min_contribution,
    v_deadline,
    p_funding_timezone,
    v_location,
    v_location_label,
    'live'::public.project_status,
    'open'::public.project_funding_status,
    now()
  )
  RETURNING id INTO v_project_id;

  INSERT INTO public.project_funding_pools (project_id) VALUES (v_project_id);

  PERFORM public.snapshot_project_tags(v_project_id, p_tag_ids);

  RETURN v_project_id;
END;
$$;

DROP FUNCTION IF EXISTS public.update_project(
  uuid,
  text,
  text,
  text,
  uuid[],
  public.project_funding_visibility,
  numeric,
  numeric,
  numeric,
  date,
  time,
  text,
  double precision,
  double precision,
  text
);

CREATE OR REPLACE FUNCTION public.update_project(
  p_project_id uuid,
  p_title text,
  p_description text DEFAULT NULL,
  p_attachment_path text DEFAULT NULL,
  p_video_path text DEFAULT NULL,
  p_video_poster_path text DEFAULT NULL,
  p_video_duration_ms integer DEFAULT NULL,
  p_tag_ids uuid[] DEFAULT '{}'::uuid[],
  p_funding_visibility public.project_funding_visibility DEFAULT 'invite_only'::public.project_funding_visibility,
  p_budget_total_major numeric DEFAULT NULL,
  p_min_funding_target_major numeric DEFAULT NULL,
  p_min_contribution_major numeric DEFAULT NULL,
  p_funding_deadline_local_date date DEFAULT NULL,
  p_funding_deadline_local_time time DEFAULT NULL,
  p_funding_timezone text DEFAULT 'Africa/Lagos',
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_location_label text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_project public.projects%rowtype;
  v_budget bigint;
  v_min_target bigint;
  v_min_contribution bigint;
  v_deadline timestamptz;
  v_location extensions.geography;
  v_location_label text;
  v_rows integer;
BEGIN
  IF char_length(btrim(p_title)) < 3 OR char_length(btrim(p_title)) > 120 THEN
    RAISE EXCEPTION 'title must be between 3 and 120 characters' USING errcode = '22023';
  END IF;

  IF p_latitude IS NULL OR p_longitude IS NULL THEN
    RAISE EXCEPTION 'project location coordinates are required' USING errcode = '22023';
  END IF;

  v_location_label := nullif(btrim(p_location_label), '');
  IF v_location_label IS NULL THEN
    RAISE EXCEPTION 'project location label is required' USING errcode = '22023';
  END IF;

  v_location := public.assert_coordinates(p_latitude, p_longitude);

  v_budget := public.ngn_major_to_kobo(p_budget_total_major);
  v_min_target := public.ngn_major_to_kobo(p_min_funding_target_major);
  v_min_contribution := public.ngn_major_to_kobo(p_min_contribution_major);
  PERFORM public.validate_project_budget_kobo(v_budget, v_min_target, v_min_contribution);

  IF p_funding_deadline_local_date IS NULL THEN
    RAISE EXCEPTION 'funding deadline date is required' USING errcode = '22023';
  END IF;

  v_deadline := public.project_funding_deadline_at(
    p_funding_deadline_local_date,
    p_funding_timezone,
    p_funding_deadline_local_time
  );

  IF v_deadline <= now() THEN
    RAISE EXCEPTION 'funding deadline must be in the future' USING errcode = '55000';
  END IF;

  IF v_deadline > now() + public.project_funding_period_interval() THEN
    RAISE EXCEPTION 'funding deadline exceeds the maximum period' USING errcode = '55000';
  END IF;

  IF v_deadline < now() + public.project_funding_min_period_interval() THEN
    RAISE EXCEPTION 'funding deadline is below the minimum period' USING errcode = '55000';
  END IF;

  IF p_attachment_path IS NOT NULL AND btrim(p_attachment_path) <> '' THEN
    PERFORM public.assert_request_media_draft_path(v_user_id, p_attachment_path);
  END IF;

  IF p_video_path IS NOT NULL AND btrim(p_video_path) <> '' THEN
    PERFORM public.assert_post_video_input(
      v_user_id,
      p_video_path,
      p_video_poster_path,
      p_video_duration_ms
    );
  ELSIF p_video_path IS NOT NULL AND btrim(p_video_path) = '' THEN
    NULL;
  ELSIF p_video_poster_path IS NOT NULL OR p_video_duration_ms IS NOT NULL THEN
    RAISE EXCEPTION 'video metadata requires a video path' USING errcode = '22023';
  END IF;

  SELECT * INTO v_project
  FROM public.projects p
  WHERE p.id = p_project_id
    AND p.creator_id = v_user_id
  FOR UPDATE;

  IF v_project.id IS NULL THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;

  IF NOT public.project_allows_creator_edit(
    v_project.status,
    v_project.funding_status,
    v_project.funding_deadline_at,
    p_project_id
  ) THEN
    RAISE EXCEPTION 'this project can no longer be edited' USING errcode = '55000';
  END IF;

  UPDATE public.projects
  SET title = btrim(p_title),
      description = nullif(btrim(p_description), ''),
      attachment_path = CASE
        WHEN p_attachment_path IS NOT NULL AND btrim(p_attachment_path) = '' THEN NULL
        ELSE coalesce(p_attachment_path, attachment_path)
      END,

      video_path = CASE
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) = '' THEN NULL
        ELSE coalesce(p_video_path, video_path)
      END,
      video_poster_path = CASE
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) = '' THEN NULL
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) <> '' THEN coalesce(p_video_poster_path, video_poster_path)
        WHEN p_video_path IS NULL THEN video_poster_path
        ELSE video_poster_path
      END,
      video_duration_ms = CASE
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) = '' THEN NULL
        WHEN p_video_path IS NOT NULL AND btrim(p_video_path) <> '' THEN coalesce(p_video_duration_ms, video_duration_ms)
        ELSE video_duration_ms
      END,
      funding_visibility = p_funding_visibility,
      budget_total_kobo = v_budget,
      min_funding_target_kobo = v_min_target,
      min_contribution_kobo = v_min_contribution,
      funding_deadline_at = v_deadline,
      funding_timezone = p_funding_timezone,
      location = v_location,
      location_label = v_location_label,
      updated_at = now()
  WHERE id = p_project_id
    AND creator_id = v_user_id
    AND status = 'live'::public.project_status
    AND funding_status = 'open'::public.project_funding_status
    AND funding_deadline_at > now()
    AND NOT EXISTS (
      SELECT 1
      FROM public.project_assignments a
      WHERE a.project_id = p_project_id
        AND a.status <> 'cancelled'::public.project_assignment_status
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.project_contributions pc
      WHERE pc.project_id = p_project_id
    );

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'this project can no longer be edited' USING errcode = '55000';
  END IF;

  PERFORM public.snapshot_project_tags(p_project_id, p_tag_ids);
END;
$$;

DROP FUNCTION IF EXISTS public.get_project(uuid);

CREATE OR REPLACE FUNCTION public.get_project(p_project_id uuid)
RETURNS TABLE(
  project_id uuid,
  creator_id uuid,
  creator_display_name text,
  creator_avatar_path text,
  creator_bio text,
  creator_rating_average numeric,
  creator_rating_count integer,
  creator_completion_percent integer,
  creator_identity_verified boolean,
  title text,
  description text,
  attachment_path text,
  video_path text,
  video_poster_path text,
  video_duration_ms integer,
  project_visibility public.project_visibility,
  funding_visibility public.project_funding_visibility,
  budget_total_kobo bigint,
  min_funding_target_kobo bigint,
  min_contribution_kobo bigint,
  funding_deadline_at timestamptz,
  funding_timezone text,
  funding_opened_at timestamptz,
  status public.project_status,
  funding_status public.project_funding_status,
  min_target_reached_at timestamptz,
  fully_funded_at timestamptz,
  funding_unsuccessful_at timestamptz,
  contributed_total_kobo bigint,
  committed_compensation_kobo bigint,
  pool_reserved_total_kobo bigint,
  paid_out_total_kobo bigint,
  reserved_total_kobo bigint,
  available_total_kobo bigint,
  viewer_is_creator boolean,
  viewer_is_contributor boolean,
  viewer_may_view_assignments boolean,
  viewer_may_contribute boolean,
  viewer_may_view_budget_breakdown boolean,
  tag_slugs text[],
  location_label text,
  group_chat_conversation_id uuid,
  group_chat_unread_count integer,
  response_count integer,
  is_editable boolean,
  latitude double precision,
  longitude double precision
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_group_id uuid;
BEGIN
  PERFORM public.assert_may_view_project(p_project_id, v_user_id);
  PERFORM public.evaluate_project_funding_status(p_project_id);

  v_group_id := public.project_group_conversation_for_project(p_project_id, v_user_id);

  RETURN QUERY
  WITH base AS (
    SELECT
      p.id AS project_id,
      p.creator_id,
      p.creator_id = v_user_id AS is_creator,
      EXISTS (
        SELECT 1
        FROM public.project_contributions pc
        WHERE pc.project_id = p.id AND pc.contributor_id = v_user_id
      ) AS is_contributor,
      prof.display_name AS creator_display_name,
      prof.avatar_path AS creator_avatar_path,
      prof.bio AS creator_bio,
      prof.rating_average AS creator_rating_average,
      prof.rating_count AS creator_rating_count,
      public.requester_completion_percent(p.creator_id) AS creator_completion_percent,
      public.user_marketplace_identity_verified(prof.id) AS creator_identity_verified,
      p.title,
      p.description,
      p.attachment_path,
      p.video_path,
      p.video_poster_path,
      p.video_duration_ms,
      p.project_visibility,
      p.funding_visibility,
      p.budget_total_kobo,
      p.min_funding_target_kobo,
      p.min_contribution_kobo,
      p.funding_deadline_at,
      p.funding_timezone,
      p.funding_opened_at,
      p.status,
      p.funding_status,
      p.min_target_reached_at,
      p.fully_funded_at,
      p.funding_unsuccessful_at,
      pool.contributed_total_kobo,
      pool.committed_compensation_kobo,
      pool.reserved_total_kobo AS pool_reserved,
      p.location,
      p.location_label
    FROM public.projects p
    JOIN public.project_funding_pools pool ON pool.project_id = p.id
    JOIN public.profiles prof ON prof.id = p.creator_id
    WHERE p.id = p_project_id
  )
  SELECT
    b.project_id,
    b.creator_id,
    b.creator_display_name,
    b.creator_avatar_path,
    b.creator_bio,
    b.creator_rating_average,
    b.creator_rating_count,
    b.creator_completion_percent,
    b.creator_identity_verified,
    b.title,
    b.description,
    b.attachment_path,
    b.video_path,
    b.video_poster_path,
    b.video_duration_ms,
    b.project_visibility,
    b.funding_visibility,
    b.budget_total_kobo,
    b.min_funding_target_kobo,
    b.min_contribution_kobo,
    b.funding_deadline_at,
    b.funding_timezone,
    b.funding_opened_at,
    b.status,
    b.funding_status,
    b.min_target_reached_at,
    b.fully_funded_at,
    b.funding_unsuccessful_at,
    b.contributed_total_kobo,
    b.committed_compensation_kobo,
    b.pool_reserved,
    CASE WHEN (b.is_creator OR b.is_contributor) THEN public.project_paid_out_total_kobo(b.project_id) ELSE NULL END,
    CASE WHEN (b.is_creator OR b.is_contributor) THEN public.project_secured_unpaid_kobo(b.project_id) ELSE NULL END,
    CASE WHEN (b.is_creator OR b.is_contributor) THEN public.project_pool_unreserved_kobo(b.project_id) ELSE NULL END,
    b.is_creator,
    b.is_contributor,
    (b.is_creator OR b.is_contributor),
    (
      b.funding_status IN (
        'open'::public.project_funding_status,
        'target_met'::public.project_funding_status
      )
      AND (
        b.funding_visibility = 'public'::public.project_funding_visibility
        OR b.is_creator
        OR EXISTS (
          SELECT 1
          FROM public.project_contributor_invitations inv
          WHERE inv.project_id = b.project_id AND inv.invitee_id = v_user_id
        )
      )
    ),
    (b.is_creator OR b.is_contributor),
    coalesce(
      (
        SELECT array_agg(t.slug ORDER BY t.slug)
        FROM public.project_tags pt
        JOIN public.tags t ON t.id = pt.tag_id
        WHERE pt.project_id = b.project_id
      ),
      '{}'::text[]
    ),
    b.location_label,
    v_group_id,
    CASE
      WHEN v_group_id IS NULL THEN 0
      ELSE public.project_group_unread_count(v_group_id, v_user_id)
    END,
    (
      SELECT count(*)::integer
      FROM public.project_assignments a
      WHERE a.project_id = b.project_id
        AND a.status <> 'cancelled'::public.project_assignment_status
    ),
    (
      b.is_creator
      AND public.project_allows_creator_edit(
        b.status,
        b.funding_status,
        b.funding_deadline_at,
        b.project_id
      )
    ),
    CASE
      WHEN b.is_creator AND b.location IS NOT NULL
        THEN extensions.st_y(b.location::extensions.geometry)
      ELSE NULL
    END,
    CASE
      WHEN b.is_creator AND b.location IS NOT NULL
        THEN extensions.st_x(b.location::extensions.geometry)
      ELSE NULL
    END
  FROM base b;
END;
$$;

DROP FUNCTION IF EXISTS public.browse_nearby_requests(double precision, double precision, integer, integer);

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
  video_path text,
  video_poster_path text,
  video_duration_ms integer,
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

DROP FUNCTION IF EXISTS public.browse_open_requests(integer, integer);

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
  video_path text,
  video_poster_path text,
  video_duration_ms integer,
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

DROP FUNCTION IF EXISTS public.search_requests(text, double precision, double precision, integer, integer);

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
  video_path text,
  video_poster_path text,
  video_duration_ms integer,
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
    r.video_path,
    r.video_poster_path,
    r.video_duration_ms,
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

DROP FUNCTION IF EXISTS public.browse_request(uuid, double precision, double precision);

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
  video_path text,
  video_poster_path text,
  video_duration_ms integer,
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
    r.video_path,
    r.video_poster_path,
    r.video_duration_ms,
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

DROP FUNCTION IF EXISTS public.browse_open_projects(integer, integer);

CREATE OR REPLACE FUNCTION public.browse_open_projects(
  p_limit integer DEFAULT NULL,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  project_id uuid,
  title text,
  description text,
  attachment_path text,
  video_path text,
  video_poster_path text,
  video_duration_ms integer,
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
    pr.video_path,
    pr.video_poster_path,
    pr.video_duration_ms,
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


DROP FUNCTION IF EXISTS public.my_responses();

DROP FUNCTION IF EXISTS public.my_responses();

CREATE OR REPLACE FUNCTION public.my_responses()
RETURNS TABLE(
  response_id uuid,
  request_id uuid,
  title text,
  description text,
  location_label text,
  distance_m integer,
  scheduled_for timestamp with time zone,
  offered_amount numeric,
  currency text,
  quoted_amount numeric,
  message text,
  response_status public.response_status,
  request_status public.request_status,
  decline_reason text,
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
  created_at timestamp with time zone,
  posted_at timestamp with time zone,
  proposed_delivery_at timestamp with time zone,
  proposed_delivery_timezone text,
  proposed_delivery_duration_seconds bigint,
  proposed_delivery_duration_value integer,
  proposed_delivery_duration_unit public.delivery_duration_unit
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  WITH me AS (SELECT public.assert_onboarded() AS user_id)
  SELECT
    rr.id,
    r.id,
    r.title,
    r.description,
    r.location_label,
    rr.distance_m,
    r.scheduled_for,
    r.offered_amount,
    r.currency,
    rr.quoted_amount,
    rr.message,
    rr.status,
    public.request_effective_status(r.status, r.expires_at),
    rr.decline_reason,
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
    rr.created_at,
    r.created_at,
    rr.proposed_delivery_at,
    rr.proposed_delivery_timezone,
    rr.proposed_delivery_duration_seconds,
    rr.proposed_delivery_duration_value,
    rr.proposed_delivery_duration_unit
  FROM me
  JOIN public.request_responses rr ON rr.responder_id = me.user_id
  JOIN public.requests r ON r.id = rr.request_id
  JOIN public.profiles p ON p.id = r.requester_id
  WHERE rr.status <> 'withdrawn'::public.response_status
  ORDER BY rr.created_at DESC;
$$;

GRANT EXECUTE ON FUNCTION public.my_responses() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_responses() TO service_role;

GRANT EXECUTE ON FUNCTION public.assert_request_media_draft_path(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assert_request_media_draft_path(uuid, text) TO service_role;

GRANT EXECUTE ON FUNCTION public.assert_post_video_input(uuid, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assert_post_video_input(uuid, text, text, integer) TO service_role;

GRANT EXECUTE ON FUNCTION public.create_request(
  text,
  text,
  double precision,
  double precision,
  text,
  timestamp with time zone,
  numeric,
  uuid,
  text,
  uuid[],
  public.payment_structure,
  jsonb,
  timestamp with time zone,
  text,
  text,
  integer
) TO authenticated;

GRANT EXECUTE ON FUNCTION public.create_request(
  text,
  text,
  double precision,
  double precision,
  text,
  timestamp with time zone,
  numeric,
  uuid,
  text,
  uuid[],
  public.payment_structure,
  jsonb,
  timestamp with time zone,
  text,
  text,
  integer
) TO service_role;

GRANT EXECUTE ON FUNCTION public.update_request(
  uuid,
  text,
  text,
  double precision,
  double precision,
  text,
  timestamp with time zone,
  numeric,
  text,
  uuid[],
  text,
  text,
  integer
) TO authenticated;

GRANT EXECUTE ON FUNCTION public.update_request(
  uuid,
  text,
  text,
  double precision,
  double precision,
  text,
  timestamp with time zone,
  numeric,
  text,
  uuid[],
  text,
  text,
  integer
) TO service_role;

GRANT EXECUTE ON FUNCTION public.get_project(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_project(uuid) TO service_role;

GRANT EXECUTE ON FUNCTION public.browse_nearby_requests(double precision, double precision, integer, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.browse_nearby_requests(double precision, double precision, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.browse_nearby_requests(double precision, double precision, integer, integer) TO service_role;

GRANT EXECUTE ON FUNCTION public.browse_open_requests(integer, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.browse_open_requests(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.browse_open_requests(integer, integer) TO service_role;

GRANT EXECUTE ON FUNCTION public.search_requests(text, double precision, double precision, integer, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.search_requests(text, double precision, double precision, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_requests(text, double precision, double precision, integer, integer) TO service_role;

GRANT EXECUTE ON FUNCTION public.browse_request(uuid, double precision, double precision) TO anon;
GRANT EXECUTE ON FUNCTION public.browse_request(uuid, double precision, double precision) TO authenticated;
GRANT EXECUTE ON FUNCTION public.browse_request(uuid, double precision, double precision) TO service_role;

GRANT EXECUTE ON FUNCTION public.browse_open_projects(integer, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.browse_open_projects(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.browse_open_projects(integer, integer) TO service_role;
