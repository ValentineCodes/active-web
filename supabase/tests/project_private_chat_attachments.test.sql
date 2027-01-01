-- Private project chat: sharing files, with or without a caption.

begin;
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

-- Record pushes instead of sending them.
create temp table pushes (recipient uuid, body text) on commit drop;
grant all on pushes to public;
create or replace function public.deliver_chat_message_push(
  p_recipient_user_id uuid, p_event_key text, p_title text, p_body text, p_url text, p_metadata jsonb default null)
returns void language sql security definer as $f$ insert into pushes values (p_recipient_user_id, p_body) $f$;

select pg_temp.make_user(n, name) from (values (1, 'Creator'), (2, 'Worker'), (3, 'Outsider')) v(n, name);

select pg_temp.act(1);
select public.start_premium_trial();
select pg_temp.new_project('Community hall') as p \gset
select pg_temp.act(2);
select pg_temp.offer(:'p', 1000) as a \gset
select pg_temp.act(1);
select public.open_project_pre_handshake_conversation(:'a') as c \gset

-- One of each kind of file, no caption.
create temp table sent on commit drop as
  select * from public.begin_request_message_with_attachments(:'c', '', '[
    {"file_name":"a.jpg","mime_type":"image/jpeg","file_size":10,"attachment_type":"image"},
    {"file_name":"a.webm","mime_type":"video/webm","file_size":10,"attachment_type":"video"},
    {"file_name":"a.pdf","mime_type":"application/pdf","file_size":10,"attachment_type":"file"}]');
grant select on sent to authenticated;
select is((select count(*)::int from sent), 3, 'slots reserved for image, video and document');

select pg_temp.owner();
select is((select count(*)::int from pushes), 0, 'no notification while files are uploading');

select pg_temp.act(2);
select is((select count(*)::int from public.list_request_messages(:'c', 20)), 0,
  'the other person does not see a message still uploading');

select pg_temp.act(1);
select ok(bool_and(public.can_write_conversation_media(storage_path)), 'sender may upload') from sent;
select pg_temp.owner();
insert into storage.objects (bucket_id, name, metadata)
select 'conversation-media', s.storage_path, jsonb_build_object('mimetype', a.mime_type, 'size', 10)
from sent s join public.project_message_attachments a on a.id = s.attachment_id;
select pg_temp.act(1);
select lives_ok(format('select public.complete_request_message_with_attachments(%L)',
  (select message_id from sent limit 1)), 'upload completes');
select public.complete_request_message_with_attachments((select message_id from sent limit 1));
select pg_temp.owner();
select results_eq('select recipient, body from pushes',
  $$values (pg_temp.uid(2), 'Creator: Sent an attachment')$$, 'the other person is notified once');
truncate pushes;

select pg_temp.act(2);
select public.send_request_message(:'c', 'On my way');
select pg_temp.owner();
select results_eq('select recipient, body from pushes',
  $$values (pg_temp.uid(1), 'Worker: On my way')$$, 'text messages notify too');

select pg_temp.act(2);
select is((select sum(jsonb_array_length(attachments))::int from public.list_request_messages(:'c', 20)), 3,
  'the other person receives all three');
select ok(bool_and(public.can_read_conversation_media(storage_path)), 'and may open them') from sent;

select pg_temp.act(3);
select ok(not bool_or(public.can_read_conversation_media(storage_path)), 'an outsider may not') from sent;
select is((select count(*)::int from public.project_message_attachments), 0, 'nor list them');
select throws_ok(format($q$select * from public.begin_request_message_with_attachments(%L, '',
  '[{"file_name":"a.jpg","mime_type":"image/jpeg","file_size":10,"attachment_type":"image"}]')$q$, :'c'),
  '42501', null, 'nor send into the chat');

select pg_temp.act(1);
select throws_ok(format('select public.send_request_message(%L, %L)', :'c', '  '),
  '22023', 'message cannot be empty', 'empty text is still refused');


-- A failed upload leaves nothing behind.
select message_id as m from public.begin_request_message_with_attachments(:'c', 'x',
  '[{"file_name":"b.jpg","mime_type":"image/jpeg","file_size":10,"attachment_type":"image"}]') \gset
select public.abort_request_message_with_attachments(:'m');
select is((select count(*)::int from public.list_request_messages(:'c', 20)), 2, 'aborted message removed');

-- No push while the recipient has the chat open.
select pg_temp.owner();
truncate pushes;
select pg_temp.act(1);
select public.set_request_conversation_focus(:'c');
select pg_temp.act(2);
select public.send_request_message(:'c', 'Still there?');
select pg_temp.owner();
select is((select count(*)::int from pushes), 0, 'none while they are reading the chat');

select * from finish();
rollback;
