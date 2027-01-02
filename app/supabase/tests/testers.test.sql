-- Only confirmed addresses on the tester list get in. Run after rls.test.sql, on the same database.
\set ON_ERROR_STOP 1
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
create function pg_temp.refused(q text, want text) returns boolean language plpgsql as $$
begin execute q; return false; exception when others then return sqlerrm like '%' || want || '%'; end $$;
grant execute on function pg_temp.as_user(text), pg_temp.refused(text, text) to authenticated;
delete from public.couples;
-- Supabase grants this by default; plain Postgres doesn't.
grant select, insert, update on public.consents to authenticated;
-- A guest couple made before the limit was switched on.
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000e1'), ('00000000-0000-0000-0000-0000000000e2');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select public.create_couple('Old', '{}') is not null;
select code from public.couples \gset
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
select public.join_couple(:'code', 'Guest') is not null;
reset role;
update private.access set testers_only = true;
insert into private.testers values ('one@example.com'), ('two@example.com');

-- New accounts
select pg_temp.refused($$insert into auth.users (id, email) values (gen_random_uuid(), 'stranger@example.com')$$, 'testers only');
select pg_temp.refused($$insert into auth.users (id) values (gen_random_uuid())$$, 'testers only');
insert into auth.users values ('00000000-0000-0000-0000-0000000000d1', 'One@example.com', now()),
  ('00000000-0000-0000-0000-0000000000d2', 'two@example.com', null);

set role authenticated;
-- The old guest can't read, write or start again, but can leave and delete.
select count(*) = 0 from public.couples;
select count(*) = 0 from public.members;
select pg_temp.refused($$select public.update_state(1, '{}')$$, 'testers only');
select pg_temp.refused($$insert into public.consents (version, items) values ('x', '{}')$$, 'row-level security');
select public.delete_my_account();
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select public.delete_my_account();
reset role;
select count(*) = 0 from public.couples;
select count(*) = 0 from auth.users where id::text like '%e_';

-- Testers can use it, once their address is confirmed.
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
select public.create_couple('One', '{}') is not null;
select code from public.couples \gset
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d2');
select pg_temp.refused(format('select public.join_couple(%L, %L)', :'code', 'Two'), 'testers only');
reset role;
update auth.users set email_confirmed_at = now() where email = 'two@example.com';
set role authenticated;
select public.join_couple(:'code', 'Two') is not null;
select public.update_state(1, '{"phase":"floor"}') = 2;
-- Nobody can read or change the list.
select pg_temp.refused('select * from private.testers', 'permission denied');
select pg_temp.refused('update private.access set testers_only = false', 'permission denied');
reset role;
-- No settings row means closed, not open.
delete from private.access;
select not private.email_allowed('stranger@example.com');
select 'TESTERS: ALL TESTS PASSED';
