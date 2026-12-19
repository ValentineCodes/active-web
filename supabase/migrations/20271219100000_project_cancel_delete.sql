-- Creator cancel removes the project row when still pre-engagement (no contributions / assignments).
-- Drops cancelled shells from profile lists; cleans historical cancelled rows with nothing attached.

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

  IF NOT public.project_allows_creator_edit(
    v_project.status,
    v_project.funding_status,
    v_project.funding_deadline_at,
    p_project_id
  ) THEN
    RAISE EXCEPTION 'this project can no longer be cancelled' USING errcode = '55000';
  END IF;

  DELETE FROM public.projects p
  WHERE p.id = p_project_id
    AND p.creator_id = v_user_id
    AND p.status = 'live'::public.project_status
    AND p.funding_status = 'open'::public.project_funding_status
    AND p.funding_deadline_at > now()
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

-- Remove abandoned cancelled projects and hide any remaining cancelled rows from profile.
DELETE FROM public.projects p
WHERE p.status = 'cancelled'::public.project_status
  AND NOT EXISTS (
    SELECT 1 FROM public.project_contributions pc WHERE pc.project_id = p.id
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.project_assignments a
    WHERE a.project_id = p.id
      AND a.status <> 'cancelled'::public.project_assignment_status
  );

CREATE OR REPLACE FUNCTION public.list_my_created_projects(
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  project_id uuid,
  title text,
  status public.project_status,
  funding_status public.project_funding_status,
  funding_deadline_at timestamptz,
  budget_total_kobo bigint,
  contributed_total_kobo bigint,
  contributor_count integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_user_id uuid := public.assert_authenticated();
  v_limit integer := LEAST(GREATEST(coalesce(p_limit, 20), 1), 50);
  v_offset integer := GREATEST(coalesce(p_offset, 0), 0);
BEGIN
  RETURN QUERY
  SELECT
    p.id,
    p.title,
    p.status,
    p.funding_status,
    p.funding_deadline_at,
    p.budget_total_kobo,
    pool.contributed_total_kobo,
    coalesce(contrib.contributor_count, 0)
  FROM public.projects p
  JOIN public.project_funding_pools pool ON pool.project_id = p.id
  LEFT JOIN LATERAL (
    SELECT count(DISTINCT pc.contributor_id)::int AS contributor_count
    FROM public.project_contributions pc
    WHERE pc.project_id = p.id
  ) contrib ON true
  WHERE p.creator_id = v_user_id
    AND p.status <> 'cancelled'::public.project_status
  ORDER BY p.created_at DESC
  LIMIT v_limit
  OFFSET v_offset;
END;
$$;

GRANT EXECUTE ON FUNCTION public.cancel_project(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_created_projects(integer, integer) TO authenticated;