-- Payments: the free first conversation, the pass, and what stays private.
\set ON_ERROR_STOP 1
reset role;
truncate couples, members, checkins, private_notes, payments cascade;
insert into auth.users values ('00000000-0000-0000-0000-00000000000d'), ('00000000-0000-0000-0000-00000000000e');
\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
\set D '00000000-0000-0000-0000-00000000000d'
\set E '00000000-0000-0000-0000-00000000000e'
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
-- Move the couple's shared state to a phase; returns 'ok', 'refused' or the error.
create function pg_temp.go(p jsonb) returns text language plpgsql as $$
begin
  return case when public.update_state((select version from couples), (select state from couples) || jsonb_build_object('phase', p)) is null
              then 'refused' else 'ok' end;
exception when others then return sqlerrm; end $$;
create function pg_temp.try_start(u uuid, live boolean) returns text language plpgsql as $$
begin return 'ok:' || (public.start_payment(u, live)->>'id'); exception when others then return sqlerrm; end $$;
create function pg_temp.pay(id uuid, sess text, pi text) returns boolean language sql as $$
  select public.complete_payment(id, sess, pi, false, 7900, 'aud') $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

set role authenticated;
select pg_temp.as_user(:'A'); select public.create_couple('Sam', '{"phase":null}') is not null;
select code from couples \gset
select pg_temp.as_user(:'B'); select public.join_couple(:'code', 'Alex') is not null;
select pg_temp.as_user(:'A');

-- Switched off (the default): any number of conversations, and checkout refuses.
select public.my_pass()->>'enabled' = 'false' as off_by_default;
select pg_temp.go('"appreciate"') = 'ok', pg_temp.go('"done"') = 'ok', pg_temp.go('null') = 'ok', pg_temp.go('"appreciate"') = 'ok';
select pg_temp.go('"done"') = 'ok';
reset role; set role service_role;
select pg_temp.try_start(:'A', false) = 'payments unavailable' as off_refuses_checkout;

-- Switched on, starting from a couple who has had no conversation.
reset role;
update billing_config set enabled = true, web_url = 'https://app.example.com/';
update couples set talks_started = 0, state = state || '{"phase":null}';
set role authenticated;
select public.my_pass()->>'needed' = 'false' as first_is_free;
select pg_temp.go('"appreciate"') = 'ok' as free_one_starts, pg_temp.go('"floor"') = 'ok' as free_one_runs, pg_temp.go('"done"') = 'ok' as free_one_ends;
select public.my_pass()->>'needed' = 'true' as then_needs_pass;
select pg_temp.go('null') = 'pass required' as second_blocked;
select pg_temp.go('"done"') = 'ok' as other_updates_still_work;

-- The app's roles can't reach payment records or the server functions, even the payer.
do $$ begin perform 1 from payments; raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
do $$ begin perform 1 from billing_config; raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.start_payment(auth.uid(), false); raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.complete_payment(gen_random_uuid(), 'x', 'x', false, 1, 'aud'); raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.refund_payment('x'); raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.couple_pass_ends(public.my_couple_id()); raise exception 'should fail'; exception when insufficient_privilege then null; end $$;

-- Someone with no account yet can see the price, and nothing else.
reset role; set role anon;
select pg_temp.as_user('');
select public.my_pass() @> '{"enabled":true,"needed":false,"endsAt":null,"amountCents":7900}' as price_before_signing_up;
do $$ begin perform 1 from payments; raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
reset role; set role authenticated;
select pg_temp.as_user(:'A');

-- Checkout: a live key is refused in test mode, a test key works.
reset role; set role service_role;
select pg_temp.try_start(:'A', true) = 'payments unavailable' as live_key_refused;
select pg_temp.try_start(:'E', false) = 'payments unavailable' as no_couple_refused;
select public.start_payment(:'A', false) as p1, public.start_payment(:'B', false) as p2 \gset
select (:'p1')::jsonb->>'amountCents' = '7900', (:'p1')::jsonb->>'webUrl' = 'https://app.example.com';
select (:'p1')::jsonb->>'id' as id1, (:'p2')::jsonb->>'id' as id2 \gset
do $$ begin perform public.complete_payment((select id from payments limit 1), 's', 'p', false, 100, 'aud'); raise exception 'should fail';
exception when others then if sqlerrm <> 'payment does not match' then raise; end if; end $$;
select public.complete_payment(gen_random_uuid(), 's', 'p', false, 7900, 'aud') = false as unknown_payment_ignored;

-- One partner pays: both are covered, and both see exactly the same thing.
select pg_temp.pay(:'id1', 'cs_1', 'pi_1');
select pass_ends_at as first_end from payments where id = :'id1' \gset
select pg_temp.pay(:'id1', 'cs_1', 'pi_1') as repeat_is_safe;
select pass_ends_at = :'first_end' and pass_ends_at = paid_at + interval '12 months' as repeat_adds_nothing from payments where id = :'id1';
select pg_temp.try_start(:'B', false) = 'pass already active' as cant_buy_twice;
reset role; set role authenticated;
select pg_temp.as_user(:'A'); select public.my_pass() as pass_a \gset
select pg_temp.as_user(:'B'); select public.my_pass() as pass_b \gset
select :'pass_a' = :'pass_b' as same_for_both, (:'pass_b')::jsonb->>'needed' = 'false' as covered;
select (select array_agg(k order by k) from jsonb_object_keys((:'pass_b')::jsonb) k) = array['amountCents','currency','enabled','endsAt','months','needed'] as nothing_else_is_said;
select pg_temp.go('null') = 'ok' as next_one_opens, pg_temp.go('"appreciate"') = 'ok' as next_one_starts;

-- Both had the page open and both paid: the time adds up.
reset role; set role service_role;
select pg_temp.pay(:'id2', 'cs_2', 'pi_2');
select pass_ends_at = (:'first_end')::timestamptz + interval '12 months' as adds_up from payments where id = :'id2';

-- Refunds end the pass, but not a conversation already under way.
select public.refund_payment('pi_1') and public.refund_payment('pi_2') as refunded, public.refund_payment('pi_other') = false as others_ignored;
reset role; set role authenticated;
select pg_temp.go('"floor"') = 'ok' as current_talk_continues, pg_temp.go('"done"') = 'ok', pg_temp.go('null') = 'pass required' as next_needs_pass;

-- A test payment doesn't count once payments go live.
reset role;
update payments set status = 'paid' where id = :'id1';
select couple_pass_ends(couple_id) is not null as counts_in_test from payments where id = :'id1';
update billing_config set livemode = true;
select couple_pass_ends(couple_id) is null as not_in_live from payments where id = :'id1';
update billing_config set livemode = false;
update payments set status = 'refunded' where id = :'id1';

-- Before a partner joins, there is nothing to pay for.
set role authenticated;
select pg_temp.as_user(:'D'); select public.create_couple('Dee', '{"phase":null}') is not null;
reset role; set role service_role;
select pg_temp.try_start(:'D', false) = 'payments unavailable' as not_joined_refused;

-- When a partner leaves, the other can't start a talk or buy a pass for a couple that has ended.
-- The payment stays for tax records, with no link to the person.
reset role;
update payments set status = 'paid' where id = :'id1';
set role authenticated;
select pg_temp.as_user(:'A'); select public.delete_my_account();
select pg_temp.as_user(:'B');
select public.update_state((select version from couples), (select state from couples) || '{"phase":null}') is null as ended_couple_closed;
reset role;
select count(*) = 1 as kept_unlinked from payments where id = :'id1' and user_id is null and couple_id is not null and amount_cents = 7900;
update payments set status = 'refunded' where id = :'id1';
set role service_role;
select pg_temp.try_start(:'B', false) = 'payments unavailable' as ended_couple_refused;
reset role; set role authenticated; select pg_temp.as_user(:'B'); select public.delete_my_account();
reset role;
select count(*) = 2 as kept_without_couple from payments where user_id is null and couple_id is null;
select 'ALL TESTS PASSED' as result;
