-- Project creator edit/cancel gates (no responses, no contributions).

begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

-- Same positional shape the older fixtures used; the minimum-target argument no longer exists.
create function pg_temp.create_project_for_tests(
  p_title text, p_description text, p_attachment text, p_tags uuid[],
  p_visibility public.project_funding_visibility, p_budget numeric, p_unused numeric, p_min numeric,
  p_date date, p_time time, p_tz text, p_lat double precision, p_lng double precision, p_label text
) returns uuid language sql as $$
  select public.create_project(p_title, p_description, p_attachment, null, null, null, p_tags, p_visibility,
    p_budget, p_min, p_date, p_time, p_tz, p_lat, p_lng, p_label)
$$;

create function pg_temp.make_user(p_id uuid, p_name text, p_phone text)
returns text language plpgsql as $$
begin
  insert into auth.users (
    instance_id, id, aud, role, phone, phone_confirmed_at, created_at, updated_at
  ) values (
    '00000000-0000-0000-0000-000000000000',
    p_id, 'authenticated', 'authenticated', p_phone, now(), now(), now()
  );
  update public.profiles
  set display_name = p_name,
      avatar_path = p_id::text || '/avatar.jpg',
      avatar_captured_in_app = true
  where id = p_id;
  return p_name;
end;
$$;

create function pg_temp.act_as(p_id uuid)
returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  return p_id::text;
end;
$$;

select pg_temp.make_user('e1111111-1111-1111-1111-111111111111', 'Creator', '+2348000009101') as _ \gset
select pg_temp.make_user('e2222222-2222-2222-2222-222222222222', 'Worker', '+2348000009102') as _ \gset

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok($$select public.start_premium_trial()$$, 'premium');

select pg_temp.create_project_for_tests(
  'Editable project',
  'desc',
  null,
  '{}'::uuid[],
  'public'::public.project_funding_visibility,
  10000,
  5000,
  1000,
  (current_date + 10),
  null,
  'Africa/Lagos', 6.5244, 3.3792, 'Lagos, Nigeria'
) as project_id \gset

select is(
  (select is_editable from public.get_project(:'project_id'::uuid)),
  true,
  'fresh project is_editable for creator'
);

select lives_ok(
  format(
    $$select public.update_project(
      %L::uuid,
      'Updated title',
      'updated desc',
      null, null, null, null,
      '{}'::uuid[],
      'public'::public.project_funding_visibility,
      12000,
      1000,
      %L::date,
      null,
      'Africa/Lagos',
      6.5244,
      3.3792,
      'Lagos, Nigeria'
    )$$,
    :'project_id',
    current_date + 12
  ),
  'update_project succeeds with no responses or contributions'
);

select is(
  (select title from public.get_project(:'project_id'::uuid)),
  'Updated title',
  'title updated'
);

select lives_ok(
  format($$select public.cancel_project(%L::uuid)$$, :'project_id'),
  'cancel_project succeeds'
);

select throws_ok(
  format($$select public.get_project(%L::uuid)$$, :'project_id'),
  'P0002',
  null,
  'cancelled project row is deleted'
);

select pg_temp.create_project_for_tests(
  'Blocked project',
  'desc',
  null,
  '{}'::uuid[],
  'public'::public.project_funding_visibility,
  10000,
  5000,
  1000,
  (current_date + 10),
  null,
  'Africa/Lagos', 6.5244, 3.3792, 'Lagos, Nigeria'
) as blocked_project_id \gset

select pg_temp.act_as('e2222222-2222-2222-2222-222222222222') as _ \gset

select lives_ok(
  format(
    $$select public.respond_to_project(
      %L::uuid,
      'hello',
      8000,
      3,
      'days'::public.delivery_duration_unit
    )$$,
    :'blocked_project_id'
  ),
  'worker responds'
);

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset

select is(
  (select is_editable from public.get_project(:'blocked_project_id'::uuid)),
  false,
  'not editable after response'
);

select throws_ok(
  format(
    $$select public.update_project(
      %L::uuid,
      'Nope',
      'nope',
      null, null, null, null,
      '{}'::uuid[],
      'public'::public.project_funding_visibility,
      10000,
      1000,
      %L::date,
      null,
      'Africa/Lagos',
      6.5244,
      3.3792,
      'Lagos, Nigeria'
    )$$,
    :'blocked_project_id',
    current_date + 10
  ),
  '55000',
  null,
  'update blocked after response'
);

select throws_ok(
  format($$select public.cancel_project(%L::uuid)$$, :'blocked_project_id'),
  '55000',
  null,
  'cancel blocked after response'
);

select * from finish();
rollback;