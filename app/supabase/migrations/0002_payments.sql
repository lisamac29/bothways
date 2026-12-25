-- Bothways: one pass per couple, bought by either partner.
--
-- The first conversation is free. After that a couple needs a pass to start
-- another one. The safety check-in, support lines and account deletion are
-- never behind the pass.
--
-- Privacy model
--   payments        No client access at all, not even for the payer. The app
--                   only learns what my_pass() returns, which is the same for
--                   both partners and says nothing about who paid, or about
--                   either check-in.
--   Checkout can't be opened while joint conversations are closed, and the
--   refusal is worded the same whatever the reason.
--   When an account or couple is deleted, the payment row stays for tax
--   records but loses its link to the person and the couple.
--
-- Payments are OFF until billing_config.enabled is set to true, and only test
-- keys work until billing_config.livemode is set to true.

create table public.billing_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  livemode boolean not null default false,
  -- The one place the price lives: the app shows it and Checkout charges it.
  amount_cents integer not null default 7900 check (amount_cents > 0),
  currency text not null default 'aud' check (currency = lower(currency)),
  months integer not null default 12 check (months > 0),
  -- Where Checkout sends people back to, e.g. https://app.example.com
  web_url text
);
insert into public.billing_config default values;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid references public.couples (id) on delete set null,
  user_id uuid references auth.users (id) on delete set null,
  provider text not null default 'stripe' check (provider in ('stripe', 'apple', 'google')),
  livemode boolean not null,
  amount_cents integer not null,
  currency text not null,
  months integer not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'refunded')),
  provider_session_id text unique,
  provider_payment_id text unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  pass_ends_at timestamptz
);
create index payments_couple on public.payments (couple_id);
create index payments_user on public.payments (user_id);

alter table public.billing_config enable row level security;
alter table public.payments enable row level security;
revoke all on public.billing_config, public.payments from anon, authenticated;
grant select on public.billing_config, public.payments to service_role;

alter table public.couples add column talks_started integer not null default 0;

-- When the couple's pass ends, or null if they don't have one now. A test
-- payment stops counting once the app is switched to live payments.
create or replace function public.couple_pass_ends(p_couple uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select max(p.pass_ends_at)
    from payments p, billing_config b
   where p.couple_id = p_couple and p.status = 'paid'
     and p.livemode = b.livemode and p.pass_ends_at > now()
$$;

-- Everything the app may know about payment. Same answer for both partners.
create or replace function public.my_pass() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'enabled', b.enabled,
           'needed', b.enabled and coalesce(c.talks_started, 0) >= 1 and couple_pass_ends(c.id) is null,
           'endsAt', couple_pass_ends(c.id),
           'amountCents', b.amount_cents,
           'currency', b.currency,
           'months', b.months)
    from billing_config b
    left join couples c on c.id = my_couple_id()
$$;

-- Called by the create-checkout function only, after it has verified who is asking.
create or replace function public.start_payment(p_user uuid, p_livemode boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  b billing_config;
  c couples;
  v_id uuid;
begin
  select * into b from billing_config;
  select k.* into c from couples k join members m on m.couple_id = k.id where m.user_id = p_user;
  -- One message for every refusal, so it can't hint at a check-in result.
  if not b.enabled or b.web_url is null or b.livemode <> p_livemode or c.id is null
     or not coalesce((c.state->>'joined')::boolean, false)
     or not coalesce((c.state#>>'{checkinDone,A}')::boolean, false)
     or not coalesce((c.state#>>'{checkinDone,B}')::boolean, false)
     or coalesce((c.state->>'jointLocked')::boolean, true) then
    raise exception 'payments unavailable';
  end if;
  if couple_pass_ends(c.id) is not null then raise exception 'pass already active'; end if;
  delete from payments where status = 'pending' and created_at < now() - interval '7 days';
  insert into payments (couple_id, user_id, livemode, amount_cents, currency, months)
  values (c.id, p_user, b.livemode, b.amount_cents, b.currency, b.months)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'amountCents', b.amount_cents, 'currency', b.currency,
                            'months', b.months, 'webUrl', rtrim(b.web_url, '/'));
end $$;

-- Called by the stripe-webhook function only. Safe to call twice for the same payment.
create or replace function public.complete_payment(
  p_id uuid, p_session text, p_payment text, p_livemode boolean, p_amount integer, p_currency text
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  p payments;
begin
  select * into p from payments where id = p_id;
  if p.id is null then return false; end if;
  -- One at a time per couple, so two passes bought at once add up instead of overlapping.
  perform 1 from couples where id = p.couple_id for update;
  select * into p from payments where id = p_id for update;
  if p.status <> 'pending' then return true; end if;
  if p.livemode <> p_livemode or p.amount_cents <> p_amount or p.currency <> lower(p_currency) then
    raise exception 'payment does not match';
  end if;
  update payments
     set status = 'paid', provider_session_id = p_session, provider_payment_id = p_payment, paid_at = now(),
         pass_ends_at = coalesce(
           (select max(o.pass_ends_at) from payments o
             where o.couple_id = p.couple_id and o.status = 'paid' and o.livemode = p.livemode and o.pass_ends_at > now()),
           now()) + make_interval(months => p.months)
   where id = p_id;
  return true;
end $$;

-- Called by the stripe-webhook function only, for a full refund.
create or replace function public.refund_payment(p_payment text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update payments set status = 'refunded' where provider_payment_id = p_payment;
  return found;
end $$;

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
  -- Joint steps stay closed until both check-ins are done and nothing is flagged.
  if c.version is distinct from p_expected_version
     or not coalesce((c.state->>'joined')::boolean, false)
     or not coalesce((c.state#>>'{checkinDone,A}')::boolean, false)
     or not coalesce((c.state#>>'{checkinDone,B}')::boolean, false)
     or coalesce((c.state->>'jointLocked')::boolean, true) then
    return null;
  end if;
  v_starting := c.state->>'phase' is null and p_state->>'phase' is not null;
  v_resetting := c.state->>'phase' is not null and p_state->>'phase' is null;
  if (v_starting or v_resetting) and c.talks_started >= 1
     and (select enabled from billing_config) and couple_pass_ends(v_couple) is null then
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

revoke execute on function public.couple_pass_ends(uuid), public.my_pass(), public.start_payment(uuid, boolean),
  public.complete_payment(uuid, text, text, boolean, integer, text), public.refund_payment(text)
  from public, anon, authenticated;
grant execute on function public.my_pass() to authenticated;
grant execute on function public.start_payment(uuid, boolean),
  public.complete_payment(uuid, text, text, boolean, integer, text), public.refund_payment(text) to service_role;
