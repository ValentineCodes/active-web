-- Project funding deadline parity with requests (5 min–30 d) and vote window cap.

UPDATE public.projects
SET funding_status = 'open'::public.project_funding_status,
    updated_at = now()
WHERE funding_status = 'target_met'::public.project_funding_status
  AND status = 'live'::public.project_status;

CREATE OR REPLACE FUNCTION public.project_funding_min_future_interval()
RETURNS interval
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$
  SELECT interval '5 minutes';
$$;

CREATE OR REPLACE FUNCTION public.project_vote_default_window_interval()
RETURNS interval
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $$
  SELECT interval '24 hours';
$$;

CREATE OR REPLACE FUNCTION public.assert_project_funding_deadline_timestamptz(p_deadline timestamptz)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SET search_path TO ''
AS $$
BEGIN
  IF p_deadline IS NULL OR p_deadline <= now() THEN
    RAISE EXCEPTION 'funding deadline must be in the future' USING errcode = '55000';
  END IF;

  IF p_deadline > now() + public.project_funding_period_interval() THEN
    RAISE EXCEPTION 'funding deadline exceeds the maximum period' USING errcode = '55000';
  END IF;

  IF p_deadline <= now() + public.project_funding_min_future_interval() THEN
    RAISE EXCEPTION 'funding deadline must be at least 5 minutes in the future' USING errcode = '22023';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.project_vote_proposal_closes_at(
  p_project_id uuid,
  p_kind public.project_vote_proposal_kind
)
RETURNS timestamptz
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_closes timestamptz := now() + public.project_vote_default_window_interval();
  v_project public.projects%rowtype;
BEGIN
  IF p_kind = 'accept_worker_response'::public.project_vote_proposal_kind THEN
    SELECT * INTO v_project FROM public.projects WHERE id = p_project_id;
    IF v_project.funding_status = 'open'::public.project_funding_status
       AND v_project.funding_deadline_at IS NOT NULL
       AND v_project.funding_deadline_at > now() THEN
      v_closes := least(v_closes, v_project.funding_deadline_at);
    END IF;
  END IF;

  RETURN v_closes;
END;
$$;

CREATE OR REPLACE FUNCTION public._close_due_project_vote_proposals_for_project(p_project_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_proposal_id uuid;
BEGIN
  FOR v_proposal_id IN
    SELECT vp.id
    FROM public.project_vote_proposals vp
    WHERE vp.project_id = p_project_id
      AND vp.status = 'open'::public.project_vote_proposal_status
      AND vp.closes_at <= now()
    FOR UPDATE
  LOOP
    PERFORM public._resolve_project_vote_proposal(v_proposal_id);
  END LOOP;
END;
$$;



CREATE OR REPLACE FUNCTION public.evaluate_project_funding_status(p_project_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_project public.projects%rowtype;
  v_pool public.project_funding_pools%rowtype;
  v_new_funding public.project_funding_status;
BEGIN
  SELECT * INTO v_project FROM public.projects WHERE id = p_project_id FOR UPDATE;
  IF v_project.id IS NULL THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;

  IF v_project.funding_status IN (
    'unsuccessful'::public.project_funding_status,
    'fully_funded'::public.project_funding_status
  ) THEN
    RETURN;
  END IF;

  IF v_project.funding_status = 'not_open'::public.project_funding_status THEN
    RETURN;
  END IF;

  SELECT * INTO v_pool FROM public.project_funding_pools WHERE project_id = p_project_id FOR UPDATE;

  IF v_pool.contributed_total_kobo >= v_project.budget_total_kobo THEN
    v_new_funding := 'fully_funded'::public.project_funding_status;
    UPDATE public.projects
    SET funding_status = v_new_funding,
        fully_funded_at = coalesce(fully_funded_at, now()),
        min_funding_target_kobo = budget_total_kobo,
        updated_at = now()
    WHERE id = p_project_id;
    RETURN;
  END IF;

  IF v_project.funding_deadline_at IS NOT NULL
     AND now() >= v_project.funding_deadline_at THEN
    PERFORM public._close_due_project_vote_proposals_for_project(p_project_id);
    UPDATE public.projects
    SET funding_status = 'unsuccessful'::public.project_funding_status,
        status = 'funding_unsuccessful'::public.project_status,
        funding_unsuccessful_at = coalesce(funding_unsuccessful_at, now()),
        updated_at = now()
    WHERE id = p_project_id
      AND funding_status <> 'unsuccessful'::public.project_funding_status;
    RETURN;
  END IF;

END;
$$;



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
  p_location_label text DEFAULT NULL,
  p_source_project_id uuid DEFAULT NULL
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
  v_min_contribution bigint;
  v_deadline timestamptz;
  v_location extensions.geography;
  v_location_label text;
  v_source public.projects%rowtype;
  v_min_major numeric;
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
  v_min_major := coalesce(p_min_contribution_major, 100);
  v_min_contribution := public.ngn_major_to_kobo(v_min_major);
  PERFORM public.validate_project_budget_kobo(v_budget, v_min_contribution);

  IF p_funding_deadline_local_date IS NULL THEN
    RAISE EXCEPTION 'funding deadline date is required' USING errcode = '22023';
  END IF;

  v_deadline := public.project_funding_deadline_at(
    p_funding_deadline_local_date,
    p_funding_timezone,
    p_funding_deadline_local_time
  );

  PERFORM public.assert_project_funding_deadline_timestamptz(v_deadline);

  PERFORM public.assert_post_video_input(v_user_id, p_video_path, p_video_poster_path, p_video_duration_ms);

  IF p_source_project_id IS NOT NULL THEN
    SELECT * INTO v_source
    FROM public.projects
    WHERE id = p_source_project_id AND creator_id = v_user_id;

    IF v_source.id IS NULL THEN
      RAISE EXCEPTION 'source project not found' USING errcode = 'P0002';
    END IF;

    IF NOT (
      v_source.status = 'funding_unsuccessful'::public.project_status
      OR v_source.funding_status = 'unsuccessful'::public.project_funding_status
    ) THEN
      RAISE EXCEPTION 'only funding-unsuccessful projects can be reused' USING errcode = '55000';
    END IF;
  END IF;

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
    funding_opened_at,
    source_project_id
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
    v_budget,
    v_min_contribution,
    v_deadline,
    p_funding_timezone,
    v_location,
    v_location_label,
    'live'::public.project_status,
    'open'::public.project_funding_status,
    now(),
    p_source_project_id
  )
  RETURNING id INTO v_project_id;

  INSERT INTO public.project_funding_pools (project_id) VALUES (v_project_id);

  PERFORM public.snapshot_project_tags(v_project_id, p_tag_ids);

  RETURN v_project_id;
END;
$$;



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
  v_min_contribution bigint;
  v_deadline timestamptz;
  v_location extensions.geography;
  v_location_label text;
  v_rows integer;
  v_min_major numeric;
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
  v_min_major := coalesce(p_min_contribution_major, 100);
  v_min_contribution := public.ngn_major_to_kobo(v_min_major);
  PERFORM public.validate_project_budget_kobo(v_budget, v_min_contribution);

  IF p_funding_deadline_local_date IS NULL THEN
    RAISE EXCEPTION 'funding deadline date is required' USING errcode = '22023';
  END IF;

  v_deadline := public.project_funding_deadline_at(
    p_funding_deadline_local_date,
    p_funding_timezone,
    p_funding_deadline_local_time
  );

  PERFORM public.assert_project_funding_deadline_timestamptz(v_deadline);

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
      min_funding_target_kobo = v_budget,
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
    AND NOT public.project_has_external_contributor(p_project_id);

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN
    RAISE EXCEPTION 'this project can no longer be edited' USING errcode = '55000';
  END IF;

  PERFORM public.snapshot_project_tags(p_project_id, p_tag_ids);
END;
$$;

CREATE OR REPLACE FUNCTION public.shorten_project_funding_deadline(
  p_project_id uuid,
  p_new_deadline_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_project public.projects%rowtype;
BEGIN
  SELECT * INTO v_project
  FROM public.projects
  WHERE id = p_project_id AND creator_id = v_user_id
  FOR UPDATE;

  IF v_project.id IS NULL THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;

  IF v_project.funding_opened_at IS NULL
     OR v_project.funding_status NOT IN (
       'open'::public.project_funding_status,
       'target_met'::public.project_funding_status
     ) THEN
    RAISE EXCEPTION 'funding is not open' USING errcode = '55000';
  END IF;

  IF p_new_deadline_at >= v_project.funding_deadline_at THEN
    RAISE EXCEPTION 'funding deadline can only be shortened' USING errcode = '55000';
  END IF;

  IF p_new_deadline_at <= now() THEN
    RAISE EXCEPTION 'funding deadline must remain in the future' USING errcode = '55000';
  END IF;

  PERFORM public.assert_project_funding_deadline_timestamptz(p_new_deadline_at);

  UPDATE public.projects
  SET funding_deadline_at = p_new_deadline_at,
      updated_at = now()
  WHERE id = p_project_id;

  UPDATE public.project_vote_proposals vp
  SET closes_at = least(vp.closes_at, p_new_deadline_at)
  WHERE vp.project_id = p_project_id
    AND vp.status = 'open'::public.project_vote_proposal_status
    AND vp.kind = 'accept_worker_response'::public.project_vote_proposal_kind;
END;
$$;



CREATE OR REPLACE FUNCTION public.propose_project_vote_accept_worker_response(p_assignment_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_assignment public.project_assignments%rowtype;
  v_terms public.project_assignment_terms%rowtype;
  v_existing uuid;
  v_proposal_id uuid;
BEGIN
  SELECT a.*
  INTO v_assignment
  FROM public.project_assignments a
  JOIN public.projects p ON p.id = a.project_id
  WHERE a.id = p_assignment_id
    AND p.creator_id = v_user_id
  FOR UPDATE OF a;

  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;

  IF NOT public.project_requires_contributor_governance(v_assignment.project_id) THEN
    PERFORM public._finalize_accept_project_worker_response(p_assignment_id, v_user_id);
    RETURN NULL;
  END IF;

  v_existing := public.project_assignment_open_vote_proposal_id(
    p_assignment_id,
    'accept_worker_response'::public.project_vote_proposal_kind,
    NULL
  );
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  IF NOT public.project_worker_response_awaiting_creator_review(p_assignment_id) THEN
    RAISE EXCEPTION 'this response is no longer available for acceptance' USING errcode = '55000';
  END IF;

  SELECT * INTO v_terms
  FROM public.project_assignment_terms t
  WHERE t.id = v_assignment.active_terms_id;

  INSERT INTO public.project_vote_proposals (
    project_id,
    kind,
    initiated_by,
    assignment_id,
    assignment_terms_id,
    closes_at,
    total_weight_kobo
  )
  VALUES (
    v_assignment.project_id,
    'accept_worker_response'::public.project_vote_proposal_kind,
    v_user_id,
    p_assignment_id,
    v_terms.id,
    public.project_vote_proposal_closes_at(v_assignment.project_id, 'accept_worker_response'::public.project_vote_proposal_kind),
    0
  )
  RETURNING id INTO v_proposal_id;

  PERFORM public.project_vote_snapshot_proposal(v_proposal_id);
  PERFORM public._notify_project_vote_opened(v_proposal_id);

  RETURN v_proposal_id;
END;
$$;



CREATE OR REPLACE FUNCTION public.propose_project_vote_release_payment(
  p_assignment_id uuid,
  p_milestone_id uuid DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_assignment public.project_assignments%rowtype;
  v_release_milestone uuid;
  v_milestone_id uuid;
  v_submission_id uuid;
  v_existing uuid;
  v_proposal_id uuid;
BEGIN
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RAISE EXCEPTION 'idempotency key is required' USING errcode = '22023';
  END IF;

  SELECT a.* INTO v_assignment
  FROM public.project_assignments a
  JOIN public.projects p ON p.id = a.project_id
  WHERE a.id = p_assignment_id
    AND p.creator_id = v_user_id
  FOR UPDATE OF a;

  IF v_assignment.id IS NULL THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;

  IF NOT public.project_requires_contributor_governance(v_assignment.project_id) THEN
    PERFORM public.approve_and_payout_project_assignment(
      p_assignment_id,
      p_milestone_id,
      p_idempotency_key
    );
    RETURN NULL;
  END IF;

  v_release_milestone := public.project_assignment_release_milestone_id(p_assignment_id);
  v_milestone_id := coalesce(p_milestone_id, v_release_milestone);

  IF v_assignment.payment_structure = 'milestone'::public.payment_structure THEN
    IF v_milestone_id IS NULL THEN
      RAISE EXCEPTION 'no milestone is ready for payment release' USING errcode = '55000';
    END IF;
  ELSE
    v_milestone_id := NULL;
  END IF;

  v_existing := public.project_assignment_open_vote_proposal_id(
    p_assignment_id,
    'release_payment'::public.project_vote_proposal_kind,
    v_milestone_id
  );
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  IF public.project_assignment_has_open_dispute(p_assignment_id) THEN
    RAISE EXCEPTION 'assignment has an open dispute' USING errcode = '55000';
  END IF;

  IF v_assignment.status <> 'commenced'::public.project_assignment_status THEN
    RAISE EXCEPTION 'assignment is not ready for payment release' USING errcode = '55000';
  END IF;

  IF v_assignment.payment_structure = 'single'::public.payment_structure THEN
    SELECT s.id INTO v_submission_id
    FROM public.project_assignment_submissions s
    WHERE s.assignment_id = p_assignment_id
      AND s.milestone_id IS NULL
    ORDER BY s.created_at DESC
    LIMIT 1;

    IF v_submission_id IS NULL THEN
      RAISE EXCEPTION 'no deliverable submission to approve' USING errcode = '55000';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1
      FROM public.project_assignment_milestones m
      WHERE m.id = v_milestone_id
        AND m.assignment_id = p_assignment_id
        AND m.status = 'submitted'::public.milestone_status
    ) THEN
      RAISE EXCEPTION 'only a submitted milestone can be released' USING errcode = '55000';
    END IF;

    SELECT s.id INTO v_submission_id
    FROM public.project_assignment_submissions s
    WHERE s.assignment_id = p_assignment_id
      AND s.milestone_id = v_milestone_id
    ORDER BY s.created_at DESC
    LIMIT 1;

    IF v_submission_id IS NULL THEN
      RAISE EXCEPTION 'no deliverable submission to approve' USING errcode = '55000';
    END IF;
  END IF;

  INSERT INTO public.project_vote_proposals (
    project_id,
    kind,
    initiated_by,
    assignment_id,
    milestone_id,
    submission_id,
    payout_idempotency_key,
    closes_at,
    total_weight_kobo
  )
  VALUES (
    v_assignment.project_id,
    'release_payment'::public.project_vote_proposal_kind,
    v_user_id,
    p_assignment_id,
    v_milestone_id,
    v_submission_id,
    p_idempotency_key,
    public.project_vote_proposal_closes_at(v_assignment.project_id, 'release_payment'::public.project_vote_proposal_kind),
    0
  )
  RETURNING id INTO v_proposal_id;

  PERFORM public.project_vote_snapshot_proposal(v_proposal_id);
  PERFORM public._notify_project_vote_opened(v_proposal_id);

  RETURN v_proposal_id;
END;
$$;



CREATE OR REPLACE FUNCTION public._notify_project_vote_opened(p_proposal_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_proposal public.project_vote_proposals%rowtype;
  v_kind_label text;
  v_body text;
  rec record;
BEGIN
  SELECT * INTO v_proposal
  FROM public.project_vote_proposals
  WHERE id = p_proposal_id;

  IF v_proposal.id IS NULL THEN
    RETURN;
  END IF;

  v_kind_label := CASE v_proposal.kind
    WHEN 'accept_worker_response'::public.project_vote_proposal_kind THEN 'Accept a worker response'
    WHEN 'release_payment'::public.project_vote_proposal_kind THEN 'Release payment for delivered work'
    ELSE 'Project decision'
  END;

  v_body := format(
    'Vote by %s. No vote counts as approval. %s',
    to_char(v_proposal.closes_at AT TIME ZONE 'Africa/Lagos', 'FMMon FMDD, YYYY "at" FMHH12:MI AM'),
    v_kind_label
  );

  FOR rec IN
    SELECT s.contributor_id
    FROM public.project_vote_voter_snapshots s
    WHERE s.proposal_id = p_proposal_id
      AND s.contributor_id <> v_proposal.initiated_by
  LOOP
    PERFORM public.create_notification(
      rec.contributor_id,
      'project_vote:' || p_proposal_id::text || ':' || rec.contributor_id::text,
      'project_vote_requested'::public.notification_type,
      'Contributor vote needed',
      v_body,
      format('/project/%s?tab=decisions', v_proposal.project_id),
      NULL,
      NULL,
      NULL,
      NULL,
      v_proposal.initiated_by,
      jsonb_build_object(
        'project_id', v_proposal.project_id,
        'proposal_id', p_proposal_id,
        'kind', v_proposal.kind
      ),
      true
    );
  END LOOP;
END;
$$;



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
      b.funding_status = 'open'::public.project_funding_status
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


