-- Project work the viewer is part of right now, as worker or as project owner. Drives the
-- floating "active now" button on Home, which requests already feed for both sides.
CREATE OR REPLACE FUNCTION public.list_my_active_project_work()
RETURNS TABLE (
  assignment_id uuid,
  project_id uuid,
  project_title text,
  status public.project_assignment_status,
  is_worker boolean,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_user uuid := public.assert_authenticated();
BEGIN
  RETURN QUERY
  SELECT a.id, a.project_id, p.title, a.status, a.worker_id = v_user, a.updated_at
  FROM public.project_assignments a
  JOIN public.projects p ON p.id = a.project_id
  WHERE (a.worker_id = v_user OR p.creator_id = v_user)
    AND a.status IN ('accepted', 'commenced')
  ORDER BY a.updated_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.list_my_active_project_work() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_active_project_work() TO authenticated;
