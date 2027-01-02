-- Email sign-in, limited to invited testers.
--
-- While private.access.testers_only is true, only confirmed email addresses in
-- private.testers can make an account, start or join a couple, or read anything.
-- The addresses are added in the Supabase SQL editor, never in this public repo:
--   insert into private.testers (email) values ('name@example.com');
-- To open Bothways to everyone:
--   update private.access set testers_only = false;
--
-- People outside the list can still delete an account they made earlier.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table private.testers (
  email text primary key check (email = lower(trim(email)))
);

create table private.access (
  id boolean primary key default true check (id),
  testers_only boolean not null default true
);
insert into private.access default values;

-- Nobody reads these through the API. RLS is on with no policies as a second lock.
alter table private.testers enable row level security;
alter table private.access enable row level security;
revoke all on private.testers, private.access from public, anon, authenticated;

-- Closed if the settings row is ever missing.
create or replace function private.email_allowed(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not coalesce((select testers_only from private.access), true)
      or exists (select 1 from private.testers where email = lower(p_email))
$$;

create or replace function private.has_access() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select private.email_allowed(case when u.email_confirmed_at is not null then u.email end)
      from auth.users u where u.id = auth.uid()), false)
$$;

-- No account for anyone else, so no sign-in email is sent to them either.
create or replace function private.guard_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.email_allowed(new.email) then raise exception 'testers only'; end if;
  return new;
end $$;
create trigger testers_only before insert on auth.users
  for each row execute function private.guard_new_user();

-- Covers create_couple() and join_couple(), which both add a member.
create or replace function private.guard_new_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_access() then raise exception 'testers only'; end if;
  return new;
end $$;
create trigger testers_only before insert on public.members
  for each row execute function private.guard_new_member();

-- Covers update_state() and the check-in functions for guests who joined before this.
-- Leaving still works: leave_couple() is the only update that closes the couple
-- (jointLocked goes to true) after the person's own membership is gone.
create or replace function private.guard_couple_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not private.has_access()
     and exists (select 1 from public.members where user_id = auth.uid()) then
    raise exception 'testers only';
  end if;
  return new;
end $$;
create trigger testers_only before update on public.couples
  for each row execute function private.guard_couple_update();

-- Restrictive policies are added on top of the existing ones: both must pass.
create policy testers_only on public.couples as restrictive for all to authenticated
  using ((select private.has_access())) with check ((select private.has_access()));
create policy testers_only on public.members as restrictive for all to authenticated
  using ((select private.has_access())) with check ((select private.has_access()));
create policy testers_only on public.checkins as restrictive for all to authenticated
  using ((select private.has_access())) with check ((select private.has_access()));
create policy testers_only on public.private_notes as restrictive for all to authenticated
  using ((select private.has_access())) with check ((select private.has_access()));
create policy testers_only on public.consents as restrictive for all to authenticated
  using ((select private.has_access())) with check ((select private.has_access()));

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.has_access() to authenticated;
