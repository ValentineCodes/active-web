-- pgTAP fixtures call update_project without video args.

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
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT public.update_project(
    $1::uuid,
    $2::text,
    $3::text,
    $4::text,
    NULL::text,
    NULL::text,
    NULL::integer,
    $5::uuid[],
    $6::public.project_funding_visibility,
    $7::numeric,
    $8::numeric,
    $9::numeric,
    $10::date,
    $11::time without time zone,
    $12::text,
    $13::double precision,
    $14::double precision,
    $15::text
  );
$$;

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