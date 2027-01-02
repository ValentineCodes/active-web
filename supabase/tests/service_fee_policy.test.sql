begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

create function pg_temp.make_user(p_id uuid, p_phone text)
returns void
language sql
as $$
  insert into auth.users (instance_id, id, aud, role, phone, phone_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_phone, now(), now(), now());
$$;

create function pg_temp.act_as(p_id uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

select pg_temp.make_user('33333333-3333-3333-3333-333333333301', '+2348000000801');
select pg_temp.make_user('33333333-3333-3333-3333-333333333302', '+2348000000802');
select public.admin_provision_member('33333333-3333-3333-3333-333333333301'::uuid, 'super_admin'::public.admin_role);
select public.admin_provision_member('33333333-3333-3333-3333-333333333302'::uuid, 'finance_admin'::public.admin_role);

select is((select rate from public.service_fee_policy), 0.0000, 'fee rate defaults to zero');
select results_eq(
  $$select provider_amount, service_fee, total from public.compute_request_charge(4000)$$,
  $$values (4000::numeric, 0::numeric, 4000::numeric)$$,
  'no fee by default'
);
select throws_ok($$update public.service_fee_policy set rate = 0.31$$, '23514', null, 'rate is capped at 30%');

select pg_temp.act_as('33333333-3333-3333-3333-333333333302');
select throws_ok($$select public.admin_update_service_fee_policy(0.1, 'fee-finance')$$, '42501', null,
  'finance admin cannot change the fee');
select is(public.get_public_service_fee_rate() ->> 'rate', '0.0000', 'signed-in users can read the rate');

select pg_temp.act_as('33333333-3333-3333-3333-333333333301');
select throws_ok($$select public.admin_update_service_fee_policy(-0.01, 'fee-low')$$, '22023', null, 'rejects negative rate');
select throws_ok($$select public.admin_update_service_fee_policy(0.31, 'fee-high')$$, '22023', null, 'rejects rate above 30%');
select is(public.admin_update_service_fee_policy(0.15, 'fee-set') ->> 'rate', '0.1500', 'super admin sets the rate');

select set_config('role', 'postgres', true);
select results_eq(
  $$select provider_amount, service_fee, total from public.compute_request_charge(4000)$$,
  $$values (3400::numeric, 600::numeric, 4000::numeric)$$,
  'charge follows the configured rate'
);
select is((select count(*) from public.admin_audit_events where idempotency_key = 'fee-set'), 1::bigint,
  'change is audited');

select finish();

rollback;
