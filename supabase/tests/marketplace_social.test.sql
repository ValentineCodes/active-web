-- Marketplace content reports and user blocks.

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
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated')::text,
    true
  );
  perform set_config('role', 'authenticated', true);
  return p_id::text;
end;
$$;

select pg_temp.make_user(
  'f1111111-1111-1111-1111-111111111111',
  'Social Requester',
  '+2348000009201'
);
select pg_temp.make_user(
  'f2222222-2222-2222-2222-222222222222',
  'Social Viewer',
  '+2348000009202'
);
select pg_temp.make_user(
  'cccccccc-cccc-cccc-cccc-cccccccccccc',
  'Support Admin',
  '+2348000009203'
);

select set_config('role', 'postgres', true);
select set_config('request.jwt.claims', '', true);

select public.wallet_record_deposit(
  'f1111111-1111-1111-1111-111111111111'::uuid,
  5_000_000,
  'test-deposit-social-requester',
  'NGN'
);

insert into public.requests (
  id,
  requester_id,
  title,
  description,
  location_label,
  location,
  offered_amount,
  currency,
  status,
  expires_at,
  payment_status
) values (
  'a1111111-1111-1111-1111-111111111111',
  'f1111111-1111-1111-1111-111111111111',
  'Social browse request',
  'Visible until blocked',
  'Lagos',
  extensions.ST_SetSRID(extensions.ST_MakePoint(3.3792, 6.5244), 4326)::extensions.geography,
  5000,
  'NGN',
  'posted',
  now() + interval '2 days',
  'locked'
);

select pg_temp.act_as('f2222222-2222-2222-2222-222222222222');

select is(
  (
    select count(*)::int
    from public.browse_open_requests(50, 0) b
    where b.request_id = 'a1111111-1111-1111-1111-111111111111'
  ),
  1,
  'viewer sees requester post before block'
);

select lives_ok(
  $$select public.report_marketplace_content(
    'request'::public.marketplace_content_subject_type,
    'a1111111-1111-1111-1111-111111111111'::uuid,
    'spam'::public.marketplace_content_report_reason,
  '')$$,
  'viewer can report listing'
);

select throws_ok(
  $$select public.report_marketplace_content(
    'request'::public.marketplace_content_subject_type,
    'a1111111-1111-1111-1111-111111111111'::uuid,
    'misleading'::public.marketplace_content_report_reason,
  '')$$,
  '23505',
  null,
  'duplicate open report rejected'
);

select lives_ok(
  $$select public.block_user('f1111111-1111-1111-1111-111111111111'::uuid)$$,
  'viewer can block author'
);

select is(
  (
    select count(*)::int
    from public.browse_open_requests(50, 0) b
    where b.request_id = 'a1111111-1111-1111-1111-111111111111'
  ),
  0,
  'blocked author posts hidden from browse'
);

select set_config('role', 'postgres', true);

select lives_ok(
  $$select public.admin_provision_member(
    'cccccccc-cccc-cccc-cccc-cccccccccccc'::uuid,
    'support_admin'::public.admin_role
  )$$,
  'provision support admin'
);

select pg_temp.act_as('cccccccc-cccc-cccc-cccc-cccccccccccc');

select cmp_ok(
  (public.admin_list_content_reports()->>'total')::int,
  '>=',
  1,
  'support admin can list content reports'
);

select finish();

rollback;