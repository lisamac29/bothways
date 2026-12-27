-- Bothways: one monthly pass per couple, paid for by either partner.
--
-- The first conversation is free. After that a couple needs a pass to start
-- another one. Support lines, quick exit and account deletion are never behind
-- the pass.
--
-- Stripe holds the subscription and is the source of truth. The stripe-webhook
-- function copies its state into passes.
--
-- Privacy model
--   passes          No client access at all, not even for the payer. The app
--                   only learns what my_pass() returns. It never tells a
--                   person that their partner pays, only whether they do.
--   When an account or couple is deleted, the row stays for tax records but
--   loses its link to the person and the couple.
--
-- Nobody is charged for a couple that has ended: passes_to_stop() lists those
-- subscriptions, and the edge functions cancel them.
--
-- Payments are OFF until billing_config.enabled is set to true, and only test
-- keys work until billing_config.livemode is set to true.

create table public.billing_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  livemode boolean not null default false,
  -- The one place the monthly price lives: the app shows it and Checkout charges
  -- it. A change applies to new passes only.
  amount_cents integer not null default 1299 check (amount_cents > 0),
  currency text not null default 'aud' check (currency = lower(currency)),
  -- Where Checkout sends people back to, e.g. https://app.example.com
  web_url text
);
insert into public.billing_config default values;

create table public.passes (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid references public.couples (id) on delete set null,
  user_id uuid references auth.users (id) on delete set null, -- who pays
  provider text not null default 'stripe' check (provider in ('stripe', 'apple', 'google')),
  livemode boolean not null,
  amount_cents integer not null,
  currency text not null,
  -- pending: payment page opened. active: a subscription exists, paid or overdue. ended: no more charges.
  status text not null default 'pending' check (status in ('pending', 'active', 'ended')),
  renews boolean not null default true, -- false once cancelled
  paid_until timestamptz,
  provider_session_id text unique,
  provider_subscription_id text unique,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index passes_couple on public.passes (couple_id);
create index passes_user on public.passes (user_id);

alter table public.billing_config enable row level security;
alter table public.passes enable row level security;
revoke all on public.billing_config, public.passes from anon, authenticated;
grant select on public.billing_config, public.passes to service_role;

alter table public.couples add column talks_started integer not null default 0;

-- The couple's subscription, if there is one. Test ones stop counting once the
-- app is switched to live payments.
create or replace function public.couple_pass(p_couple uuid) returns public.passes
language sql stable security definer set search_path = public as $$
  select p.* from passes p, billing_config b
   where p.couple_id = p_couple and p.status = 'active' and p.livemode = b.livemode
   order by p.paid_until desc limit 1
$$;

-- Is it paid up? A renewing pass gets 3 extra days, so a slow or retried
-- payment doesn't lock anyone out.
create or replace function public.couple_has_pass(p_couple uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p.paid_until + case when p.renews then interval '3 days' else interval '0' end > now(), false)
    from couple_pass(p_couple) p
$$;

-- Everything the app may know about payment. "mine" is true only for the payer.
create or replace function public.my_pass() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'enabled', b.enabled,
           'needed', b.enabled and coalesce(c.talks_started, 0) >= 1 and not couple_has_pass(c.id),
           'active', couple_has_pass(c.id),
           'overdue', coalesce(p.renews, false) and not couple_has_pass(c.id),
           'paidUntil', p.paid_until,
           'renews', coalesce(p.renews, false),
           'mine', coalesce(p.user_id = auth.uid(), false),
           'amountCents', coalesce(p.amount_cents, b.amount_cents),
           'currency', coalesce(p.currency, b.currency))
    from billing_config b
    left join couples c on c.id = my_couple_id()
    left join lateral couple_pass(c.id) p on true
$$;

-- Called by the create-checkout function only, after it has verified who is asking.
create or replace function public.start_pass(p_user uuid, p_livemode boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  b billing_config;
  c couples;
  v_id uuid;
  v_open jsonb;
begin
  select * into b from billing_config;
  select k.* into c from couples k join members m on m.couple_id = k.id where m.user_id = p_user for update of k;
  -- Only for a couple who can talk now: both joined, and neither has left (jointLocked).
  if not b.enabled or b.web_url is null or b.livemode <> p_livemode or c.id is null
     or not coalesce((c.state->>'joined')::boolean, false)
     or coalesce((c.state->>'jointLocked')::boolean, true) then
    raise exception 'payments unavailable';
  end if;
  if couple_has_pass(c.id) then raise exception 'pass already active'; end if;
  if (couple_pass(c.id)).renews then raise exception 'pass overdue'; end if;
  delete from passes where status = 'pending' and created_at < now() - interval '7 days';
  -- Payment pages this couple already has open. create-checkout closes them, so two can't both be paid.
  select coalesce(jsonb_agg(provider_session_id), '[]'::jsonb) into v_open
    from passes where couple_id = c.id and status = 'pending' and provider_session_id is not null;
  insert into passes (couple_id, user_id, livemode, amount_cents, currency)
  values (c.id, p_user, b.livemode, b.amount_cents, b.currency)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'amountCents', b.amount_cents, 'currency', b.currency,
                            'webUrl', rtrim(b.web_url, '/'), 'replaces', v_open);
end $$;

-- Called by the create-checkout function only.
create or replace function public.note_pass_session(p_id uuid, p_session text) returns void
language sql security definer set search_path = public as $$
  update passes set provider_session_id = p_session where id = p_id
$$;

-- Called by the edge functions with what Stripe says now. Safe to repeat.
create or replace function public.sync_pass(
  p_id uuid, p_subscription text, p_livemode boolean, p_ended boolean, p_paid_until timestamptz, p_renews boolean
) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from passes where id = p_id
              and (livemode <> p_livemode or coalesce(provider_subscription_id, p_subscription) <> p_subscription)) then
    raise exception 'pass does not match';
  end if;
  -- Ended is final, so a late message can't bring a pass back.
  update passes
     set provider_subscription_id = p_subscription, paid_until = p_paid_until, renews = p_renews and not p_ended,
         status = case when p_ended then 'ended' else 'active' end,
         ended_at = case when p_ended then now() end
   where id = p_id and status <> 'ended';
  return found;
end $$;

-- Called by the cancel-pass function only: the subscription this person pays for.
create or replace function public.pass_paid_by(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select p.provider_subscription_id from passes p, billing_config b
   where p.user_id = p_user and p.status = 'active' and p.livemode = b.livemode
   order by p.created_at desc limit 1
$$;

-- Subscriptions that must not be charged again: the payer or couple is gone, a
-- partner has left, or the couple somehow has an earlier one too.
create or replace function public.passes_to_stop(p_livemode boolean) returns setof text
language sql stable security definer set search_path = public as $$
  select p.provider_subscription_id
    from passes p left join couples c on c.id = p.couple_id
   where p.status = 'active' and p.livemode = p_livemode
     and (p.user_id is null or c.id is null or coalesce((c.state->>'jointLocked')::boolean, false)
          or exists (select 1 from passes o where o.couple_id = p.couple_id and o.status = 'active' and o.renews
                      and o.livemode = p.livemode and (o.created_at, o.id) < (p.created_at, p.id)))
$$;

-- As in 0001, plus: count each conversation as it starts, and need a pass to
-- set up or start any after the first. A conversation already under way is
-- never interrupted.
create or replace function public.update_state(p_expected_version integer, p_state jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_couple uuid := my_couple_id();
  c couples;
  v_starting boolean;
  v_resetting boolean;
begin
  if v_couple is null then raise exception 'not in a couple'; end if;
  select * into c from couples where id = v_couple for update;
  -- Joint steps open once both partners have joined, and close for good when one leaves.
  if c.version is distinct from p_expected_version
     or not coalesce((c.state->>'joined')::boolean, false)
     or coalesce((c.state->>'jointLocked')::boolean, true) then
    return null;
  end if;
  v_starting := c.state->>'phase' is null and p_state->>'phase' is not null;
  v_resetting := c.state->>'phase' is not null and p_state->>'phase' is null;
  if (v_starting or v_resetting) and c.talks_started >= 1
     and (select enabled from billing_config) and not couple_has_pass(v_couple) then
    raise exception 'pass required';
  end if;
  update couples
     set state = p_state || jsonb_build_object(
                   'code', c.state->'code',
                   'joined', c.state->'joined',
                   'names', c.state->'names',
                   'checkinDone', c.state->'checkinDone',
                   'jointLocked', c.state->'jointLocked'),
         talks_started = c.talks_started + v_starting::int,
         version = c.version + 1,
         updated_at = now()
   where id = v_couple;
  return c.version + 1;
end $$;

revoke execute on function public.couple_pass(uuid), public.couple_has_pass(uuid), public.my_pass(),
  public.start_pass(uuid, boolean), public.note_pass_session(uuid, text),
  public.sync_pass(uuid, text, boolean, boolean, timestamptz, boolean), public.pass_paid_by(uuid),
  public.passes_to_stop(boolean)
  from public, anon, authenticated;
-- People have no account until they agree to the first screen, and it shows the price.
grant execute on function public.my_pass() to anon, authenticated;
grant execute on function public.start_pass(uuid, boolean), public.note_pass_session(uuid, text),
  public.sync_pass(uuid, text, boolean, boolean, timestamptz, boolean), public.pass_paid_by(uuid),
  public.passes_to_stop(boolean) to service_role;
