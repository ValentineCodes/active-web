-- Contributor governance votes

begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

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

create function pg_temp.act_as_owner()
returns text language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  return 'postgres';
end;
$$;

select pg_temp.make_user('e1111111-1111-1111-1111-111111111111', 'Gov Creator', '+2348000008001') as _ \gset
select pg_temp.make_user('e2222222-2222-2222-2222-222222222222', 'Gov Worker', '+2348000008002') as _ \gset
select pg_temp.make_user('e3333333-3333-3333-3333-333333333333', 'Gov Backer', '+2348000008003') as _ \gset

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok($$select public.start_premium_trial()$$, 'premium creator');

select public.create_project(
  'Governance project',
  'Vote flow',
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

select pg_temp.act_as_owner() as _ \gset
select lives_ok(
  $$select public.wallet_record_deposit(
    'e1111111-1111-1111-1111-111111111111'::uuid,
    25000000,
    'gov-creator-wallet',
    'gov-creator-wallet-ref'
  )$$,
  'fund creator wallet'
);
select lives_ok(
  $$select public.wallet_record_deposit(
    'e3333333-3333-3333-3333-333333333333'::uuid,
    15000000,
    'gov-backer-wallet',
    'gov-backer-wallet-ref'
  )$$,
  'fund backer wallet'
);

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok(
  format('select public.contribute_to_project(%L::uuid, 10000, %L)', :'project_id', 'gov-c1'),
  'creator funds minimum'
);

select pg_temp.act_as('e3333333-3333-3333-3333-333333333333') as _ \gset
select lives_ok(
  format('select public.contribute_to_project(%L::uuid, 20000, %L)', :'project_id', 'gov-b1'),
  'external backer contributes majority'
);

select ok(
  public.project_requires_contributor_governance(:'project_id'::uuid),
  'governance required when external contributor funded'
);

select pg_temp.act_as('e2222222-2222-2222-2222-222222222222') as _ \gset
select lives_ok($$select public.start_premium_trial()$$, 'premium worker');
select public.respond_to_project(
  :'project_id'::uuid,
  'I will deliver.',
  6000,
  2,
  'weeks'::public.delivery_duration_unit
) as response_assignment_id \gset

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset

select public.propose_project_vote_accept_worker_response(:'response_assignment_id'::uuid) as accept_proposal_id \gset

select pg_temp.act_as('e3333333-3333-3333-3333-333333333333') as _ \gset
select lives_ok(
  format('select public.cast_project_vote_ballot(%L::uuid, false)', :'accept_proposal_id'),
  'backer votes no'
);

select pg_temp.act_as_owner() as _ \gset
update public.project_vote_proposals
set closes_at = now() - interval '1 minute'
where id = :'accept_proposal_id'::uuid;

select is(
  public.close_due_project_vote_proposals(10),
  1,
  'scheduler closes due accept vote'
);

select is(
  (select status::text from public.project_vote_proposals where id = :'accept_proposal_id'::uuid),
  'failed',
  'accept vote fails on weighted no'
);

select is(
  (select status::text from public.project_assignments where id = :'response_assignment_id'::uuid),
  'offered',
  'assignment still not accepted after failed vote'
);

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset

-- Pass path: new worker response + default yes
select pg_temp.act_as('e2222222-2222-2222-2222-222222222222') as _ \gset
select public.respond_to_project(
  :'project_id'::uuid,
  'Revised offer.',
  5500,
  10,
  'days'::public.delivery_duration_unit
) as pass_assignment_id \gset

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset
select public.propose_project_vote_accept_worker_response(:'pass_assignment_id'::uuid) as pass_proposal_id \gset

select pg_temp.act_as_owner() as _ \gset
update public.project_vote_proposals
set closes_at = now() - interval '1 minute'
where id = :'pass_proposal_id'::uuid;

select is(
  public.close_due_project_vote_proposals(10),
  1,
  'close pass proposal'
);

select is(
  (select status::text from public.project_vote_proposals where id = :'pass_proposal_id'::uuid),
  'passed',
  'default yes passes accept vote'
);

select is(
  (select status::text from public.project_assignments where id = :'pass_assignment_id'::uuid),
  'accepted',
  'assignment accepted after passed vote'
);

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset
select ok(
  (select reservation_secured from public.get_project_assignment(:'pass_assignment_id'::uuid)),
  'reservation secured after passed accept vote'
);

-- Release payment governance
select pg_temp.act_as('e2222222-2222-2222-2222-222222222222') as _ \gset
select lives_ok(
  format('select public.start_project_assignment(%L::uuid)', :'pass_assignment_id'),
  'worker starts'
);

select lives_ok(
  format(
    'select public.submit_project_assignment_work(%L::uuid, null, %L)',
    :'pass_assignment_id',
    'Done'
  ),
  'worker submits'
);

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset
select throws_ok(
  format(
    'select public.approve_and_payout_project_assignment(%L::uuid, null, %L)',
    :'pass_assignment_id',
    'blocked-release'
  ),
  '55000',
  null,
  'direct payout blocked under governance'
);

select public.propose_project_vote_release_payment(
  :'pass_assignment_id'::uuid,
  null,
  'gov-release-key'
) as release_proposal_id \gset

select pg_temp.act_as_owner() as _ \gset
update public.project_vote_proposals
set closes_at = now() - interval '1 minute'
where id = :'release_proposal_id'::uuid;

select is(
  public.close_due_project_vote_proposals(10),
  1,
  'close release vote'
);

select is(
  (select status::text from public.project_vote_proposals where id = :'release_proposal_id'::uuid),
  'passed',
  'release vote passes with default yes'
);

select cmp_ok(
  (
    select coalesce(r.released_kobo, 0)
    from public.project_assignment_reservations r
    where r.assignment_id = :'pass_assignment_id'::uuid
  ),
  '>',
  0::bigint,
  'payment released after passed release vote'
);

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset
select throws_ok(
  format('select public.accept_project_worker_response(%L::uuid)', :'response_assignment_id'),
  '55000',
  null,
  'direct accept blocked under governance'
);

select * from finish();

rollback;