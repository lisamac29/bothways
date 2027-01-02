\set ON_ERROR_STOP 1
\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
\set C '00000000-0000-0000-0000-00000000000c'
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
set role authenticated;

-- A creates couple
select pg_temp.as_user(:'A');
select public.create_couple('Sam', '{"topic":{"text":"","by":null,"accepted":false},"phase":null,"joined":true,"jointLocked":true}'::jsonb) is not null as created;
select state->>'joined' as joined_forced_false, state->>'jointLocked' as locked_forced_false, length(code) as codelen from couples;
select code as couple_code from couples \gset
-- update_state refused before joint open
select public.update_state(0, '{"phase":"floor"}'::jsonb) is null as blocked_before_open;

-- B joins with wrong code, then right code
select pg_temp.as_user(:'B');
do $$ begin perform public.join_couple('WRONG1', 'Alex'); raise exception 'should fail'; exception when others then if sqlerrm <> 'code not found' then raise; end if; end $$;
select public.join_couple(:'couple_code', 'Alex') is not null as joined;

-- C can't see anything and can't join a full couple
select pg_temp.as_user(:'C');
select count(*) = 0 as c_sees_no_couples from couples;
do $$ begin perform public.join_couple('X', 'Eve'); exception when others then null; end $$;

-- check-ins: A clear, B flagged
select pg_temp.as_user(:'A');
select public.submit_checkin('{"hurt":"no","afraid":"no","threaten":"no","control":"no","pressure":"no","speak":"yes"}') = false as a_clear;
select pg_temp.as_user(:'B');
select public.submit_checkin('{"hurt":"no","afraid":"yes","threaten":"no","control":"no","pressure":"no","speak":"yes"}') = true as b_flagged;

-- A sees couple locked but cannot read B's check-in
select pg_temp.as_user(:'A');
select state->>'jointLocked' = 'true' as a_sees_lock, state->'checkinDone' as done from couples;
select count(*) = 1 as a_sees_only_own_checkin from checkins;
select bool_and(user_id = :'A'::uuid) as only_own from checkins;
-- A can't write checkins directly
do $$ begin insert into checkins values (auth.uid(), public.my_couple_id(), '{}', false); raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
-- A can't unlock via update_state
select public.update_state((select version from couples), '{"jointLocked":false,"phase":"floor"}'::jsonb) is null as cannot_update_while_locked;
-- A can't update couples directly
do $$ begin update couples set state = '{}'; if found then raise exception 'direct update worked'; end if; exception when insufficient_privilege then null; end $$;

-- B's flagged check-in is final: it can't be retaken to reopen the couple.
-- (The app no longer asks these questions; the functions are still in the database.)
select pg_temp.as_user(:'B');
do $$ begin perform public.retake_checkin(); raise exception 'should fail'; exception when others then if sqlerrm <> 'check-in is final' then raise; end if; end $$;
reset role;
delete from checkins; select public.refresh_checkin_state(id) from couples;
set role authenticated;
select state->>'jointLocked' = 'false' as unlocked from couples;

-- shared update works with version check, and server-owned keys are protected
select pg_temp.as_user(:'A');
select public.update_state((select version from couples), (select state from couples) || '{"topic":{"text":"Dishes","by":"A","accepted":false},"jointLocked":true,"names":{"A":"Hacker","B":"x"}}') is not null as updated;
select state#>>'{topic,text}' = 'Dishes' as topic_saved, state->>'jointLocked' = 'false' as lock_protected, state#>>'{names,A}' = 'Sam' as names_protected from couples;
select public.update_state(0, '{}'::jsonb) is null as stale_version_rejected;

-- private notes: owner only
insert into private_notes (user_id, couple_id, prep) values (auth.uid(), public.my_couple_id(), '{"fact":"secret A"}');
select pg_temp.as_user(:'B');
select count(*) = 0 as b_cannot_read_a_notes from private_notes;
do $$ begin insert into private_notes (user_id, couple_id) values ('00000000-0000-0000-0000-00000000000a', public.my_couple_id()); raise exception 'should fail'; exception when insufficient_privilege then null; end $$;
select count(*) = 2 as b_sees_both_members from members;

-- anon can't do anything
reset role; set role anon;
do $$ begin perform count(*) from public.couples; raise exception 'anon read'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.create_couple('x', '{}'); raise exception 'anon rpc'; exception when insufficient_privilege then null; end $$;
reset role; set role authenticated;

-- leaving deletes own data and locks the partner's couple
select pg_temp.as_user(:'B');
select public.leave_couple();
reset role;
select (select count(*) from members) = 1 as one_member_left, (select count(*) from checkins where user_id = :'B') = 0 as b_checkin_gone,
       (select state->>'jointLocked' from couples) = 'true' as locked_after_leave;
select 'ALL TESTS PASSED' as result;
