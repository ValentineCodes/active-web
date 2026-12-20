-- list_open_project_vote_proposals for Decisions tab

begin;

create extension if not exists pgtap with schema extensions;

select plan(3);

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

select pg_temp.make_user('f1111111-1111-1111-1111-111111111111', 'List Creator', '+2348000009001') as _ \gset
select pg_temp.make_user('f2222222-2222-2222-2222-222222222222', 'List Worker', '+2348000009002') as _ \gset
select pg_temp.make_user('f3333333-3333-3333-3333-333333333333', 'List Backer', '+2348000009003') as _ \gset

select pg_temp.act_as('f1111111-1111-1111-1111-111111111111') as _ \gset
select public.start_premium_trial() as _ \gset

select public.create_project_for_tests(
  'List votes project',
  'Decisions tab list',
  null,
  '{}'::uuid[],
  'public'::public.project_funding_visibility,
  30000,
  10000,
  1000,
  (current_date + 14),
  null,
  'Africa/Lagos', 6.5244, 3.3792, 'Lagos, Nigeria'
) as project_id \gset

select set_config('role', 'postgres', true);
select public.wallet_record_deposit(
  'f1111111-1111-1111-1111-111111111111'::uuid,
  25000000,
  'list-creator-wallet',
  'list-creator-wallet-ref'
);
select public.wallet_record_deposit(
  'f3333333-3333-3333-3333-333333333333'::uuid,
  15000000,
  'list-backer-wallet',
  'list-backer-wallet-ref'
);

select pg_temp.act_as('f1111111-1111-1111-1111-111111111111') as _ \gset
select public.contribute_to_project(:'project_id'::uuid, 10000, 'list-c1') as _ \gset

select pg_temp.act_as('f3333333-3333-3333-3333-333333333333') as _ \gset
select public.contribute_to_project(:'project_id'::uuid, 20000, 'list-b1') as _ \gset

select pg_temp.act_as('f2222222-2222-2222-2222-222222222222') as _ \gset
select public.start_premium_trial() as _ \gset

select pg_temp.act_as('f2222222-2222-2222-2222-222222222222') as _ \gset
select public.respond_to_project(
  :'project_id'::uuid,
  'Worker note for list test.',
  5500,
  10,
  'days'::public.delivery_duration_unit
) as assignment_id \gset

select pg_temp.act_as('f1111111-1111-1111-1111-111111111111') as _ \gset
select public.propose_project_vote_accept_worker_response(:'assignment_id'::uuid) as proposal_id \gset

select is(
  (select count(*)::int from public.list_open_project_vote_proposals(:'project_id'::uuid)),
  1,
  'creator sees one open decision'
);

select pg_temp.act_as('f3333333-3333-3333-3333-333333333333') as _ \gset
select is(
  (select count(*)::int from public.list_open_project_vote_proposals(:'project_id'::uuid)),
  1,
  'funded backer sees one open decision'
);

select is(
  (
    select yes_weight_kobo
    from public.list_open_project_vote_proposals(:'project_id'::uuid)
    limit 1
  ),
  0::bigint,
  'cast yes weight is zero before ballots'
);

select * from finish();
rollback;