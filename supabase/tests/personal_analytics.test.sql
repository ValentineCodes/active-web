-- Personal analytics RPC: financial totals and access boundaries.

begin;

update public.service_fee_policy set rate = 0.10 where id = 1;

create extension if not exists pgtap with schema extensions;

select no_plan();

create function pg_temp.make_user(p_id uuid, p_name text, p_phone text)
returns text
language plpgsql
as $$
begin
  insert into auth.users (
    instance_id, id, aud, role, phone, phone_confirmed_at, created_at, updated_at
  )
  values (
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
returns text
language plpgsql
as $$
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

create function pg_temp.act_as_owner()
returns text
language plpgsql
as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
  return 'postgres';
end;
$$;

select pg_temp.make_user('cccccccc-cccc-cccc-cccc-cccccccccc01', 'Analytics Requester', '+2348000000901') as _ \gset
select pg_temp.make_user('cccccccc-cccc-cccc-cccc-cccccccccc02', 'Analytics Helper', '+2348000000902') as _ \gset

select pg_temp.act_as_owner() as _ \gset
select lives_ok(
  $$select public.wallet_record_deposit(
    'cccccccc-cccc-cccc-cccc-cccccccccc01'::uuid,
    1000000,
    'analytics-requester-seed',
    'analytics-seed'
  )$$,
  'seed requester'
);

select pg_temp.act_as('cccccccc-cccc-cccc-cccc-cccccccccc01') as _ \gset
select public.create_request(
  'Analytics paint job'::text,
  'Room paint.'::text,
  6.5000::double precision,
  3.3800::double precision,
  'Yaba, Lagos'::text,
  null::timestamptz,
  5000::numeric,
  null::uuid,
  null::text,
  '{}'::uuid[],
  'single'::public.payment_structure,
  null::jsonb,
  null::timestamptz
) as analytics_request_id \gset

select pg_temp.act_as('cccccccc-cccc-cccc-cccc-cccccccccc02') as _ \gset
select public.respond_to_request(
  :'analytics_request_id'::uuid,
  null::text,
  null::numeric,
  6.5000::double precision,
  3.3800::double precision,
  7::integer,
  'days'::public.delivery_duration_unit
) as analytics_response_id \gset

select pg_temp.act_as('cccccccc-cccc-cccc-cccc-cccccccccc01') as _ \gset
select lives_ok(
  format('select public.accept_response(%L)', :'analytics_response_id'),
  'accept response'
);

select pg_temp.act_as('cccccccc-cccc-cccc-cccc-cccccccccc02') as _ \gset
select lives_ok(
  format('select public.start_request(%L)', :'analytics_request_id'),
  'start request'
);
select lives_ok(
  format('select public.mark_service_complete(%L)', :'analytics_request_id'),
  'mark complete'
);

select pg_temp.act_as('cccccccc-cccc-cccc-cccc-cccccccccc01') as _ \gset
select lives_ok(
  format('select public.complete_request(%L)', :'analytics_request_id'),
  'confirm completion'
);

select pg_temp.act_as('cccccccc-cccc-cccc-cccc-cccccccccc02') as _ \gset
select is(
  (public.get_my_personal_analytics(
    now() - interval '1 day',
    now() + interval '1 day'
  )->'financial'->>'earned_kobo')::bigint,
  450000::bigint,
  'helper earned kobo matches payout'
);

select pg_temp.act_as('cccccccc-cccc-cccc-cccc-cccccccccc01') as _ \gset
select ok(
  (public.get_my_personal_analytics(
    now() - interval '1 day',
    now() + interval '1 day'
  )->'financial'->>'spent_kobo')::bigint >= 500000,
  'requester spent uses completion-attributed lock total'
);

select ok(
  (
    SELECT count(*)::int > 0
    FROM jsonb_array_elements(
      public.get_my_personal_analytics(
        now() - interval '1 day',
        now() + interval '1 day'
      )->'financial_series'
    ) elem
    WHERE (elem->>'earned_kobo')::bigint = 450000
       OR (elem->>'spent_kobo')::bigint >= 500000
  ),
  'financial series includes completion-day amounts'
);

select is(
  (public.get_my_personal_analytics(
    now() - interval '1 day',
    now() + interval '1 day'
  )->'marketplace'->>'requests_created')::bigint,
  1::bigint,
  'requester created one request in window'
);

select is(
  (public.get_my_personal_analytics(
    now() - interval '1 day',
    now() + interval '1 day'
  )->'marketplace'->>'engagements_completed')::bigint,
  1::bigint,
  'one completed engagement for requester'
);

select pg_temp.act_as('cccccccc-cccc-cccc-cccc-cccccccccc02') as _ \gset
select is(
  (public.get_my_personal_analytics(
    now() - interval '1 day',
    now() + interval '1 day'
  )->'marketplace'->>'responses_accepted')::bigint,
  1::bigint,
  'helper has one accepted response'
);

select throws_ok(
  $$select public.get_my_personal_analytics(now(), now())$$,
  '22023',
  'period end must be after period start',
  'rejects empty period window'
);

select finish();

rollback;