-- PostgREST cannot disambiguate create_project when a short pgTAP wrapper shares the same name
-- (PGRST203). Keep one RPC for clients; tests use create_project_for_tests.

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
  time without time zone,
  text,
  double precision,
  double precision,
  text
);

CREATE OR REPLACE FUNCTION public.create_project_for_tests(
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
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT public.create_project(
    $1::text,
    $2::text,
    $3::text,
    NULL::text,
    NULL::text,
    NULL::integer,
    $4::uuid[],
    $5::public.project_funding_visibility,
    $6::numeric,
    $7::numeric,
    $8::numeric,
    $9::date,
    $10::time without time zone,
    $11::text,
    $12::double precision,
    $13::double precision,
    $14::text,
    NULL::uuid
  );
$$;

REVOKE ALL ON FUNCTION public.create_project_for_tests(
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
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_project_for_tests(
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
) TO authenticated, service_role;