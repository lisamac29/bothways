-- Payments: the free first conversation, the monthly pass, and what stays private.
\set ON_ERROR_STOP 1
reset role;
truncate couples, members, checkins, private_notes, passes cascade;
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
begin return 'ok:' || (public.start_pass(u, live)->>'id'); exception when others then return sqlerrm; end $$;
-- What the edge functions send: ended?, paid until, renews?
create function pg_temp.sync(id uuid, sub text, ended boolean, until timestamptz, renews boolean) returns boolean language sql as $$
  select public.sync_pass(id, sub, false, ended, until, renews) $$;
create function pg_temp.stopping() returns text language sql as $$ select coalesce(string_agg(x, ',' order by x), '') from public.passes_to_stop(false) x $$;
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
create function pg_temp.denied(q text) returns boolean language plpgsql as $$
begin execute q; return false; exception when insufficient_privilege then return true; end $$;
select pg_temp.denied('select 1 from passes'), pg_temp.denied('select 1 from billing_config'),
       pg_temp.denied('select public.start_pass(auth.uid(), false)'), pg_temp.denied('select public.note_pass_session(gen_random_uuid(), ''x'')'),
       pg_temp.denied('select public.sync_pass(gen_random_uuid(), ''x'', false, false, now(), true)'),
       pg_temp.denied('select public.pass_paid_by(auth.uid())'), pg_temp.denied('select public.passes_to_stop(false)'),
       pg_temp.denied('select public.couple_pass(public.my_couple_id())'), pg_temp.denied('select public.couple_has_pass(public.my_couple_id())');

-- Someone with no account yet can see the price, and nothing else.
reset role; grant execute on function pg_temp.denied(text) to anon; set role anon;
select pg_temp.as_user('');
select public.my_pass() @> '{"enabled":true,"needed":false,"active":false,"mine":false,"paidUntil":null,"amountCents":1299}' as price_before_signing_up;
select pg_temp.denied('select 1 from passes');

-- Checkout: a live key is refused in test mode, a test key works.
reset role; set role service_role;
select pg_temp.try_start(:'A', true) = 'payments unavailable' as live_key_refused;
select pg_temp.try_start(:'E', false) = 'payments unavailable' as no_couple_refused;
select public.start_pass(:'A', false) as p1 \gset
select (:'p1')::jsonb @> '{"amountCents":1299,"currency":"aud","webUrl":"https://app.example.com","replaces":[]}' as first_checkout;
select (:'p1')::jsonb->>'id' as id1 \gset
select public.note_pass_session(:'id1', 'cs_1');
-- The other partner opens one too: the first is handed back to be closed.
select public.start_pass(:'B', false) as p2 \gset
select (:'p2')::jsonb->>'id' as id2, (:'p2')::jsonb->'replaces' = '["cs_1"]' as first_page_closed \gset
select :'first_page_closed';
select pg_temp.sync(gen_random_uuid(), 'sub_x', false, now(), true) = false as unknown_pass_ignored;

-- A pays: both are covered. Only A is told that they pay.
select pg_temp.sync(:'id1', 'sub_1', false, now() + interval '1 month', true), pg_temp.sync(:'id1', 'sub_1', false, now() + interval '1 month', true) as repeat_is_safe;
select pg_temp.try_start(:'B', false) = 'pass already active' as cant_buy_twice;
do $$ begin perform public.sync_pass((select id from passes where provider_subscription_id = 'sub_1'), 'sub_9', false, false, now(), true); raise exception 'should fail';
exception when others then if sqlerrm <> 'pass does not match' then raise; end if; end $$;
do $$ begin perform public.sync_pass((select id from passes where provider_subscription_id = 'sub_1'), 'sub_1', true, false, now(), true); raise exception 'should fail';
exception when others then if sqlerrm <> 'pass does not match' then raise; end if; end $$;
select public.pass_paid_by(:'A') = 'sub_1' as payer_can_cancel, public.pass_paid_by(:'B') is null as other_partner_cannot;
select pg_temp.stopping() = '' as nothing_to_stop;
reset role; set role authenticated;
select pg_temp.as_user(:'A'); select public.my_pass() as pass_a \gset
select pg_temp.as_user(:'B'); select public.my_pass() as pass_b \gset
select (:'pass_a')::jsonb @> '{"active":true,"needed":false,"renews":true,"mine":true}' as payer_sees, (:'pass_b')::jsonb @> '{"active":true,"needed":false,"mine":false}' as partner_sees;
select (:'pass_a')::jsonb - 'mine' = (:'pass_b')::jsonb - 'mine' as same_otherwise;
select (select array_agg(k order by k) from jsonb_object_keys((:'pass_b')::jsonb) k)
     = array['active','amountCents','currency','enabled','mine','needed','overdue','paidUntil','renews'] as nothing_else_is_said;
select pg_temp.go('null') = 'ok' as next_one_opens, pg_temp.go('"appreciate"') = 'ok' as next_one_starts, pg_temp.go('"done"') = 'ok';

-- A price change leaves an existing pass as it was.
reset role; update billing_config set amount_cents = 1999; set role authenticated;
select public.my_pass()->>'amountCents' = '1299' as keeps_its_price;
reset role; update billing_config set amount_cents = 1299; set role service_role;

-- A late renewal gets 3 days, then the next conversation waits. A second subscription isn't offered.
select pg_temp.sync(:'id1', 'sub_1', false, now() - interval '2 days', true);
reset role; set role authenticated; select public.my_pass() @> '{"active":true,"overdue":false}' as grace;
reset role; set role service_role; select pg_temp.sync(:'id1', 'sub_1', false, now() - interval '4 days', true);
select pg_temp.try_start(:'B', false) = 'pass overdue' as no_second_subscription;
reset role; set role authenticated; select public.my_pass() @> '{"active":false,"overdue":true,"needed":true}' as overdue;
select pg_temp.go('null') = 'pass required' as overdue_blocks_next;

-- Cancelled: runs to the end of the paid month with no grace, then they can subscribe again.
reset role; set role service_role; select pg_temp.sync(:'id1', 'sub_1', false, now() + interval '5 days', false);
reset role; set role authenticated; select public.my_pass() @> '{"active":true,"renews":false,"needed":false}' as cancelled_still_runs;
reset role; set role service_role; select pg_temp.sync(:'id1', 'sub_1', false, now() - interval '1 minute', false);
reset role; set role authenticated; select public.my_pass() @> '{"active":false,"overdue":false,"needed":true}' as then_stops;
reset role; set role service_role; select pg_temp.try_start(:'A', false) like 'ok:%' as can_subscribe_again;
select pg_temp.sync(:'id1', 'sub_1', true, now(), false), pg_temp.sync(:'id1', 'sub_1', false, now() + interval '1 month', true) = false as ended_is_final;

-- If two subscriptions ever slip through, the later one is stopped.
reset role; update passes set status = 'active', renews = true, paid_until = now() + interval '1 month' where id = :'id1';
set role service_role; select pg_temp.sync(:'id2', 'sub_2', false, now() + interval '1 month', true);
reset role; update passes set created_at = created_at + interval '1 minute' where id = :'id2';
set role service_role; select pg_temp.stopping() = 'sub_2' as later_one_stopped, pg_temp.sync(:'id2', 'sub_2', true, now(), false);

-- A test pass doesn't count once payments go live.
reset role; update billing_config set livemode = true; set role authenticated;
select public.my_pass()->>'active' = 'false' as test_pass_not_in_live;
reset role; update billing_config set livemode = false;

-- Before a partner joins, there is nothing to pay for.
set role authenticated;
select pg_temp.as_user(:'D'); select public.create_couple('Dee', '{"phase":null}') is not null;
reset role; set role service_role;
select pg_temp.try_start(:'D', false) = 'payments unavailable' as not_joined_refused;

-- When the partner who doesn't pay leaves, the payer's subscription is stopped and no new one is sold.
reset role; set role authenticated;
select pg_temp.as_user(:'B'); select public.delete_my_account();
select pg_temp.as_user(:'A');
select public.update_state((select version from couples), (select state from couples) || '{"phase":null}') is null as ended_couple_closed;
reset role; set role service_role;
select pg_temp.stopping() = 'sub_1' as payer_not_charged_again, pg_temp.try_start(:'A', false) = 'payments unavailable' as ended_couple_refused;

-- When the payer deletes their account it is still stopped, and the record stays with no link to them.
reset role; set role authenticated; select public.delete_my_account();
reset role;
select count(*) = 1 as kept_unlinked from passes where id = :'id1' and user_id is null and couple_id is null and amount_cents = 1299;
set role service_role; select pg_temp.stopping() = 'sub_1' as still_stopped;
select pg_temp.sync(:'id1', 'sub_1', true, now(), false), pg_temp.stopping() = '' as all_stopped;
select 'ALL TESTS PASSED' as result;
