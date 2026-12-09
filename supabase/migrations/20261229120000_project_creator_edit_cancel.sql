-- Project creator edit/cancel before any responses or contributions.

CREATE OR REPLACE FUNCTION public.project_allows_creator_edit(
  p_status public.project_status,
  p_funding_status public.project_funding_status,
  p_funding_deadline_at timestamptz,
  p_project_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path TO ''
AS $$
  SELECT
    p_status = 'live'::public.project_status
    AND p_funding_status = 'open'::public.project_funding_status
    AND p_funding_deadline_at IS NOT NULL
    AND p_funding_deadline_at > now()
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
$$;

CREATE OR REPLACE FUNCTION public.update_project(
  p_project_id uuid,
  p_title text,
  p_description text DEFAULT NULL,
  p_attachment_path text DEFAULT NULL,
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
    IF split_part(p_attachment_path, '/', 1) <> v_user_id::text
       OR split_part(p_attachment_path, '/', 2) <> 'drafts' THEN
      RAISE EXCEPTION 'invalid attachment path' USING errcode = '22023';
    END IF;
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

CREATE OR REPLACE FUNCTION public.cancel_project(p_project_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_onboarded();
  v_project public.projects%rowtype;
  v_rows integer;
BEGIN
  SELECT * INTO v_project
  FROM public.projects p
  WHERE p.id = p_project_id
    AND p.creator_id = v_user_id
  FOR UPDATE;

  IF v_project.id IS NULL THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;

  IF v_project.status = 'cancelled'::public.project_status THEN
    RETURN;
  END IF;

  IF NOT public.project_allows_creator_edit(
    v_project.status,
    v_project.funding_status,
    v_project.funding_deadline_at,
    p_project_id
  ) THEN
    RAISE EXCEPTION 'this project can no longer be cancelled' USING errcode = '55000';
  END IF;

  UPDATE public.projects
  SET status = 'cancelled'::public.project_status,
      funding_status = 'not_open'::public.project_funding_status,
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
    RAISE EXCEPTION 'this project can no longer be cancelled' USING errcode = '55000';
  END IF;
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

  IF v_project.status = 'cancelled'::public.project_status THEN
    RETURN;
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
        updated_at = now()
    WHERE id = p_project_id;
    RETURN;
  END IF;

  IF v_project.funding_deadline_at IS NOT NULL
     AND now() >= v_project.funding_deadline_at
     AND v_pool.contributed_total_kobo < v_project.min_funding_target_kobo THEN
    UPDATE public.projects
    SET funding_status = 'unsuccessful'::public.project_funding_status,
        status = 'funding_unsuccessful'::public.project_status,
        funding_unsuccessful_at = coalesce(funding_unsuccessful_at, now()),
        updated_at = now()
    WHERE id = p_project_id
      AND funding_status <> 'unsuccessful'::public.project_funding_status;
    RETURN;
  END IF;

  IF v_pool.contributed_total_kobo >= v_project.min_funding_target_kobo THEN
    v_new_funding := CASE
      WHEN v_project.funding_status = 'open'::public.project_funding_status
        THEN 'target_met'::public.project_funding_status
      ELSE v_project.funding_status
    END;

    UPDATE public.projects
    SET funding_status = v_new_funding,
        min_target_reached_at = coalesce(min_target_reached_at, now()),
        updated_at = now()
    WHERE id = p_project_id;
  END IF;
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

GRANT EXECUTE ON FUNCTION public.project_allows_creator_edit(
  public.project_status,
  public.project_funding_status,
  timestamp with time zone,
  uuid
) TO authenticated;

GRANT EXECUTE ON FUNCTION public.update_project(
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
  time without time zone,
  text,
  double precision,
  double precision,
  text
) TO authenticated;

GRANT EXECUTE ON FUNCTION public.cancel_project(uuid) TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_project(uuid) TO authenticated;