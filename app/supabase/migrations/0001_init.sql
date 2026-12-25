-- Bothways: couples, private check-ins and private notes.
--
-- Privacy model
--   couples.state   Shared JSON both partners can read. Clients change it only
--                   through update_state(), which refuses to touch the
--                   server-owned keys (code, joined, names, checkinDone,
--                   jointLocked).
--   checkins        Safety answers. Only the owner can read their row; nobody
--                   can write it directly. submit_checkin() decides the flag
--                   on the server and sets the couple-wide lock without saying
--                   who triggered it.
--   private_notes   Prep notes and debrief ratings. Owner-only.
--
-- Create the project in the Sydney region (ap-southeast-2) and enable
-- anonymous sign-ins (Authentication > Providers) before running this.

create extension if not exists pgcrypto;

create table public.couples (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  state jsonb not null,
  version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.members (
  couple_id uuid not null references public.couples (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('A', 'B')),
  created_at timestamptz not null default now(),
  primary key (couple_id, role),
  unique (user_id)
);

create table public.checkins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  couple_id uuid not null references public.couples (id) on delete cascade,
  answers jsonb not null,
  flagged boolean not null,
  created_at timestamptz not null default now()
);

create table public.private_notes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  couple_id uuid not null references public.couples (id) on delete cascade,
  prep jsonb not null default '{}'::jsonb,
  debrief jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.couples enable row level security;
alter table public.members enable row level security;
alter table public.checkins enable row level security;
alter table public.private_notes enable row level security;

-- Helpers (security definer so policies don't recurse through members' RLS).
create or replace function public.my_couple_id() returns uuid
language sql stable security definer set search_path = public as $$
  select couple_id from public.members where user_id = auth.uid()
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.members where user_id = auth.uid()
$$;

-- couples: members can read their own couple. No direct writes.
create policy couples_select on public.couples for select to authenticated
  using (id = public.my_couple_id());

-- members: see who is in your own couple.
create policy members_select on public.members for select to authenticated
  using (couple_id = public.my_couple_id());

-- checkins: owner can read their own row only. Writes go through submit_checkin().
create policy checkins_select_own on public.checkins for select to authenticated
  using (user_id = auth.uid());

-- private_notes: owner only, and only for their own couple.
create policy notes_select_own on public.private_notes for select to authenticated
  using (user_id = auth.uid());
create policy notes_insert_own on public.private_notes for insert to authenticated
  with check (user_id = auth.uid() and couple_id = public.my_couple_id());
create policy notes_update_own on public.private_notes for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and couple_id = public.my_couple_id());

revoke all on public.couples, public.members, public.checkins, public.private_notes from anon;
grant select on public.couples, public.members, public.checkins to authenticated;
grant select, insert, update on public.private_notes to authenticated;

-- ---------- functions ----------

create or replace function public.create_couple(p_name text, p_state jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_code text;
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then
    raise exception 'already in a couple';
  end if;
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1);
    end loop;
    exit when not exists (select 1 from couples where code = v_code);
  end loop;
  insert into couples (code, state)
  values (
    v_code,
    p_state || jsonb_build_object(
      'code', v_code,
      'joined', false,
      'names', jsonb_build_object('A', left(coalesce(p_name, ''), 40), 'B', ''),
      'checkinDone', '{"A": false, "B": false}'::jsonb,
      'jointLocked', false
    )
  )
  returning id into v_id;
  insert into members (couple_id, user_id, role) values (v_id, auth.uid(), 'A');
  return v_id;
end $$;

create or replace function public.join_couple(p_code text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then
    raise exception 'already in a couple';
  end if;
  select id into v_id from couples where code = upper(trim(p_code)) for update;
  if v_id is null then raise exception 'code not found'; end if;
  if exists (select 1 from members where couple_id = v_id and role = 'B') then
    raise exception 'couple is full';
  end if;
  insert into members (couple_id, user_id, role) values (v_id, auth.uid(), 'B');
  update couples
     set state = jsonb_set(jsonb_set(state, '{joined}', 'true'), '{names,B}', to_jsonb(left(coalesce(p_name, ''), 40))),
         version = version + 1,
         updated_at = now()
   where id = v_id;
  return v_id;
end $$;

-- Must match SAFETY_QUESTIONS in src/flow/content.ts.
create or replace function public.checkin_is_flagged(p_answers jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select
    coalesce(p_answers->>'hurt', 'skip') in ('yes', 'skip')
    or coalesce(p_answers->>'afraid', 'skip') in ('yes', 'skip')
    or coalesce(p_answers->>'threaten', 'skip') in ('yes', 'skip')
    or coalesce(p_answers->>'control', 'skip') in ('yes', 'skip')
    or coalesce(p_answers->>'pressure', 'skip') in ('yes', 'skip')
    or coalesce(p_answers->>'speak', 'skip') in ('no', 'skip')
$$;

create or replace function public.refresh_checkin_state(p_couple uuid) returns void
language sql security definer set search_path = public as $$
  update couples c
     set state = c.state
           || jsonb_build_object(
                'checkinDone', jsonb_build_object(
                  'A', exists (select 1 from checkins k join members m on m.user_id = k.user_id
                                where m.couple_id = c.id and m.role = 'A'),
                  'B', exists (select 1 from checkins k join members m on m.user_id = k.user_id
                                where m.couple_id = c.id and m.role = 'B')),
                'jointLocked', exists (select 1 from checkins k where k.couple_id = c.id and k.flagged)),
         version = c.version + 1,
         updated_at = now()
   where c.id = p_couple
$$;

create or replace function public.submit_checkin(p_answers jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := my_couple_id();
  v_flag boolean := checkin_is_flagged(p_answers);
begin
  if v_couple is null then raise exception 'not in a couple'; end if;
  insert into checkins (user_id, couple_id, answers, flagged)
  values (auth.uid(), v_couple, p_answers, v_flag)
  on conflict (user_id) do update set answers = excluded.answers, flagged = excluded.flagged, created_at = now();
  perform refresh_checkin_state(v_couple);
  return v_flag;
end $$;

create or replace function public.retake_checkin() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := my_couple_id();
begin
  if v_couple is null then raise exception 'not in a couple'; end if;
  -- A flagged check-in can't be retaken: nobody can be pressured into changing
  -- their answers to reopen joint conversations. Deleting the account still works.
  if exists (select 1 from checkins where user_id = auth.uid() and flagged) then
    raise exception 'check-in is final';
  end if;
  delete from checkins where user_id = auth.uid();
  perform refresh_checkin_state(v_couple);
end $$;

-- Compare-and-set update of the shared state. Returns the new version, or
-- null if someone else changed it first (the client re-reads and retries).
create or replace function public.update_state(p_expected_version integer, p_state jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := my_couple_id();
  v_version integer;
begin
  if v_couple is null then raise exception 'not in a couple'; end if;
  update couples c
     set state = p_state || jsonb_build_object(
                   'code', c.state->'code',
                   'joined', c.state->'joined',
                   'names', c.state->'names',
                   'checkinDone', c.state->'checkinDone',
                   'jointLocked', c.state->'jointLocked'),
         version = c.version + 1,
         updated_at = now()
   where c.id = v_couple
     and c.version = p_expected_version
     -- Joint steps stay closed until both check-ins are done and nothing is flagged.
     and (c.state->>'joined')::boolean
     and (c.state#>>'{checkinDone,A}')::boolean
     and (c.state#>>'{checkinDone,B}')::boolean
     and not (c.state->>'jointLocked')::boolean
  returning c.version into v_version;
  return v_version;
end $$;

-- Leave a couple: removes this person's membership, check-in and notes.
-- When the last member leaves, the couple and its shared state are deleted.
create or replace function public.leave_couple() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := my_couple_id();
begin
  if v_couple is null then return; end if;
  delete from checkins where user_id = auth.uid();
  delete from private_notes where user_id = auth.uid();
  delete from members where user_id = auth.uid();
  if not exists (select 1 from members where couple_id = v_couple) then
    delete from couples where id = v_couple;
  else
    update couples set state = jsonb_set(state, '{jointLocked}', 'true'), version = version + 1 where id = v_couple;
  end if;
end $$;

-- Consent records: one per account, for the current wording version. Deleted with the account.
create table public.consents (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  version text not null,
  items text[] not null,
  accepted_at timestamptz not null default now()
);
alter table public.consents enable row level security;
create policy consents_own_read on public.consents for select to authenticated using (user_id = (select auth.uid()));
create policy consents_own_insert on public.consents for insert to authenticated with check (user_id = (select auth.uid()));
create policy consents_own_update on public.consents for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Full account deletion (Apple 5.1.1(v) and APP 11.2): leave the couple, then
-- delete the sign-in record itself. Works whether or not the person is in a couple.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  perform public.leave_couple();
  delete from auth.users where id = auth.uid();
end $$;

revoke execute on all functions in schema public from public, anon;
-- Supabase grants new functions to `authenticated` by default: take back the internal helpers.
revoke execute on function public.refresh_checkin_state(uuid), public.checkin_is_flagged(jsonb) from authenticated;
grant execute on function public.create_couple(text, jsonb), public.join_couple(text, text),
  public.submit_checkin(jsonb), public.retake_checkin(), public.update_state(integer, jsonb),
  public.leave_couple(), public.delete_my_account(), public.my_couple_id(), public.my_role() to authenticated;

-- Live updates for both phones (RLS still applies to what each phone receives).
alter publication supabase_realtime add table public.couples;
