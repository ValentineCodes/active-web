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

select c.id as gist_conv_id
from public.gist_group_conversations c
where c.gist_id = :'gist_id'::uuid \gset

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

select pg_temp.act_as('f3333333-3333-3333-3333-333333333333') as _ \gset
select isnt_empty(
  format(
    $$select * from public.list_request_messages(%L::uuid, 10, null)$$,
    :'gist_conv_id'
  ),
  'preview chat without membership row'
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

select pg_temp.act_as('f2222222-2222-2222-2222-222222222222') as _ \gset
select lives_ok(
  format(
    'select public.send_request_message(%L::uuid, %L)',
    :'gist_conv_id',
    'Hello from joiner'
  ),
  'joiner becomes member on first send'
);

select ok(
  exists (
    select 1
    from public.gist_group_conversation_members m
    where m.conversation_id = :'gist_conv_id'::uuid
      and m.user_id = 'f2222222-2222-2222-2222-222222222222'::uuid
      and m.status = 'active'::public.gist_chat_member_status
  ),
  'joiner active after first message'
);

select pg_temp.act_as('f1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok(
  format(
    $sql$select * from public.begin_request_message_with_attachments(
      %L::uuid,
      '',
      '[{"file_name":"notes.pdf","mime_type":"application/pdf","file_size":1024,"attachment_type":"file"}]'::jsonb
    )$sql$,
    :'gist_conv_id'
  ),
  'gist chat reserves file attachment slots'
);

select public.send_request_message(
  public.gist_group_conversation_for_gist(:'gist_id'::uuid, 'f1111111-1111-1111-1111-111111111111'::uuid),
  'Welcome again'
) as welcome_msg_id \gset

select pg_temp.act_as('f2222222-2222-2222-2222-222222222222') as _ \gset
select lives_ok(
  format(
    'select public.set_gist_group_message_emoji_reaction(%L::uuid, %L)',
    :'welcome_msg_id',
    '👍'
  ),
  'chat previewer can react without sending a message first'
);

select pg_temp.act_as('f1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok(
  format(
    'select public.set_gist_group_message_emoji_reaction(%L::uuid, %L)',
    :'welcome_msg_id',
    '❤️'
  ),
  'member can add emoji reaction'
);

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.gist_group_message_reactions_for_row(:'welcome_msg_id'::uuid)
    ) elem
    where elem->>'user_id' = 'f1111111-1111-1111-1111-111111111111'
      and elem->>'emoji' = '❤️'
  ),
  'emoji reaction row stored'
);

select lives_ok(
  format(
    'select public.set_gist_group_message_emoji_reaction(%L::uuid, %L)',
    :'welcome_msg_id',
    '❤️'
  ),
  'toggle removes emoji reaction'
);

select ok(
  not exists (
    select 1
    from jsonb_array_elements(
      public.gist_group_message_reactions_for_row(:'welcome_msg_id'::uuid)
    ) elem
    where elem->>'user_id' = 'f1111111-1111-1111-1111-111111111111'
      and elem->>'emoji' = '❤️'
  ),
  'emoji reaction toggled off'
);

select lives_ok(
  format(
    'select public.set_gist_group_message_emoji_reaction(%L::uuid, %L)',
    :'welcome_msg_id',
    '❤️'
  ),
  'member can re-add emoji reaction'
);

select lives_ok(
  format(
    'select public.set_gist_group_message_emoji_reaction(%L::uuid, %L)',
    :'welcome_msg_id',
    '👍'
  ),
  'member can switch emoji reaction'
);

select ok(
  (
    select count(*)::int
    from jsonb_array_elements(
      public.gist_group_message_reactions_for_row(:'welcome_msg_id'::uuid)
    ) elem
    where elem->>'user_id' = 'f1111111-1111-1111-1111-111111111111'
  ) = 1,
  'one reaction row per user per message'
);

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.gist_group_message_reactions_for_row(:'welcome_msg_id'::uuid)
    ) elem
    where elem->>'user_id' = 'f1111111-1111-1111-1111-111111111111'
      and elem->>'emoji' = '👍'
  ),
  'switching emoji replaces prior reaction'
);

select pg_temp.act_as('f1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok(
  format(
    'select public.remove_gist_chat_member(%L::uuid, %L::uuid)',
    :'gist_id',
    'f2222222-2222-2222-2222-222222222222'
  ),
  'owner removes joiner'
);

select ok(
  exists (
    select 1
    from public.gist_group_conversations c
    join public.gist_group_conversation_members m on m.conversation_id = c.id
    where c.gist_id = :'gist_id'::uuid
      and m.user_id = 'f2222222-2222-2222-2222-222222222222'::uuid
      and m.status = 'blocked'::public.gist_chat_member_status
      and m.removed_at is not null
  ),
  'joiner marked blocked (read-only member)'
);

select pg_temp.act_as('f2222222-2222-2222-2222-222222222222') as _ \gset
select isnt_empty(
  format(
    $$select * from public.resolve_request_conversation_for_viewer(%L::uuid)$$,
    :'gist_conv_id'
  ),
  'blocked member can resolve gist conversation'
);

select ok(
  exists (
    select 1
    from public.list_request_messages(
      :'gist_conv_id'::uuid,
      50,
      null
    ) rows
    where rows.body = 'Welcome again'
  ),
  'blocked member sees messages before block'
);

select throws_ok(
  format(
    'select public.send_request_message(%L::uuid, %L)',
    :'gist_conv_id',
    'blocked send'
  ),
  '55000',
  null,
  'blocked member cannot send'
);

select pg_temp.act_as('f1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok(
  format(
    'select public.send_request_message(%L::uuid, %L)',
    public.gist_group_conversation_for_gist(:'gist_id'::uuid, 'f1111111-1111-1111-1111-111111111111'::uuid),
    'After block'
  ),
  'author can send after joiner blocked'
);

select pg_temp.act_as('f2222222-2222-2222-2222-222222222222') as _ \gset
select ok(
  not exists (
    select 1
    from public.list_request_messages(
      :'gist_conv_id'::uuid,
      50,
      null
    ) rows
    where rows.body = 'After block'
  ),
  'blocked member does not see messages after block'
);

select pg_temp.act_as('f2222222-2222-2222-2222-222222222222') as _ \gset
select ok(
  exists (
    select 1
    from public.notification_inbox ni
    where ni.user_id = 'f2222222-2222-2222-2222-222222222222'::uuid
      and ni.type = 'gist_chat_member_blocked'::public.notification_type
      and ni.body = 'You have been blocked from this group'
      and ni.url = format('/gist/%s', :'gist_id'::uuid)
      and ni.metadata->>'kind' = 'gist_chat_blocked'
      and ni.metadata->>'icon' = 'ban-outline'
  ),
  'blocked member receives in-app inbox notification'
);

select pg_temp.act_as('f1111111-1111-1111-1111-111111111111') as _ \gset

select lives_ok(
  format(
    'select public.restore_gist_chat_member(%L::uuid, %L::uuid)',
    :'gist_id',
    'f2222222-2222-2222-2222-222222222222'
  ),
  'owner restores joiner'
);

select ok(
  exists (
    select 1
    from public.gist_group_conversations c
    join public.gist_group_conversation_members m on m.conversation_id = c.id
    where c.gist_id = :'gist_id'::uuid
      and m.user_id = 'f2222222-2222-2222-2222-222222222222'::uuid
      and m.status = 'active'::public.gist_chat_member_status
  ),
  'joiner active again after restore'
);

select pg_temp.act_as('f2222222-2222-2222-2222-222222222222') as _ \gset
select ok(
  exists (
    select 1
    from public.notification_inbox ni
    where ni.user_id = 'f2222222-2222-2222-2222-222222222222'::uuid
      and ni.type = 'gist_chat_member_unblocked'::public.notification_type
      and ni.body = 'You have been unblocked and can send messages again'
      and ni.url = format('/gist/%s', :'gist_id'::uuid)
      and ni.metadata->>'kind' = 'gist_chat_unblocked'
      and ni.metadata->>'icon' = 'checkmark-circle'
  ),
  'unblocked member receives in-app inbox notification'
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

select pg_temp.act_as('f1111111-1111-1111-1111-111111111111') as _ \gset
select lives_ok(
  format('select public.reopen_gist_chat(%L::uuid)', :'gist_id'),
  'owner reopens chat'
);

select pg_temp.act_as('f2222222-2222-2222-2222-222222222222') as _ \gset
select lives_ok(
  format(
    'select public.send_request_message(%L::uuid, %L)',
    public.gist_group_conversation_for_gist(:'gist_id'::uuid, 'f2222222-2222-2222-2222-222222222222'::uuid),
    'after reopen'
  ),
  'members can send after owner reopens chat'
);

select * from finish();

rollback;