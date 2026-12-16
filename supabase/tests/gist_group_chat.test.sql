-- Gist group chat membership and access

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

select pg_temp.make_user('f1111111-1111-1111-1111-111111111111', 'Gist Author', '+2348000009001') as _ \gset
select pg_temp.make_user('f2222222-2222-2222-2222-222222222222', 'Gist Joiner', '+2348000009002') as _ \gset
select pg_temp.make_user('f3333333-3333-3333-3333-333333333333', 'Gist Stranger', '+2348000009003') as _ \gset

select pg_temp.act_as('f1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok($$select public.start_premium_trial()$$, 'premium author');

select public.create_gist(
  'Gist chat test',
  '{}'::jsonb,
  'summary',
  'info'::public.gist_post_feel,
  6.5244,
  3.3792,
  'Lagos, Nigeria',
  null,
  null,
  null,
  null
) as gist_id \gset

select ok(
  exists (
    select 1
    from public.gist_group_conversations c
    join public.gist_group_conversation_members m on m.conversation_id = c.id
    where c.gist_id = :'gist_id'::uuid
      and m.user_id = 'f1111111-1111-1111-1111-111111111111'::uuid
      and m.is_owner_admin
      and m.status = 'active'::public.gist_chat_member_status
  ),
  'author active admin member at gist create'
);

select pg_temp.act_as('f2222222-2222-2222-2222-222222222222') as _ \gset
select lives_ok($$select public.start_premium_trial()$$, 'premium joiner');

select lives_ok(
  format('select public.join_gist_chat(%L::uuid)', :'gist_id'),
  'open chat join'
);

select pg_temp.act_as('f3333333-3333-3333-3333-333333333333') as _ \gset
select throws_ok(
  format(
    'select public.send_request_message(%L::uuid, %L)',
    public.gist_group_conversation_for_gist(:'gist_id'::uuid, 'f1111111-1111-1111-1111-111111111111'::uuid),
    'nope'
  ),
  '42501',
  null,
  'non-member cannot send'
);

select pg_temp.act_as('f1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok(
  format(
    'select public.send_request_message(%L::uuid, %L)',
    public.gist_group_conversation_for_gist(:'gist_id'::uuid, 'f1111111-1111-1111-1111-111111111111'::uuid),
    'Welcome'
  ),
  'author can send'
);

select pg_temp.act_as('f1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok(
  format('select public.set_gist_chat_access_mode(%L::uuid, %L)', :'gist_id', 'closed'),
  'owner closes chat'
);

select pg_temp.act_as('f2222222-2222-2222-2222-222222222222') as _ \gset
select throws_ok(
  format(
    'select public.send_request_message(%L::uuid, %L)',
    public.gist_group_conversation_for_gist(:'gist_id'::uuid, 'f2222222-2222-2222-2222-222222222222'::uuid),
    'blocked'
  ),
  '55000',
  null,
  'closed chat cannot send'
);

select * from finish();

rollback;