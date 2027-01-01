-- Projects: access, creation/editing and read models for the obligation-funding design.

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assert_may_view_project(p_project_id uuid, p_user_id uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  p public.projects%rowtype;
BEGIN
  SELECT * INTO p FROM public.projects WHERE id = p_project_id;
  IF p.id IS NOT NULL AND (
    p.creator_id = p_user_id
    OR p.funding_visibility = 'public'
    OR public.project_is_contributor(p.id, p_user_id)
    OR EXISTS (SELECT 1 FROM public.project_assignments a
               WHERE a.project_id = p.id AND a.worker_id = p_user_id)
    OR EXISTS (SELECT 1 FROM public.project_commitments c
               WHERE c.project_id = p.id AND c.contributor_id = p_user_id AND c.status = 'reserved')
    OR EXISTS (SELECT 1 FROM public.project_contributor_invitations i
               WHERE i.project_id = p.id AND i.invitee_id = p_user_id)
  ) THEN
    RETURN;
  END IF;
  RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_may_view_project_assignment(p_assignment_id uuid, p_user_id uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.project_assignments a
    WHERE a.id = p_assignment_id
      AND (a.creator_id = p_user_id OR a.worker_id = p_user_id
           OR public.project_is_contributor(a.project_id, p_user_id))
  ) THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_guest_may_view_project(p_project_id uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.projects
                 WHERE id = p_project_id AND funding_visibility = 'public') THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.project_media_visible_to_party(p_user_id uuid, p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.projects pr
    WHERE (pr.attachment_path = p_name OR pr.video_path = p_name OR pr.video_poster_path = p_name)
      AND (
        pr.creator_id = p_user_id
        OR pr.funding_visibility = 'public'
        OR public.project_is_contributor(pr.id, p_user_id)
        OR EXISTS (SELECT 1 FROM public.project_assignments a
                   WHERE a.project_id = pr.id AND a.worker_id = p_user_id)
        OR EXISTS (SELECT 1 FROM public.project_contributor_invitations i
                   WHERE i.project_id = pr.id AND i.invitee_id = p_user_id)
      ));
$$;

CREATE OR REPLACE FUNCTION public.conversation_sending_allowed_for_participant(
  p_conversation_id uuid, p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT
    CASE
      WHEN public.gist_group_active_member(p_conversation_id, p_user_id) THEN
        public.gist_chat_sending_allowed(p_conversation_id)
      WHEN public.gist_group_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        false
      WHEN public.gist_group_conversation_is_previewable(p_conversation_id, p_user_id) THEN
        public.gist_chat_sending_allowed(p_conversation_id)
      WHEN public.project_group_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        EXISTS (SELECT 1 FROM public.project_group_conversations g
                JOIN public.projects p ON p.id = g.project_id
                WHERE g.id = p_conversation_id AND p.status = 'live')
      WHEN public.project_conversation_is_accessible(p_conversation_id, p_user_id) THEN
        public.project_conversation_sending_allowed_for_participant(p_conversation_id, p_user_id)
      ELSE
        public.conversation_sending_allowed_for_participant_request(p_conversation_id, p_user_id)
    END;
$$;

-- ---------------------------------------------------------------------------
-- Create / edit / delete (creation fields unchanged)
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.create_project(
  p_title text,
  p_description text DEFAULT NULL,
  p_attachment_path text DEFAULT NULL,
  p_video_path text DEFAULT NULL,
  p_video_poster_path text DEFAULT NULL,
  p_video_duration_ms integer DEFAULT NULL,
  p_tag_ids uuid[] DEFAULT '{}'::uuid[],
  p_funding_visibility public.project_funding_visibility DEFAULT 'invite_only',
  p_budget_total_major numeric DEFAULT NULL,
  p_min_contribution_major numeric DEFAULT NULL,
  p_funding_deadline_local_date date DEFAULT NULL,
  p_funding_deadline_local_time time DEFAULT NULL,
  p_funding_timezone text DEFAULT 'Africa/Lagos',
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_location_label text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  v_id uuid;
  v_budget bigint;
  v_min bigint;
  v_deadline timestamptz;
  v_location extensions.geography;
  v_label text := nullif(btrim(p_location_label), '');
BEGIN
  PERFORM public.assert_premium_project_creation_entitlement(v_user);
  IF p_latitude IS NULL OR p_longitude IS NULL THEN
    RAISE EXCEPTION 'project location coordinates are required' USING errcode = '22023';
  END IF;
  IF v_label IS NULL THEN
    RAISE EXCEPTION 'project location label is required' USING errcode = '22023';
  END IF;
  v_location := public.assert_coordinates(p_latitude, p_longitude);
  v_budget := public.ngn_major_to_kobo(p_budget_total_major);
  v_min := public.ngn_major_to_kobo(coalesce(p_min_contribution_major, 100));
  PERFORM public.validate_project_budget_kobo(v_budget, v_min);
  IF p_funding_deadline_local_date IS NULL THEN
    RAISE EXCEPTION 'funding deadline date is required' USING errcode = '22023';
  END IF;
  v_deadline := public.project_funding_deadline_at(
    p_funding_deadline_local_date, p_funding_timezone, p_funding_deadline_local_time);
  PERFORM public.assert_project_funding_deadline_timestamptz(v_deadline);
  PERFORM public.assert_post_video_input(v_user, p_video_path, p_video_poster_path, p_video_duration_ms);

  -- Serialise this creator's creations so the open-project cap cannot be raced.
  PERFORM pg_advisory_xact_lock(hashtextextended('project_open_cap:' || v_user::text, 0));
  IF (SELECT count(*) FROM public.projects WHERE creator_id = v_user AND status = 'live') >= 5 THEN
    RAISE EXCEPTION 'you already have 5 open projects' USING errcode = '55000';
  END IF;

  INSERT INTO public.projects (
    creator_id, title, description, attachment_path, video_path, video_poster_path, video_duration_ms,
    funding_visibility, budget_total_kobo, min_contribution_kobo, funding_deadline_at, funding_timezone,
    location, location_label)
  VALUES (v_user, btrim(p_title), nullif(btrim(p_description), ''), p_attachment_path, p_video_path,
    p_video_poster_path, p_video_duration_ms, p_funding_visibility, v_budget, v_min, v_deadline,
    p_funding_timezone, v_location, v_label)
  RETURNING id INTO v_id;

  PERFORM public.snapshot_project_tags(v_id, p_tag_ids);
  PERFORM public._project_log(v_id, v_user, 'project_created', 'Project created', true);
  RETURN v_id;
END;
$$;

-- Editable or deletable only while nobody else's money or no live offer depends on it.
CREATE FUNCTION public.project_allows_creator_edit(p_project_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.projects p
    WHERE p.id = p_project_id AND p.status = 'live'
      AND NOT EXISTS (SELECT 1 FROM public.project_assignments a
                      WHERE a.project_id = p.id AND a.status <> 'cancelled')
      AND NOT EXISTS (SELECT 1 FROM public.project_commitments c
                      WHERE c.project_id = p.id AND c.contributor_id <> p.creator_id
                        AND c.status IN ('reserved', 'secured', 'paid'))
      AND NOT EXISTS (SELECT 1 FROM public.project_funding_obligations o
                      WHERE o.project_id = p.id AND o.status IN ('open', 'funded')));
$$;

CREATE FUNCTION public.update_project(
  p_project_id uuid,
  p_title text,
  p_description text DEFAULT NULL,
  p_attachment_path text DEFAULT NULL,
  p_video_path text DEFAULT NULL,
  p_video_poster_path text DEFAULT NULL,
  p_video_duration_ms integer DEFAULT NULL,
  p_tag_ids uuid[] DEFAULT '{}'::uuid[],
  p_funding_visibility public.project_funding_visibility DEFAULT 'invite_only',
  p_budget_total_major numeric DEFAULT NULL,
  p_min_contribution_major numeric DEFAULT NULL,
  p_funding_deadline_local_date date DEFAULT NULL,
  p_funding_deadline_local_time time DEFAULT NULL,
  p_funding_timezone text DEFAULT 'Africa/Lagos',
  p_latitude double precision DEFAULT NULL,
  p_longitude double precision DEFAULT NULL,
  p_location_label text DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  p public.projects%rowtype;
  v_budget bigint;
  v_min bigint;
  v_deadline timestamptz;
  v_location extensions.geography;
  v_label text := nullif(btrim(p_location_label), '');
BEGIN
  IF char_length(btrim(p_title)) NOT BETWEEN 3 AND 120 THEN
    RAISE EXCEPTION 'title must be between 3 and 120 characters' USING errcode = '22023';
  END IF;
  IF p_latitude IS NULL OR p_longitude IS NULL THEN
    RAISE EXCEPTION 'project location coordinates are required' USING errcode = '22023';
  END IF;
  IF v_label IS NULL THEN
    RAISE EXCEPTION 'project location label is required' USING errcode = '22023';
  END IF;
  v_location := public.assert_coordinates(p_latitude, p_longitude);
  v_budget := public.ngn_major_to_kobo(p_budget_total_major);
  v_min := public.ngn_major_to_kobo(coalesce(p_min_contribution_major, 100));
  PERFORM public.validate_project_budget_kobo(v_budget, v_min);
  IF p_funding_deadline_local_date IS NULL THEN
    RAISE EXCEPTION 'funding deadline date is required' USING errcode = '22023';
  END IF;
  v_deadline := public.project_funding_deadline_at(
    p_funding_deadline_local_date, p_funding_timezone, p_funding_deadline_local_time);

  IF nullif(btrim(p_attachment_path), '') IS NOT NULL THEN
    PERFORM public.assert_request_media_draft_path(v_user, p_attachment_path);
  END IF;
  IF nullif(btrim(p_video_path), '') IS NOT NULL THEN
    PERFORM public.assert_post_video_input(v_user, p_video_path, p_video_poster_path, p_video_duration_ms);
  ELSIF p_video_path IS NULL AND (p_video_poster_path IS NOT NULL OR p_video_duration_ms IS NOT NULL) THEN
    RAISE EXCEPTION 'video metadata requires a video path' USING errcode = '22023';
  END IF;

  p := public._project_lock(p_project_id);
  IF p.creator_id <> v_user THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;
  IF NOT public.project_allows_creator_edit(p.id) THEN
    RAISE EXCEPTION 'this project can no longer be edited' USING errcode = '55000';
  END IF;
  -- A passed target date may be kept as it is; a new one must be valid.
  IF v_deadline IS DISTINCT FROM p.funding_deadline_at THEN
    PERFORM public.assert_project_funding_deadline_timestamptz(v_deadline);
  END IF;

  UPDATE public.projects
  SET title = btrim(p_title),
      description = nullif(btrim(p_description), ''),
      attachment_path = CASE WHEN btrim(p_attachment_path) = '' THEN NULL
                             ELSE coalesce(p_attachment_path, attachment_path) END,
      video_path = CASE WHEN btrim(p_video_path) = '' THEN NULL
                        ELSE coalesce(p_video_path, video_path) END,
      video_poster_path = CASE WHEN btrim(p_video_path) = '' THEN NULL
                               WHEN p_video_path IS NOT NULL THEN coalesce(p_video_poster_path, video_poster_path)
                               ELSE video_poster_path END,
      video_duration_ms = CASE WHEN btrim(p_video_path) = '' THEN NULL
                               WHEN p_video_path IS NOT NULL THEN coalesce(p_video_duration_ms, video_duration_ms)
                               ELSE video_duration_ms END,
      funding_visibility = p_funding_visibility,
      budget_total_kobo = v_budget,
      min_contribution_kobo = v_min,
      funding_deadline_at = v_deadline,
      funding_timezone = p_funding_timezone,
      location = v_location,
      location_label = v_label,
      updated_at = now()
  WHERE id = p.id;

  PERFORM public.snapshot_project_tags(p.id, p_tag_ids);
  PERFORM public._project_log(p.id, v_user, 'project_edited', 'Project details were edited', false);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_project(p_project_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_onboarded();
  p public.projects%rowtype;
BEGIN
  p := public._project_lock(p_project_id);
  IF p.creator_id <> v_user THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;
  -- Deleting is only for a project that never held anyone's money.
  IF NOT public.project_allows_creator_edit(p.id)
     OR EXISTS (SELECT 1 FROM public.project_commitments WHERE project_id = p.id) THEN
    RAISE EXCEPTION 'this project can no longer be cancelled' USING errcode = '55000';
  END IF;
  DELETE FROM public.projects WHERE id = p.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.invite_project_contributor(p_project_id uuid, p_invitee_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_authenticated();
  p public.projects%rowtype;
  v_id uuid;
BEGIN
  IF p_invitee_id IS NULL OR p_invitee_id = v_user
     OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_invitee_id) THEN
    RAISE EXCEPTION 'invalid invitee' USING errcode = '22023';
  END IF;
  p := public._project_lock(p_project_id);
  IF p.creator_id <> v_user THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;
  PERFORM public._project_assert_live(p);
  IF public.project_is_blocked(p.id, p_invitee_id) THEN
    RAISE EXCEPTION 'unblock this person before inviting them' USING errcode = '55000';
  END IF;
  INSERT INTO public.project_contributor_invitations (project_id, invitee_id, invited_by)
  VALUES (p.id, p_invitee_id, v_user)
  ON CONFLICT (project_id, invitee_id) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'contributor already invited' USING errcode = '55000';
  END IF;
  PERFORM public.add_project_group_conversation_member(p.id, p_invitee_id, 'contributor');
  PERFORM public._project_log(p.id, v_user, 'contributor_invited',
    public._project_name(p_invitee_id) || ' was invited', false, p_invitee_id);
  PERFORM public._project_notify(p_invitee_id, p.id,
    format('project:%s:contributor_invite:%s:%s', p.id, p_invitee_id, v_id),
    'project_contributor_invited', 'Project invitation',
    format('%s invited you to contribute to %s.', public._project_name(v_user), p.title), NULL, v_user);
  RETURN v_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- Project reads
-- ---------------------------------------------------------------------------
CREATE FUNCTION public._project_money(p_project_id uuid)
RETURNS TABLE(contributed bigint, reserved bigint, secured bigint, paid_out bigint, fees bigint, refunded bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT
    coalesce(sum(c.amount_kobo) FILTER (WHERE c.status IN ('secured', 'paid')), 0)::bigint,
    coalesce(sum(c.amount_kobo) FILTER (WHERE c.status = 'reserved'), 0)::bigint,
    coalesce(sum(c.amount_kobo) FILTER (WHERE c.status = 'secured'), 0)::bigint,
    (SELECT coalesce(sum(y.provider_kobo), 0)::bigint FROM public.project_assignment_payments y
     JOIN public.project_assignments a ON a.id = y.assignment_id WHERE a.project_id = p_project_id),
    (SELECT coalesce(sum(y.fee_kobo), 0)::bigint FROM public.project_assignment_payments y
     JOIN public.project_assignments a ON a.id = y.assignment_id WHERE a.project_id = p_project_id),
    coalesce(sum(c.amount_kobo) FILTER (WHERE c.status = 'refunded'), 0)::bigint
  FROM public.project_commitments c WHERE c.project_id = p_project_id;
$$;

CREATE FUNCTION public.get_project(p_project_id uuid)
RETURNS TABLE(
  project_id uuid, creator_id uuid, creator_display_name text, creator_avatar_path text, creator_bio text,
  creator_rating_average numeric, creator_rating_count integer, creator_completion_percent integer,
  creator_identity_verified boolean, title text, description text, attachment_path text, video_path text,
  video_poster_path text, video_duration_ms integer, project_visibility public.project_visibility,
  funding_visibility public.project_funding_visibility, budget_total_kobo bigint,
  min_contribution_kobo bigint, funding_deadline_at timestamptz, funding_timezone text,
  status public.project_status, closed_at timestamptz, created_at timestamptz,
  contributed_total_kobo bigint, secured_total_kobo bigint, paid_out_total_kobo bigint,
  viewer_is_creator boolean, viewer_is_contributor boolean, viewer_may_view_assignments boolean,
  viewer_may_contribute boolean, tag_slugs text[], location_label text,
  group_chat_conversation_id uuid, group_chat_unread_count integer, response_count integer,
  open_decision_count integer, is_editable boolean, latitude double precision, longitude double precision
) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO '' AS $$
#variable_conflict use_column
DECLARE
  v_user uuid := public.assert_authenticated();
  v_group uuid;
BEGIN
  PERFORM public.assert_may_view_project(p_project_id, v_user);
  IF public._project_has_due(p_project_id) THEN
    PERFORM public._project_lock(p_project_id);
    PERFORM public._project_expire_due(p_project_id);
  END IF;
  v_group := public.project_group_conversation_for_project(p_project_id, v_user);

  RETURN QUERY
  SELECT p.id, p.creator_id, prof.display_name, prof.avatar_path, prof.bio, prof.rating_average,
    prof.rating_count, public.requester_completion_percent(p.creator_id),
    public.user_marketplace_identity_verified(prof.id), p.title, p.description, p.attachment_path,
    p.video_path, p.video_poster_path, p.video_duration_ms, p.project_visibility, p.funding_visibility,
    p.budget_total_kobo, p.min_contribution_kobo, p.funding_deadline_at, p.funding_timezone, p.status,
    p.closed_at, p.created_at, m.contributed, m.secured, m.paid_out,
    p.creator_id = v_user,
    public.project_is_contributor(p.id, v_user),
    p.creator_id = v_user OR public.project_is_contributor(p.id, v_user),
    public.project_may_fund(p.id, v_user),
    coalesce((SELECT array_agg(t.slug ORDER BY t.slug) FROM public.project_tags pt
              JOIN public.tags t ON t.id = pt.tag_id WHERE pt.project_id = p.id), '{}'::text[]),
    p.location_label, v_group,
    CASE WHEN v_group IS NULL THEN 0 ELSE public.project_group_unread_count(v_group, v_user) END,
    (SELECT count(*)::integer FROM public.project_assignments a
     WHERE a.project_id = p.id AND a.status <> 'cancelled'),
    ((SELECT count(*) FROM public.project_funding_obligations o
      WHERE o.project_id = p.id AND o.status IN ('open', 'funded'))
     + (SELECT count(*) FROM public.project_payment_decisions d
        WHERE d.project_id = p.id AND d.status = 'open'))::integer,
    p.creator_id = v_user AND public.project_allows_creator_edit(p.id),
    CASE WHEN p.creator_id = v_user THEN extensions.st_y(p.location::extensions.geometry) END,
    CASE WHEN p.creator_id = v_user THEN extensions.st_x(p.location::extensions.geometry) END
  FROM public.projects p
  JOIN public.profiles prof ON prof.id = p.creator_id
  CROSS JOIN LATERAL public._project_money(p.id) m
  WHERE p.id = p_project_id;
END;
$$;

CREATE FUNCTION public.browse_project(p_project_id uuid)
RETURNS TABLE(
  project_id uuid, creator_id uuid, creator_display_name text, creator_avatar_path text, creator_bio text,
  creator_rating_average numeric, creator_rating_count integer, creator_completion_percent integer,
  creator_identity_verified boolean, title text, description text, attachment_path text, video_path text,
  video_poster_path text, video_duration_ms integer, project_visibility public.project_visibility,
  funding_visibility public.project_funding_visibility, budget_total_kobo bigint,
  min_contribution_kobo bigint, funding_deadline_at timestamptz, funding_timezone text,
  status public.project_status, closed_at timestamptz, created_at timestamptz,
  contributed_total_kobo bigint, secured_total_kobo bigint, paid_out_total_kobo bigint,
  viewer_is_creator boolean, viewer_is_contributor boolean, viewer_may_view_assignments boolean,
  viewer_may_contribute boolean, tag_slugs text[], location_label text,
  group_chat_conversation_id uuid, group_chat_unread_count integer, response_count integer,
  open_decision_count integer, is_editable boolean, latitude double precision, longitude double precision
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
#variable_conflict use_column
BEGIN
  IF auth.uid() IS NOT NULL THEN
    RAISE EXCEPTION 'authentication required; use get_project' USING errcode = '42501';
  END IF;
  PERFORM public.assert_guest_may_view_project(p_project_id);
  RETURN QUERY
  SELECT p.id, p.creator_id, prof.display_name, prof.avatar_path, prof.bio, prof.rating_average,
    prof.rating_count, public.requester_completion_percent(p.creator_id),
    public.user_marketplace_identity_verified(prof.id), p.title, p.description, p.attachment_path,
    p.video_path, p.video_poster_path, p.video_duration_ms, p.project_visibility, p.funding_visibility,
    p.budget_total_kobo, p.min_contribution_kobo, p.funding_deadline_at, p.funding_timezone, p.status,
    p.closed_at, p.created_at, m.contributed, m.secured, m.paid_out, false, false, false, false,
    coalesce((SELECT array_agg(t.slug ORDER BY t.slug) FROM public.project_tags pt
              JOIN public.tags t ON t.id = pt.tag_id WHERE pt.project_id = p.id), '{}'::text[]),
    p.location_label, NULL::uuid, 0, 0, 0, false, NULL::double precision, NULL::double precision
  FROM public.projects p
  JOIN public.profiles prof ON prof.id = p.creator_id
  CROSS JOIN LATERAL public._project_money(p.id) m
  WHERE p.id = p_project_id;
END;
$$;

CREATE FUNCTION public.browse_open_projects(p_limit integer DEFAULT NULL, p_offset integer DEFAULT 0)
RETURNS TABLE(
  project_id uuid, title text, description text, attachment_path text, video_path text,
  video_poster_path text, video_duration_ms integer, budget_total_kobo bigint,
  contributed_total_kobo bigint, funding_deadline_at timestamptz, creator_id uuid,
  creator_display_name text, creator_avatar_path text, viewer_is_creator boolean,
  location_label text, posted_at timestamptz
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  WITH viewer AS (SELECT public.optional_onboarded_viewer_id() AS user_id)
  SELECT pr.id, pr.title, pr.description, pr.attachment_path, pr.video_path, pr.video_poster_path,
    pr.video_duration_ms, pr.budget_total_kobo, m.contributed, pr.funding_deadline_at, pr.creator_id,
    p.display_name, p.avatar_path, pr.creator_id IS NOT DISTINCT FROM viewer.user_id,
    pr.location_label, pr.created_at
  FROM viewer
  CROSS JOIN public.projects pr
  JOIN public.profiles p ON p.id = pr.creator_id
  CROSS JOIN LATERAL public._project_money(pr.id) m
  WHERE pr.status = 'live'
    AND (
      (viewer.user_id IS NOT NULL AND pr.creator_id = viewer.user_id)
      OR (pr.funding_visibility = 'public'
          AND (viewer.user_id IS NULL OR NOT public.users_block_each_other(viewer.user_id, pr.creator_id)))
    )
  ORDER BY pr.created_at DESC
  LIMIT coalesce(p_limit, 2147483647)
  OFFSET greatest(p_offset, 0);
$$;

CREATE FUNCTION public.search_projects(p_query text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS TABLE(
  project_id uuid, title text, description text, funding_visibility public.project_funding_visibility,
  budget_total_kobo bigint, funding_deadline_at timestamptz
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
#variable_conflict use_column
DECLARE
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_viewer uuid := public.optional_onboarded_viewer_id();
BEGIN
  IF v_q = '' THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT pr.id, pr.title, pr.description, pr.funding_visibility, pr.budget_total_kobo, pr.funding_deadline_at
  FROM public.projects pr
  WHERE pr.status = 'live' AND pr.funding_visibility = 'public'
    AND (v_viewer IS NULL OR NOT public.users_block_each_other(v_viewer, pr.creator_id))
    AND (lower(pr.title) LIKE '%' || v_q || '%' OR lower(coalesce(pr.description, '')) LIKE '%' || v_q || '%')
  ORDER BY pr.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 20), 1), 50)
  OFFSET greatest(coalesce(p_offset, 0), 0);
END;
$$;

-- The two shared marketplace predicates only lose their old funding-status clause.
DO $$
DECLARE
  f text;
  v_def text;
  v_new text;
BEGIN
  FOREACH f IN ARRAY ARRAY['marketplace_content_subject_is_reportable', 'guest_can_read_marketplace_media'] LOOP
    SELECT pg_get_functiondef(p.oid) INTO STRICT v_def
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = f;
    v_new := regexp_replace(v_def, '\s+AND pr\.funding_status IN \([^)]*\)', '', 'g');
    IF v_new = v_def THEN
      RAISE EXCEPTION 'could not update %', f;
    END IF;
    EXECUTE v_new;
  END LOOP;
END;
$$;

CREATE FUNCTION public.list_my_created_projects(p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS TABLE(
  project_id uuid, title text, status public.project_status, funding_deadline_at timestamptz,
  budget_total_kobo bigint, contributed_total_kobo bigint, contributor_count integer
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
#variable_conflict use_column
DECLARE
  v_user uuid := public.assert_authenticated();
BEGIN
  RETURN QUERY
  SELECT p.id, p.title, p.status, p.funding_deadline_at, p.budget_total_kobo, m.contributed,
    (SELECT count(*)::integer FROM public.project_contributors c
     WHERE c.project_id = p.id AND c.status = 'active')
  FROM public.projects p
  CROSS JOIN LATERAL public._project_money(p.id) m
  WHERE p.creator_id = v_user
  ORDER BY (p.status = 'closed'), p.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 20), 1), 50)
  OFFSET greatest(coalesce(p_offset, 0), 0);
END;
$$;

CREATE FUNCTION public.list_project_responses(p_project_id uuid, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE(
  assignment_id uuid, worker_id uuid, display_name text, avatar_path text, bio text, rating_average numeric,
  rating_count integer, completion_percent integer, identity_verified boolean, message text,
  quoted_amount numeric, status public.project_assignment_status, created_at timestamptz,
  proposed_delivery_duration_value integer, proposed_delivery_duration_unit public.delivery_duration_unit,
  proposed_delivery_at timestamptz, proposed_delivery_timezone text, responder_available boolean,
  terms_proposed_by uuid, creator_may_review boolean, obligation_id uuid,
  obligation_status public.project_obligation_status, obligation_committed_kobo bigint,
  pre_handshake_conversation_id uuid
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
#variable_conflict use_column
DECLARE
  v_user uuid := public.assert_authenticated();
  v_creator boolean;
BEGIN
  PERFORM public.assert_may_view_project(p_project_id, v_user);
  SELECT p.creator_id = v_user INTO v_creator FROM public.projects p WHERE p.id = p_project_id;
  IF NOT (v_creator OR public.project_is_contributor(p_project_id, v_user)) THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT a.id, a.worker_id, prof.display_name, prof.avatar_path, prof.bio, prof.rating_average,
    prof.rating_count, public.provider_completion_percent(prof.id),
    public.user_marketplace_identity_verified(prof.id), nullif(btrim(t.description), ''),
    public.kobo_to_ngn_major(a.compensation_total_kobo), a.status, a.created_at,
    t.proposed_delivery_duration_value, t.proposed_delivery_duration_unit, a.due_at, NULL::text, true,
    t.proposed_by,
    v_creator AND public.project_worker_response_awaiting_creator_review(a.id),
    o.id, o.status,
    CASE WHEN o.id IS NULL THEN 0 ELSE public._project_committed_kobo(o.id) END,
    pc.id
  FROM public.project_assignments a
  JOIN public.project_assignment_terms t ON t.id = a.active_terms_id
  JOIN public.profiles prof ON prof.id = a.worker_id
  LEFT JOIN public.project_conversations pc ON pc.assignment_id = a.id
  LEFT JOIN public.project_funding_obligations o
    ON o.assignment_id = a.id AND o.status IN ('open', 'funded', 'executed')
  WHERE a.project_id = p_project_id AND a.status <> 'cancelled'
  ORDER BY CASE a.status WHEN 'offered' THEN 0 WHEN 'terms_negotiation' THEN 1 WHEN 'accepted' THEN 2
    WHEN 'commenced' THEN 3 ELSE 4 END, a.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 50), 1), 50)
  OFFSET greatest(coalesce(p_offset, 0), 0);
END;
$$;

CREATE FUNCTION public.list_project_assignments(p_project_id uuid, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS TABLE(
  assignment_id uuid, worker_id uuid, worker_display_name text, status public.project_assignment_status,
  title text, compensation_total_kobo bigint, due_at timestamptz, reservation_secured boolean,
  viewer_is_creator boolean
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
#variable_conflict use_column
DECLARE
  v_user uuid := public.assert_authenticated();
  v_creator boolean;
  v_member boolean;
BEGIN
  PERFORM public.assert_may_view_project(p_project_id, v_user);
  SELECT p.creator_id = v_user INTO v_creator FROM public.projects p WHERE p.id = p_project_id;
  v_member := v_creator OR public.project_is_contributor(p_project_id, v_user);
  RETURN QUERY
  SELECT a.id, a.worker_id, prof.display_name, a.status, t.title, a.compensation_total_kobo, a.due_at,
    EXISTS (SELECT 1 FROM public.project_funding_obligations o
            WHERE o.assignment_id = a.id AND o.status = 'executed'),
    v_creator
  FROM public.project_assignments a
  JOIN public.project_assignment_terms t ON t.id = a.active_terms_id
  JOIN public.profiles prof ON prof.id = a.worker_id
  WHERE a.project_id = p_project_id AND a.status <> 'cancelled' AND (v_member OR a.worker_id = v_user)
  ORDER BY a.updated_at DESC
  LIMIT least(greatest(coalesce(p_limit, 20), 1), 50)
  OFFSET greatest(coalesce(p_offset, 0), 0);
END;
$$;

CREATE FUNCTION public.list_my_project_assignments(p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS TABLE(
  assignment_id uuid, project_id uuid, project_title text, status public.project_assignment_status,
  compensation_total_kobo bigint, due_at timestamptz, reservation_secured boolean
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
#variable_conflict use_column
DECLARE
  v_user uuid := public.assert_authenticated();
BEGIN
  RETURN QUERY
  SELECT a.id, a.project_id, p.title, a.status, a.compensation_total_kobo, a.due_at,
    EXISTS (SELECT 1 FROM public.project_funding_obligations o
            WHERE o.assignment_id = a.id AND o.status = 'executed')
  FROM public.project_assignments a
  JOIN public.projects p ON p.id = a.project_id
  WHERE a.worker_id = v_user
  ORDER BY a.updated_at DESC
  LIMIT least(greatest(coalesce(p_limit, 20), 1), 50)
  OFFSET greatest(coalesce(p_offset, 0), 0);
END;
$$;

CREATE FUNCTION public.list_project_assignment_submissions(
  p_assignment_id uuid, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS TABLE(submission_id uuid, note text, submitted_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
#variable_conflict use_column
DECLARE
  v_user uuid := public.assert_authenticated();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.project_assignments a
                 WHERE a.id = p_assignment_id AND v_user IN (a.creator_id, a.worker_id)) THEN
    RAISE EXCEPTION 'assignment not found' USING errcode = 'P0002';
  END IF;
  RETURN QUERY
  SELECT s.id, s.note, s.created_at FROM public.project_assignment_submissions s
  WHERE s.assignment_id = p_assignment_id
  ORDER BY s.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 20), 1), 50)
  OFFSET greatest(coalesce(p_offset, 0), 0);
END;
$$;

CREATE FUNCTION public.get_project_assignment(p_assignment_id uuid)
RETURNS TABLE(
  assignment_id uuid, project_id uuid, creator_id uuid, worker_id uuid, worker_username text,
  worker_display_name text, worker_avatar_path text, worker_rating_average numeric, worker_rating_count integer,
  status public.project_assignment_status, compensation_total_kobo bigint, due_at timestamptz,
  accepted_at timestamptz, commenced_at timestamptz, completed_at timestamptz,
  proposed_delivery_duration_value integer, proposed_delivery_duration_unit public.delivery_duration_unit,
  title text, description text, deliverables text, terms_version integer, reservation_secured boolean,
  reservation_amount_kobo bigint, reservation_released_kobo bigint, has_open_dispute boolean,
  viewer_is_creator boolean, viewer_is_worker boolean, viewer_is_contributor boolean, viewer_may_report boolean,
  pending_submission_id uuid, creator_may_review_submission boolean, worker_may_submit boolean,
  open_payment_decision_id uuid, payment_decision_closes_at timestamptz, viewer_may_vote boolean,
  viewer_has_rated boolean, viewer_may_rate boolean, counterparty_id uuid, counterparty_display_name text,
  counterparty_avatar_path text, received_rating_stars smallint, received_rating_comment text
) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
#variable_conflict use_column
DECLARE
  v_user uuid := public.assert_authenticated();
BEGIN
  PERFORM public.assert_may_view_project_assignment(p_assignment_id, v_user);
  RETURN QUERY
  SELECT a.id, a.project_id, a.creator_id, a.worker_id, w.username::text, w.display_name, w.avatar_path,
    w.rating_average, w.rating_count, a.status, a.compensation_total_kobo, a.due_at, a.accepted_at,
    a.commenced_at, a.completed_at, t.proposed_delivery_duration_value, t.proposed_delivery_duration_unit,
    t.title, t.description, t.deliverables, t.version,
    o.id IS NOT NULL,
    coalesce(o.amount_kobo, 0::bigint),
    (SELECT coalesce(sum(y.total_kobo), 0)::bigint FROM public.project_assignment_payments y
     WHERE y.assignment_id = a.id),
    public.project_assignment_has_open_dispute(a.id),
    a.creator_id = v_user,
    a.worker_id = v_user,
    a.creator_id <> v_user AND a.worker_id <> v_user AND public.project_is_contributor(a.project_id, v_user),
    v_user IN (a.creator_id, a.worker_id) AND a.status IN ('commenced', 'completed'),
    CASE WHEN v_user IN (a.creator_id, a.worker_id)
      THEN public.project_assignment_pending_submission_id(a.id) END,
    a.creator_id = v_user AND a.status = 'commenced' AND d.id IS NULL
      AND NOT public.project_assignment_has_open_dispute(a.id)
      AND public.project_assignment_pending_submission_id(a.id) IS NOT NULL,
    a.worker_id = v_user AND a.status = 'commenced'
      AND NOT public.project_assignment_has_open_dispute(a.id)
      AND public.project_assignment_pending_submission_id(a.id) IS NULL,
    d.id, d.closes_at,
    EXISTS (SELECT 1 FROM public.project_payment_votes v
            WHERE v.decision_id = d.id AND v.voter_id = v_user AND v.vote IS NULL),
    EXISTS (SELECT 1 FROM public.ratings r WHERE r.project_assignment_id = a.id AND r.rater_id = v_user),
    a.status = 'completed' AND v_user IN (a.creator_id, a.worker_id)
      AND NOT EXISTS (SELECT 1 FROM public.ratings r
                      WHERE r.project_assignment_id = a.id AND r.rater_id = v_user),
    CASE v_user WHEN a.creator_id THEN a.worker_id WHEN a.worker_id THEN a.creator_id END,
    CASE v_user WHEN a.creator_id THEN w.display_name WHEN a.worker_id THEN c.display_name END,
    CASE v_user WHEN a.creator_id THEN w.avatar_path WHEN a.worker_id THEN c.avatar_path END,
    rr.stars, rr.comment
  FROM public.project_assignments a
  JOIN public.project_assignment_terms t ON t.id = a.active_terms_id
  JOIN public.profiles w ON w.id = a.worker_id
  JOIN public.profiles c ON c.id = a.creator_id
  LEFT JOIN public.project_funding_obligations o ON o.assignment_id = a.id AND o.status = 'executed'
  LEFT JOIN public.project_payment_decisions d ON d.assignment_id = a.id AND d.status = 'open'
  LEFT JOIN public.ratings rr ON rr.project_assignment_id = a.id AND rr.ratee_id = v_user
    AND rr.rater_id = CASE v_user WHEN a.creator_id THEN a.worker_id WHEN a.worker_id THEN a.creator_id END
  WHERE a.id = p_assignment_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- Decisions, finances, contributors, activity
-- ---------------------------------------------------------------------------
CREATE FUNCTION public._project_person(p_user_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT jsonb_build_object('user_id', p.id,
    'name', coalesce(nullif(btrim(p.display_name), ''), 'Someone'), 'avatar_path', p.avatar_path)
  FROM public.profiles p WHERE p.id = p_user_id;
$$;

CREATE FUNCTION public.get_project_decisions(p_project_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_authenticated();
  p public.projects%rowtype;
  v_creator boolean;
  v_member boolean;
  v_may_fund boolean;
  v_funding jsonb;
  v_payments jsonb;
BEGIN
  PERFORM public.assert_may_view_project(p_project_id, v_user);
  IF public._project_has_due(p_project_id) THEN
    PERFORM public._project_lock(p_project_id);
    PERFORM public._project_expire_due(p_project_id);
  END IF;
  SELECT * INTO p FROM public.projects WHERE id = p_project_id;
  v_creator := p.creator_id = v_user;
  v_member := v_creator OR public.project_is_contributor(p.id, v_user);
  v_may_fund := public.project_may_fund(p.id, v_user);

  SELECT coalesce(jsonb_agg(x.row ORDER BY x.live DESC, x.created_at DESC), '[]'::jsonb) INTO v_funding
  FROM (
    SELECT o.created_at, o.status IN ('open', 'funded') AS live, jsonb_build_object(
      'id', o.id, 'kind', o.kind, 'status', o.status, 'assignment_id', o.assignment_id,
      'worker', public._project_person(a.worker_id),
      'target', CASE WHEN o.kind = 'removal' THEN public._project_person(o.target_user_id) END,
      'reason', CASE WHEN v_member THEN o.reason END,
      'settlement', CASE WHEN v_member THEN o.settlement END,
      'amount_kobo', o.amount_kobo,
      'committed_kobo', public._project_committed_kobo(o.id),
      'deadline_at', o.deadline_at, 'accept_by_at', o.accept_by_at, 'created_at', o.created_at,
      'participants', CASE WHEN v_member OR v_may_fund THEN (
        SELECT coalesce(jsonb_agg(public._project_person(c.contributor_id) || jsonb_build_object(
          'amount_kobo', c.amount_kobo, 'status', c.status, 'at', c.updated_at)
          ORDER BY c.created_at), '[]'::jsonb)
        FROM public.project_commitments c WHERE c.obligation_id = o.id) ELSE '[]'::jsonb END,
      'my_commitment_kobo', (SELECT coalesce(sum(c.amount_kobo), 0) FROM public.project_commitments c
        WHERE c.obligation_id = o.id AND c.contributor_id = v_user AND c.status = 'reserved'),
      'may_commit', o.status = 'open' AND v_may_fund
        AND a.worker_id IS DISTINCT FROM v_user AND o.target_user_id IS DISTINCT FROM v_user,
      'may_accept', v_creator AND o.kind = 'worker_fee' AND o.status = 'funded',
      'may_cancel', v_creator AND o.status IN ('open', 'funded')
    ) AS row
    FROM public.project_funding_obligations o
    LEFT JOIN public.project_assignments a ON a.id = o.assignment_id
    WHERE o.project_id = p.id
      AND (o.target_user_id IS DISTINCT FROM v_user)
      AND (v_member OR v_may_fund OR a.worker_id = v_user)
  ) x;

  SELECT coalesce(jsonb_agg(x.row ORDER BY x.live DESC, x.created_at DESC), '[]'::jsonb) INTO v_payments
  FROM (
    SELECT d.created_at, d.status = 'open' AS live, jsonb_build_object(
      'id', d.id, 'status', d.status, 'assignment_id', d.assignment_id,
      'worker', public._project_person(a.worker_id),
      'submission', CASE WHEN v_member OR a.worker_id = v_user THEN
        jsonb_build_object('note', s.note, 'submitted_at', s.created_at) END,
      'total_kobo', o.amount_kobo, 'closes_at', d.closes_at, 'resolved_at', d.resolved_at,
      'votes', (SELECT coalesce(jsonb_agg(public._project_person(v.voter_id)
          || jsonb_build_object('vote', v.vote) ORDER BY v.voter_id), '[]'::jsonb)
        FROM public.project_payment_votes v WHERE v.decision_id = d.id),
      'may_vote', d.status = 'open' AND d.closes_at > now() AND EXISTS (
        SELECT 1 FROM public.project_payment_votes v
        WHERE v.decision_id = d.id AND v.voter_id = v_user AND v.vote IS NULL)
    ) AS row
    FROM public.project_payment_decisions d
    JOIN public.project_assignments a ON a.id = d.assignment_id
    JOIN public.project_funding_obligations o ON o.id = d.obligation_id
    JOIN public.project_assignment_submissions s ON s.id = d.submission_id
    WHERE d.project_id = p.id
      AND (v_creator OR a.worker_id = v_user OR EXISTS (
        SELECT 1 FROM public.project_payment_votes v WHERE v.decision_id = d.id AND v.voter_id = v_user))
  ) x;

  RETURN jsonb_build_object(
    'viewer_id', v_user, 'viewer_is_creator', v_creator, 'project_status', p.status,
    'min_contribution_kobo', p.min_contribution_kobo, 'funding', v_funding, 'payments', v_payments);
END;
$$;

CREATE FUNCTION public.get_project_finances(p_project_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_authenticated();
  p public.projects%rowtype;
  m record;
BEGIN
  SELECT * INTO p FROM public.projects WHERE id = p_project_id;
  IF p.id IS NULL OR NOT (p.creator_id = v_user OR public.project_is_contributor(p.id, v_user)) THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;
  SELECT * INTO m FROM public._project_money(p.id);

  RETURN jsonb_build_object(
    'budget_kobo', p.budget_total_kobo,
    'contributed_kobo', m.contributed, 'reserved_kobo', m.reserved, 'secured_kobo', m.secured,
    'paid_out_kobo', m.paid_out, 'fees_kobo', m.fees, 'refunded_kobo', m.refunded,
    'obligations', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', o.id, 'kind', o.kind, 'status', o.status, 'amount_kobo', o.amount_kobo,
        'committed_kobo', public._project_committed_kobo(o.id),
        'assignment_status', a.status,
        'subject', public._project_person(coalesce(a.worker_id, o.target_user_id)),
        'created_at', o.created_at,
        'contributions', (SELECT coalesce(jsonb_agg(public._project_person(c.contributor_id)
            || jsonb_build_object('id', c.id, 'amount_kobo', c.amount_kobo, 'status', c.status,
              'at', c.updated_at) ORDER BY c.created_at), '[]'::jsonb)
          FROM public.project_commitments c WHERE c.obligation_id = o.id)
      ) ORDER BY o.created_at DESC), '[]'::jsonb)
      FROM public.project_funding_obligations o
      LEFT JOIN public.project_assignments a ON a.id = o.assignment_id
      WHERE o.project_id = p.id),
    'transactions', (SELECT coalesce(jsonb_agg(x.row ORDER BY x.created_at DESC), '[]'::jsonb)
      FROM (
        SELECT wt.created_at, jsonb_build_object('id', wt.id, 'type', wt.type,
          'description', wt.description, 'created_at', wt.created_at,
          'name', public._project_person(wt.user_id) ->> 'name',
          'amount_kobo', CASE
            WHEN wt.type = 'service_fee' THEN (wt.metadata ->> 'platform_delta_kobo')::bigint
            WHEN wt.type = 'project_assignment_payout' THEN (wt.metadata ->> 'available_delta_kobo')::bigint
            ELSE abs((wt.metadata ->> 'locked_delta_kobo')::bigint) END) AS row
        FROM public.wallet_transactions wt
        WHERE wt.project_id = p.id
        ORDER BY wt.created_at DESC
        LIMIT 200) x)
  );
END;
$$;

CREATE FUNCTION public.get_project_contributors(p_project_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_user uuid := public.assert_authenticated();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id = p_project_id AND creator_id = v_user) THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;

  RETURN (
    WITH people AS (
      SELECT user_id FROM public.project_contributors WHERE project_id = p_project_id
      UNION SELECT contributor_id FROM public.project_commitments WHERE project_id = p_project_id
      UNION SELECT invitee_id FROM public.project_contributor_invitations WHERE project_id = p_project_id
    )
    SELECT coalesce(jsonb_agg(public._project_person(u.user_id) || jsonb_build_object(
      'is_creator', u.user_id = v_user,
      'status', coalesce(m.status::text,
        CASE WHEN i.invitee_id IS NOT NULL THEN 'invited' ELSE 'pending' END),
      'joined_at', m.joined_at,
      'removed_at', m.removed_at,
      'total_kobo', t.secured + t.paid,
      'secured_kobo', t.secured, 'reserved_kobo', t.reserved,
      'paid_kobo', t.paid, 'refunded_kobo', t.refunded,
      'obligations', (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'obligation_id', o.id, 'kind', o.kind,
          'label', public._project_person(coalesce(a.worker_id, o.target_user_id)) ->> 'name',
          'amount_kobo', c.amount_kobo, 'status', c.status, 'at', c.updated_at)
          ORDER BY c.created_at DESC), '[]'::jsonb)
        FROM public.project_commitments c
        JOIN public.project_funding_obligations o ON o.id = c.obligation_id
        LEFT JOIN public.project_assignments a ON a.id = o.assignment_id
        WHERE c.project_id = p_project_id AND c.contributor_id = u.user_id),
      'votes', (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'worker', public._project_person(a.worker_id) ->> 'name',
          'vote', v.vote, 'status', d.status, 'at', coalesce(v.voted_at, d.created_at))
          ORDER BY d.created_at DESC), '[]'::jsonb)
        FROM public.project_payment_votes v
        JOIN public.project_payment_decisions d ON d.id = v.decision_id
        JOIN public.project_assignments a ON a.id = d.assignment_id
        WHERE d.project_id = p_project_id AND v.voter_id = u.user_id),
      'history', (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'summary', e.summary, 'type', e.event_type, 'at', e.created_at)
          ORDER BY e.created_at DESC), '[]'::jsonb)
        FROM public.project_events e
        WHERE e.project_id = p_project_id AND e.subject_user_id = u.user_id),
      'transactions', (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'id', wt.id, 'type', wt.type, 'description', wt.description, 'at', wt.created_at,
          'amount_kobo', abs((wt.metadata ->> 'locked_delta_kobo')::bigint))
          ORDER BY wt.created_at DESC), '[]'::jsonb)
        FROM public.wallet_transactions wt
        WHERE wt.project_id = p_project_id AND wt.user_id = u.user_id
          AND wt.type IN ('project_commitment', 'project_release', 'project_settlement'))
    ) ORDER BY t.secured + t.paid DESC, u.user_id), '[]'::jsonb)
    FROM people u
    LEFT JOIN public.project_contributors m ON m.project_id = p_project_id AND m.user_id = u.user_id
    LEFT JOIN public.project_contributor_invitations i
      ON i.project_id = p_project_id AND i.invitee_id = u.user_id
    CROSS JOIN LATERAL (
      SELECT
        coalesce(sum(amount_kobo) FILTER (WHERE status = 'secured'), 0) AS secured,
        coalesce(sum(amount_kobo) FILTER (WHERE status = 'reserved'), 0) AS reserved,
        coalesce(sum(amount_kobo) FILTER (WHERE status = 'paid'), 0) AS paid,
        coalesce(sum(amount_kobo) FILTER (WHERE status = 'refunded'), 0) AS refunded
      FROM public.project_commitments
      WHERE project_id = p_project_id AND contributor_id = u.user_id
    ) t
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.list_project_activity(
  p_project_id uuid, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0)
RETURNS TABLE(event_at timestamptz, event_type text, summary text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
#variable_conflict use_column
DECLARE
  v_user uuid := public.assert_authenticated();
  v_member boolean;
BEGIN
  PERFORM public.assert_may_view_project(p_project_id, v_user);
  SELECT p.creator_id = v_user OR public.project_is_contributor(p.id, v_user)
  INTO v_member FROM public.projects p WHERE p.id = p_project_id;
  RETURN QUERY
  SELECT e.created_at, e.event_type, e.summary
  FROM public.project_events e
  WHERE e.project_id = p_project_id
    AND (v_member OR e.is_public OR e.subject_user_id = v_user OR e.actor_id = v_user)
  ORDER BY e.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 30), 1), 100)
  OFFSET greatest(coalesce(p_offset, 0), 0);
END;
$$;

-- The signed-in user's money currently held for projects (wallet "locked" detail).
CREATE FUNCTION public.list_my_project_commitments()
RETURNS TABLE(project_id uuid, project_title text, label text, amount_kobo bigint,
  status public.project_commitment_status)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
#variable_conflict use_column
DECLARE
  v_user uuid := public.assert_authenticated();
BEGIN
  RETURN QUERY
  SELECT c.project_id, p.title,
    CASE o.kind WHEN 'removal' THEN 'Contributor removal'
      ELSE public._project_name(a.worker_id, 'Worker') || '''s fee' END,
    c.amount_kobo, c.status
  FROM public.project_commitments c
  JOIN public.projects p ON p.id = c.project_id
  JOIN public.project_funding_obligations o ON o.id = c.obligation_id
  LEFT JOIN public.project_assignments a ON a.id = o.assignment_id
  WHERE c.contributor_id = v_user AND c.status IN ('reserved', 'secured')
  ORDER BY c.updated_at DESC;
END;
$$;

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_projects(
  p_query text DEFAULT '', p_filter text DEFAULT 'all', p_limit integer DEFAULT 25, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer;
  v_items jsonb;
BEGIN
  PERFORM public.admin_require_permission('requests');
  SELECT count(*)::int INTO v_total FROM public.projects p
  WHERE (v_q = '' OR lower(p.title) LIKE '%' || v_q || '%' OR p.id::text = v_q)
    AND (p_filter NOT IN ('live', 'closed') OR p.status::text = p_filter);

  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC), '[]'::jsonb) INTO v_items
  FROM (
    SELECT p.id, p.title, p.status::text AS status, p.funding_visibility::text AS funding_visibility,
      p.budget_total_kobo, p.funding_deadline_at, p.created_at, pr.display_name AS creator_name,
      pr.id AS creator_id, m.contributed AS contributed_total_kobo
    FROM public.projects p
    JOIN public.profiles pr ON pr.id = p.creator_id
    CROSS JOIN LATERAL public._project_money(p.id) m
    WHERE (v_q = '' OR lower(p.title) LIKE '%' || v_q || '%' OR p.id::text = v_q)
      AND (p_filter NOT IN ('live', 'closed') OR p.status::text = p_filter)
    ORDER BY p.created_at DESC LIMIT v_limit OFFSET v_offset
  ) x;
  RETURN jsonb_build_object('total', v_total, 'limit', v_limit, 'offset', v_offset, 'items', v_items);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_project(p_project_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_row jsonb;
BEGIN
  PERFORM public.admin_require_permission('requests');
  SELECT jsonb_build_object('id', p.id, 'title', p.title, 'description', p.description,
    'status', p.status::text, 'funding_visibility', p.funding_visibility::text,
    'budget_total_kobo', p.budget_total_kobo, 'min_contribution_kobo', p.min_contribution_kobo,
    'funding_deadline_at', p.funding_deadline_at, 'created_at', p.created_at, 'closed_at', p.closed_at,
    'creator_id', p.creator_id, 'creator_name', pr.display_name)
  INTO v_row
  FROM public.projects p JOIN public.profiles pr ON pr.id = p.creator_id WHERE p.id = p_project_id;
  IF v_row IS NULL THEN
    RAISE EXCEPTION 'project not found' USING errcode = 'P0002';
  END IF;

  PERFORM public.admin_record_audit_event('project_view', 'project'::public.admin_audit_entity_type,
    p_project_id, NULL, 'project-view:' || p_project_id::text || ':' || gen_random_uuid()::text,
    jsonb_build_object('action', 'read_detail'));

  RETURN jsonb_build_object(
    'project', v_row,
    'money', (SELECT to_jsonb(m) FROM public._project_money(p_project_id) m),
    'obligation_count', (SELECT count(*) FROM public.project_funding_obligations WHERE project_id = p_project_id),
    'assignments', (SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC), '[]'::jsonb) FROM (
      SELECT pa.id, pa.status::text AS status, pa.worker_id, pw.display_name AS worker_name,
        pa.created_at, pa.accepted_at
      FROM public.project_assignments pa LEFT JOIN public.profiles pw ON pw.id = pa.worker_id
      WHERE pa.project_id = p_project_id ORDER BY pa.created_at DESC LIMIT 30) a),
    'disputes', (SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.created_at DESC), '[]'::jsonb) FROM (
      SELECT x.id, x.assignment_id, x.status::text AS status, left(x.description, 280) AS description,
        x.created_at, x.reported_by
      FROM public.project_assignment_disputes x
      JOIN public.project_assignments pa ON pa.id = x.assignment_id
      WHERE pa.project_id = p_project_id ORDER BY x.created_at DESC LIMIT 30) d));
END;
$$;

-- ---------------------------------------------------------------------------
-- Push and grants
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_def text;
BEGIN
  SELECT pg_get_functiondef('public.notification_type_should_push(public.notification_type)'::regprocedure)
  INTO v_def;
  EXECUTE replace(v_def, '''project_vote_failed''::public.notification_type',
    $q$'project_vote_failed'::public.notification_type,
      'project_offer_received'::public.notification_type,
      'project_funding_opened'::public.notification_type,
      'project_funding_reached'::public.notification_type,
      'project_funding_expired'::public.notification_type,
      'project_work_update'::public.notification_type,
      'project_vote_reminder'::public.notification_type,
      'project_membership'::public.notification_type,
      'project_closed'::public.notification_type$q$);
END;
$$;

DO $$
DECLARE
  r record;
  -- Signed-in users may call these. Everything else touched here is internal.
  v_client text[] := ARRAY[
    'respond_to_project', 'withdraw_project_response', 'reject_project_worker_response',
    'accept_project_worker_response', 'fund_and_accept_project_worker', 'open_project_worker_funding',
    'set_project_commitment', 'cancel_project_funding_decision', 'start_project_assignment',
    'begin_project_assignment_submission', 'complete_project_assignment_submission',
    'discard_project_assignment_submission_drafts', 'request_project_assignment_revision',
    'open_project_payment_vote', 'cast_project_payment_vote', 'report_project_assignment_problem',
    'preview_project_contributor_removal', 'start_project_contributor_removal',
    'unblock_project_contributor', 'get_project_closure_blockers', 'close_project', 'create_project',
    'update_project', 'cancel_project', 'invite_project_contributor', 'get_project',
    'list_my_created_projects', 'list_project_responses', 'list_project_assignments',
    'list_my_project_assignments', 'list_project_assignment_submissions', 'get_project_assignment',
    'get_project_decisions', 'get_project_finances', 'get_project_contributors', 'list_project_activity',
    'list_my_project_commitments', 'admin_list_projects', 'admin_get_project'];
  v_anon text[] := ARRAY['browse_project', 'browse_open_projects', 'search_projects'];
  v_internal text[] := ARRAY[
    'trg_project_events_immutable', 'project_is_contributor', 'project_is_blocked', 'project_may_fund',
    'project_assignment_open_payment_decision_id', 'project_assignment_pending_submission_id',
    'project_assignment_submission_assert_may_submit', 'project_worker_response_awaiting_creator_review',
    'project_allows_creator_edit', 'assert_may_view_project', 'assert_may_view_project_assignment',
    'assert_guest_may_view_project', 'run_project_maintenance'];
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND (p.proname = ANY (v_client || v_anon || v_internal) OR p.proname LIKE '\_project\_%')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    IF r.proname = ANY (v_client) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.sig);
    ELSIF r.proname = ANY (v_anon) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated, service_role', r.sig);
    ELSIF r.proname = 'run_project_maintenance' THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
    END IF;
  END LOOP;
END;
$$;
