-- Projects: obligation-specific funding, unanimous payment votes, removal, closure.

begin;

update public.service_fee_policy set rate = 0.10 where id = 1;
create extension if not exists pgtap with schema extensions;
select no_plan();

create function pg_temp.uid(n int) returns uuid language sql immutable as $$
  select format('a0000000-0000-0000-0000-%s', lpad(n::text, 12, '0'))::uuid
$$;

create function pg_temp.make_user(n int, p_name text) returns void language plpgsql as $$
begin
  insert into auth.users (instance_id, id, aud, role, phone, phone_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', pg_temp.uid(n), 'authenticated', 'authenticated',
    '+23480000091' || lpad(n::text, 2, '0'), now(), now(), now());
  update public.profiles
  set display_name = p_name, avatar_path = pg_temp.uid(n)::text || '/avatar.jpg', avatar_captured_in_app = true
  where id = pg_temp.uid(n);
  perform public.wallet_record_deposit(pg_temp.uid(n), 100000000, 'seed-' || n, 'seed-ref-' || n);
end $$;

create function pg_temp.act(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.uid(n), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function pg_temp.owner() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function pg_temp.new_project(p_title text, p_visibility text default 'public') returns uuid
language sql as $$
  select public.create_project(
    p_title => p_title,
    p_funding_visibility => p_visibility::public.project_funding_visibility,
    p_budget_total_major => 5000,
    p_min_contribution_major => 100,
    p_funding_deadline_local_date => current_date + 5,
    p_latitude => 6.5244, p_longitude => 3.3792, p_location_label => 'Lagos, Nigeria')
$$;

create function pg_temp.offer(p_project uuid, p_amount numeric) returns uuid language sql as $$
  select public.respond_to_project(p_project, 'I can do it', p_amount, 3, 'days'::public.delivery_duration_unit)
$$;

create function pg_temp.obligation(p_assignment uuid) returns uuid language sql security definer as $$
  select id from public.project_funding_obligations
  where assignment_id = p_assignment order by created_at desc, id desc limit 1
$$;
create function pg_temp.ob_status(p_id uuid) returns text language sql security definer as $$
  select status::text from public.project_funding_obligations where id = p_id
$$;
create function pg_temp.available(n int) returns bigint language sql security definer as $$
  select available_balance from public.wallets where user_id = pg_temp.uid(n)
$$;
create function pg_temp.locked(n int) returns bigint language sql security definer as $$
  select locked_balance from public.wallets where user_id = pg_temp.uid(n)
$$;
create function pg_temp.a_status(p_id uuid) returns text language sql security definer as $$
  select status::text from public.project_assignments where id = p_id
$$;
create function pg_temp.decision_status(p_id uuid) returns text language sql security definer as $$
  select status::text from public.project_payment_decisions where id = p_id
$$;

-- A submission without the attachment flow.
create function pg_temp.submit(p_assignment uuid) returns uuid language sql as $$
  select public.complete_project_assignment_submission(
    (select message_id from public.begin_project_assignment_submission(p_assignment, 'Done', '[]'::jsonb)))
$$;

-- 1 creator, 2 worker A, 3..5 backers, 6 worker B, 7 outsider, 8 newcomer
select pg_temp.make_user(n, name) from (values
  (1, 'Creator'), (2, 'Ade Worker'), (3, 'Bola Backer'), (4, 'Chi Backer'), (5, 'Dayo Backer'),
  (6, 'Efe Worker'), (7, 'Outsider'), (8, 'Newcomer')) v(n, name);

select pg_temp.act(1);
select public.start_premium_trial();
select pg_temp.new_project('Community hall') as p \gset

-- Offers above the estimate are valid.
select pg_temp.act(2);
select pg_temp.offer(:'p', 8000) as a \gset
select ok(:'a' is not null, 'offer above the estimated budget is accepted');
select pg_temp.act(6);
select pg_temp.offer(:'p', 1000) as b \gset

select pg_temp.act(1);
select throws_ok(format('select public.accept_project_worker_response(%L)', :'a'),
  '55000', 'this worker''s fee is not fully funded', 'cannot accept an unfunded worker');
select throws_ok(format('select public.open_project_worker_funding(%L, 24)', :'a'),
  '22023', null, '24 hour funding window is rejected');
select public.open_project_worker_funding(:'a') as fa \gset
select public.open_project_worker_funding(:'b') as fb \gset

-- Commitments
select pg_temp.act(2);
select throws_ok(format('select public.set_project_commitment(%L, 100)', :'fa'),
  '42501', 'you cannot fund your own fee', 'worker cannot fund own fee');

select pg_temp.act(3);
select throws_ok(format('select public.set_project_commitment(%L, 50)', :'fa'),
  '55000', null, 'below minimum is rejected');
select throws_ok(format('select public.set_project_commitment(%L, 8001)', :'fa'),
  '55000', null, 'over the requirement is rejected');
select lives_ok(format('select public.set_project_commitment(%L, 3000)', :'fa'), 'commit');
select is(pg_temp.locked(3), 300000::bigint, 'commitment reserves wallet money');
select lives_ok(format('select public.set_project_commitment(%L, 2000)', :'fa'), 'lower commitment');
select is(pg_temp.locked(3), 200000::bigint, 'lowering releases the difference');
select lives_ok(format('select public.set_project_commitment(%L, 0)', :'fa'), 'withdraw');
select is(pg_temp.locked(3), 0::bigint, 'withdrawal releases everything');
select public.set_project_commitment(:'fa', 2000);

select pg_temp.act(4);
select public.set_project_commitment(:'fa', 5960);
-- 40 naira left, below the 100 minimum.
select pg_temp.act(5);
select throws_ok(format('select public.set_project_commitment(%L, 39)', :'fb'),
  '55000', null, 'minimum still applies to the other obligation');
select lives_ok(format('select public.set_project_commitment(%L, 40)', :'fa'),
  'exact remainder below the minimum is allowed');
select pg_temp.owner();
select is(pg_temp.ob_status(:'fa'), 'funded', 'decision passes the moment it is full');
select is(pg_temp.ob_status(:'fb'), 'open', 'the other worker is unaffected');

select pg_temp.act(3);
select throws_ok(format('select public.set_project_commitment(%L, 0)', :'fa'),
  '55000', 'this funding decision is closed', 'funded commitments are locked');

select pg_temp.act(1);
select lives_ok(format('select public.accept_project_worker_response(%L)', :'a'), 'creator accepts');
select pg_temp.owner();
select is(pg_temp.a_status(:'a'), 'accepted', 'assignment accepted');

-- Expiry releases only that decision.
select pg_temp.act(3);
select public.set_project_commitment(:'fb', 500);
select pg_temp.owner();
update public.project_funding_obligations set deadline_at = now() - interval '1 minute' where id = :'fb';
select public.run_project_maintenance(100);
select public.run_project_maintenance(100);
select is(pg_temp.ob_status(:'fb'), 'expired', 'overdue decision expires');
select is(pg_temp.locked(3), 200000::bigint, 'only the expired reservation is released');
select is((select status::text from public.projects where id = :'p'), 'live', 'project stays live');
select is((select count(*)::int from public.wallet_transactions
  where user_id = pg_temp.uid(3) and type = 'project_release'), 3, 'release recorded once');

-- Creator removal of a funder, covered by a newcomer and another backer.
select pg_temp.act(1);
select is((public.preview_project_contributor_removal(:'p', pg_temp.uid(3)) ->> 'required_kobo')::bigint,
  200000::bigint, 'preview shows the secured amount');
select throws_ok(format('select public.start_project_contributor_removal(%L, %L, %L, %L, 1)',
  :'p', pg_temp.uid(3), 'Left the group', 'funding'), '55000', null, 'stale preview is rejected');
select public.start_project_contributor_removal(
  :'p', pg_temp.uid(3), 'Left the group', 'funding', 200000) as rm \gset
select pg_temp.act(3);
select throws_ok(format('select public.set_project_commitment(%L, 100)', :'rm'),
  '42501', 'you cannot fund your own removal', 'target cannot fund own removal');
select pg_temp.act(2);
select throws_ok(format('select public.set_project_commitment(%L, 100)', :'rm'),
  '42501', null, 'worker cannot replace money securing their own fee');
select pg_temp.act(8);
select public.set_project_commitment(:'rm', 1500);
select pg_temp.owner();
update public.project_funding_obligations set deadline_at = now() - interval '1 minute' where id = :'rm';
select public.run_project_maintenance(100);
select is(pg_temp.locked(8), 0::bigint, 'failed removal releases reservations');
select ok(public.project_is_contributor(:'p', pg_temp.uid(3)), 'failed removal keeps the contributor');

select pg_temp.act(1);
select public.start_project_contributor_removal(
  :'p', pg_temp.uid(3), 'Left the group', 'funding', 200000) as rm \gset
select pg_temp.act(8);
select public.set_project_commitment(:'rm', 1500);
select pg_temp.act(5);
select public.set_project_commitment(:'rm', 500);
select pg_temp.owner();
select is(pg_temp.ob_status(:'rm'), 'executed', 'funded removal executes');
select is(pg_temp.locked(3), 0::bigint, 'removed funder is refunded');
select is(pg_temp.available(3), 100000000::bigint, 'removed funder has every kobo back');
select ok(public.project_is_blocked(:'p', pg_temp.uid(3)), 'removed funder is blocked');
select is((select sum(amount_kobo)::bigint from public.project_commitments
  where obligation_id = pg_temp.obligation(:'a') and status = 'secured'), 800000::bigint,
  'worker fee stays fully secured');
select ok(not exists (select 1 from public.project_group_conversation_members m
  join public.project_group_conversations g on g.id = m.conversation_id
  where g.project_id = :'p' and m.user_id = pg_temp.uid(3)), 'chat access revoked');
select pg_temp.act(1);
select lives_ok(format('select public.unblock_project_contributor(%L, %L)', :'p', pg_temp.uid(3)), 'unblock');
select pg_temp.owner();
select ok(not public.project_is_contributor(:'p', pg_temp.uid(3)), 'unblocking restores nothing by itself');

-- Work
select pg_temp.act(2);
select lives_ok(format('select public.start_project_assignment(%L)', :'a'), 'worker starts');
select pg_temp.submit(:'a') as s1 \gset
select throws_ok(format($$select * from public.begin_project_assignment_submission(%L, 'again')$$, :'a'),
  '55000', 'a submission is already awaiting review', 'one submission at a time');
select pg_temp.act(1);
select lives_ok(format($$select public.request_project_assignment_revision(%L, 'Fix the door')$$, :'s1'),
  'creator sends back');

-- Team chat: submissions and change requests are marked, and replies quote their parent.
select pg_temp.owner();
select is(
  (select count(*) from public.project_group_messages
    where metadata->>'kind' = 'project_assignment_submission' and metadata->>'submission_id' = :'s1'),
  1::bigint, 'the submitted message stays marked');
select is(
  (select body from public.project_group_messages
    where metadata->>'kind' = 'project_revision_request' and metadata->>'submission_id' = :'s1'),
  'Fix the door', 'the change request is posted to the team chat');
select id as msg, conversation_id as conv from public.project_group_messages
  where metadata->>'kind' = 'project_revision_request' and metadata->>'submission_id' = :'s1' \gset
select pg_temp.act(2);
select public.send_request_message(:'conv', 'On it', :'msg') as reply \gset
select is(
  (select quote_snapshot->>'body_excerpt' from public.list_request_messages(:'conv', 40)
    where message_id = :'reply'),
  'Fix the door', 'the reply comes back with its quote');
select is(
  (select reply_to_message_id from public.get_request_message_for_viewer(:'reply')),
  :'msg'::uuid, 'a single fetched reply keeps its parent');
select public.send_request_message(:'conv', 'Photo next') as later \gset
select public.set_chat_message_reply(:'later', :'msg');
select is(
  (select reply_to_message_id from public.get_request_message_for_viewer(:'later')),
  :'msg'::uuid, 'a reply can be attached after sending');

select * from finish();
rollback;
