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
select pg_temp.make_user('e4444444-4444-4444-4444-444444444444', 'Cap Worker', '+2348000008004') as _ \gset
select pg_temp.make_user('e5555555-5555-5555-5555-555555555555', 'Late Backer', '+2348000008005') as _ \gset

-- Accept vote window capped at funding deadline when raise is open (isolated project)
select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok($$select public.start_premium_trial()$$, 'premium creator for cap project');

select public.create_project_for_tests(
  'Cap vote window',
  null,
  null,
  '{}'::uuid[],
  'public'::public.project_funding_visibility,
  40000,
  10000,
  1000,
  (current_date + 2),
  null,
  'Africa/Lagos', 6.5244, 3.3792, 'Lagos, Nigeria'
) as cap_project_id \gset

select pg_temp.act_as_owner() as _ \gset
select lives_ok(
  format(
    $$update public.projects set funding_deadline_at = now() + interval '12 hours' where id = %L::uuid$$,
    :'cap_project_id'
  ),
  'set cap project funding deadline twelve hours ahead'
);

select lives_ok(
  $$select public.wallet_record_deposit(
    'e1111111-1111-1111-1111-111111111111'::uuid,
    25000000,
    'cap-creator-wallet',
    'cap-creator-wallet-ref'
  )$$,
  'seed cap creator wallet'
);
select lives_ok(
  $$select public.wallet_record_deposit(
    'e3333333-3333-3333-3333-333333333333'::uuid,
    10000000,
    'cap-backer',
    'cap-backer-ref'
  )$$,
  'seed cap backer wallet'
);

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok(
  format('select public.contribute_to_project(%L::uuid, 10000, %L)', :'cap_project_id', 'cap-creator'),
  'creator partial so raise stays open'
);

select pg_temp.act_as('e3333333-3333-3333-3333-333333333333') as _ \gset
select lives_ok(
  format('select public.contribute_to_project(%L::uuid, 20000, %L)', :'cap_project_id', 'cap-ext'),
  'external backer triggers governance'
);

select pg_temp.act_as('e4444444-4444-4444-4444-444444444444') as _ \gset
select lives_ok($$select public.start_premium_trial()$$, 'premium cap worker');
select public.respond_to_project(
  :'cap_project_id'::uuid,
  'Cap test response.',
  4000,
  3,
  'days'::public.delivery_duration_unit
) as cap_assignment_id \gset

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset

select ok(
  public.project_requires_contributor_governance(:'cap_project_id'::uuid),
  'cap project uses contributor governance'
);

select ok(
  public.project_worker_response_awaiting_creator_review(:'cap_assignment_id'::uuid),
  'cap worker response awaits creator review'
);

select public.propose_project_vote_accept_worker_response(:'cap_assignment_id'::uuid) as cap_proposal_id \gset

select pg_temp.act_as_owner() as _ \gset

select is(
  (select vp.project_id from public.project_vote_proposals vp where vp.id = :'cap_proposal_id'::uuid),
  :'cap_project_id'::uuid,
  'cap accept vote proposal belongs to cap project'
);

select cmp_ok(
  (
    select round(abs(extract(epoch from (
      vp.closes_at - least(now() + interval '24 hours', p.funding_deadline_at)
    ))))::integer
    from public.project_vote_proposals vp
    join public.projects p on p.id = vp.project_id
    where vp.id = :'cap_proposal_id'::uuid
  ),
  '<=',
  3,
  'accept vote closes_at capped by funding deadline'
);

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok(
  format(
    $$select public.shorten_project_funding_deadline(%L::uuid, now() + interval '6 hours')$$,
    :'cap_project_id'
  ),
  'shorten cap project funding deadline'
);

select pg_temp.act_as_owner() as _ \gset

select ok(
  (
    select vp.closes_at <= now() + interval '6 hours' + interval '2 seconds'
    from public.project_vote_proposals vp
    where vp.id = :'cap_proposal_id'::uuid
  ),
  'shorten deadline reduces accept vote closes_at'
);

select pg_temp.act_as_owner() as _ \gset
select lives_ok(
  format(
    $$update public.projects set funding_deadline_at = now() - interval '1 minute' where id = %L::uuid$$,
    :'cap_project_id'
  ),
  'force cap project funding deadline into the past'
);
select lives_ok(
  format(
    $$update public.project_vote_proposals vp
      set closes_at = now() - interval '1 second'
      where vp.id = %L::uuid$$,
    :'cap_proposal_id'
  ),
  'mark cap accept vote due for resolution'
);

select lives_ok(
  format('select public.evaluate_project_funding_status(%L::uuid)', :'cap_project_id'),
  'evaluate funding after deadline'
);

select isnt(
  (
    select vp.status::text
    from public.project_vote_proposals vp
    where vp.id = :'cap_proposal_id'::uuid
  ),
  'open',
  'open accept vote resolved before unsuccessful transition'
);

select is(
  (
    select p.funding_status::text
    from public.projects p
    where p.id = :'cap_project_id'::uuid
  ),
  'unsuccessful',
  'funding marked unsuccessful after deadline'
);

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset

select public.create_project_for_tests(
  'Governance project',
  'Vote flow',
  null,
  '{}'::uuid[],
  'public'::public.project_funding_visibility,
  55000,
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

select pg_temp.act_as_owner() as _ \gset
select cmp_ok(
  (select count(*)::bigint from public.notification_inbox
   where user_id = 'e1111111-1111-1111-1111-111111111111'::uuid
     and type = 'project_contribution_received'::public.notification_type
     and body = 'Gov Backer contributed ₦20,000 to your project'
     and metadata->>'project_id' = :'project_id'::text),
  '=',
  1::bigint,
  'creator notified when external backer contributes'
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

select throws_ok(
  format('select public.cast_project_vote_ballot(%L::uuid, true)', :'accept_proposal_id'),
  '55000',
  'ballot already cast',
  'cannot change project vote ballot'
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

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset
select throws_ok(
  format('select public.execute_project_vote_proposal(%L::uuid)', :'pass_proposal_id'),
  '55000',
  null,
  'cannot execute accept vote while still open'
);

select pg_temp.act_as_owner() as _ \gset
select lives_ok(
  $$select public.wallet_record_deposit(
    'e5555555-5555-5555-5555-555555555555'::uuid,
    15000000,
    'gov-late-backer-wallet',
    'gov-late-backer-wallet-ref'
  )$$,
  'fund late backer wallet'
);

select pg_temp.act_as('e5555555-5555-5555-5555-555555555555') as _ \gset
select lives_ok(
  format('select public.contribute_to_project(%L::uuid, 15000, %L)', :'project_id', 'gov-late-1'),
  'late contributor funds during open vote'
);

select pg_temp.act_as_owner() as _ \gset
select cmp_ok(
  (
    select s.weight_kobo
    from public.project_vote_voter_snapshots s
    where s.proposal_id = :'pass_proposal_id'::uuid
      and s.contributor_id = 'e5555555-5555-5555-5555-555555555555'::uuid
  ),
  '>',
  0::bigint,
  'late contributor added to vote snapshot'
);

select pg_temp.act_as('e5555555-5555-5555-5555-555555555555') as _ \gset
select lives_ok(
  format(
    'select public.contribute_to_project(%L::uuid, 15000, %L)',
    :'project_id',
    'gov-late-1'
  ),
  'idempotent contribute replay succeeds'
);

select pg_temp.act_as_owner() as _ \gset
select is(
  (select count(*)::bigint from public.project_contributions pc where pc.wallet_reference = 'project_contribution:gov-late-1'),
  1::bigint,
  'idempotent contribute does not duplicate contribution row'
);

select pg_temp.act_as('e5555555-5555-5555-5555-555555555555') as _ \gset
select lives_ok(
  format('select public.cast_project_vote_ballot(%L::uuid, true)', :'pass_proposal_id'),
  'late contributor may cast ballot'
);

select pg_temp.act_as('e5555555-5555-5555-5555-555555555555') as _ \gset
select lives_ok(
  format('select public.contribute_to_project(%L::uuid, 10000, %L)', :'project_id', 'gov-late-2'),
  'late contributor adds second contribution during vote'
);

select pg_temp.act_as_owner() as _ \gset
select is(
  (
    select s.weight_kobo
    from public.project_vote_voter_snapshots s
    where s.proposal_id = :'pass_proposal_id'::uuid
      and s.contributor_id = 'e5555555-5555-5555-5555-555555555555'::uuid
  ),
  public.ngn_major_to_kobo(25000),
  'late contributor snapshot weight updates on contribute'
);

select pg_temp.act_as_owner() as _ \gset
select cmp_ok(
  (select count(*)::bigint from public.notification_inbox
   where user_id = 'e1111111-1111-1111-1111-111111111111'::uuid
     and type = 'project_contribution_received'::public.notification_type
     and body = 'Late Backer contributed ₦15,000 to your project'
     and metadata->>'project_id' = :'project_id'::text),
  '=',
  1::bigint,
  'creator notified when late backer contributes during vote'
);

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
  'cast ballots pass accept vote at close'
);

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok(
  format('select public.execute_project_vote_proposal(%L::uuid)', :'pass_proposal_id'),
  'creator executes passed accept vote'
);

select is(
  (select status::text from public.get_project_assignment(:'pass_assignment_id'::uuid)),
  'accepted',
  'assignment accepted after creator executes vote'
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
  'release vote passes at close with cast tally tie'
);

select pg_temp.act_as('e1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok(
  format('select public.execute_project_vote_proposal(%L::uuid)', :'release_proposal_id'),
  'creator executes passed release vote'
);

select cmp_ok(
  (
    select coalesce(g.reservation_released_kobo, 0)
    from public.get_project_assignment(:'pass_assignment_id'::uuid) g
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