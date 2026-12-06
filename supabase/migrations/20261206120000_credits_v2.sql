-- Credits v2 (2026-12-06): one credit per action, per-second media; daily / weekly / monthly
-- allowance per plan + purchased credits that never expire (credit pack, auto-recharge).
--
-- Every spend goes through spend_credits() (security definer). The credit columns can't be
-- written by the browser: protect_credit_columns() keeps them as they were for the
-- anon/authenticated roles, so a user can't top themselves up. Fully idempotent.

alter table public.profiles
  add column if not exists credits_day date,
  add column if not exists credits_day_used integer not null default 0,
  add column if not exists credits_week date,
  add column if not exists credits_week_used integer not null default 0,
  add column if not exists credits_month date,
  add column if not exists credits_month_used integer not null default 0,
  add column if not exists purchased_credits integer not null default 0,
  add column if not exists auto_recharge boolean not null default false,
  add column if not exists recharge_payment_method text,
  add column if not exists last_recharge_at timestamptz;

-- Plan allowances (the guest row is read by the browser; guests are counted on the device).
create table if not exists public.credit_plans (
  tier text primary key check (tier in ('guest', 'free', 'pro')),
  monthly integer not null,
  weekly integer not null,
  daily integer not null
);
alter table public.credit_plans enable row level security;
drop policy if exists "Credit plans are public" on public.credit_plans;
create policy "Credit plans are public" on public.credit_plans for select using (true);
insert into public.credit_plans (tier, monthly, weekly, daily) values
  ('guest', 100, 25, 10),
  ('free', 1000, 250, 50),
  ('pro', 10000, 2500, 500)
on conflict (tier) do nothing;

-- One row per paid top-up; the Stripe id makes crediting idempotent (webhook retries).
create table if not exists public.credit_purchases (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  credits integer not null,
  amount_cents integer,
  kind text not null default 'pack',
  created_at timestamptz not null default now()
);
alter table public.credit_purchases enable row level security;
drop policy if exists "Users read own credit purchases" on public.credit_purchases;
create policy "Users read own credit purchases" on public.credit_purchases for select using (auth.uid() = user_id);

create or replace function public.protect_credit_columns() returns trigger
language plpgsql as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.credits_day := null; new.credits_day_used := 0;
      new.credits_week := null; new.credits_week_used := 0;
      new.credits_month := null; new.credits_month_used := 0;
      new.purchased_credits := 0; new.auto_recharge := false;
      new.recharge_payment_method := null; new.last_recharge_at := null;
    else
      new.credits_day := old.credits_day; new.credits_day_used := old.credits_day_used;
      new.credits_week := old.credits_week; new.credits_week_used := old.credits_week_used;
      new.credits_month := old.credits_month; new.credits_month_used := old.credits_month_used;
      new.purchased_credits := old.purchased_credits; new.auto_recharge := old.auto_recharge;
      new.recharge_payment_method := old.recharge_payment_method; new.last_recharge_at := old.last_recharge_at;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists protect_credit_columns on public.profiles;
create trigger protect_credit_columns before insert or update on public.profiles
  for each row execute function public.protect_credit_columns();

-- Spend `amount` credits for the signed-in user: the plan's allowance first (what is left of
-- today, this week and this month, whichever is smallest), then purchased credits. All or
-- nothing. amount = 0 only reads the state. Periods are UTC days, ISO weeks, calendar months.
create or replace function public.spend_credits(amount integer)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  p public.profiles%rowtype;
  plan public.credit_plans%rowtype;
  today date := (now() at time zone 'utc')::date;
  wk date := date_trunc('week', (now() at time zone 'utc'))::date;
  mo date := date_trunc('month', (now() at time zone 'utc'))::date;
  d integer; w integer; m integer; allowance integer; from_plan integer; from_paid integer;
  ok boolean;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if amount is null or amount < 0 or amount > 2000 then raise exception 'invalid amount'; end if;

  select * into p from public.profiles where id = uid for update;
  if not found then raise exception 'no profile'; end if;
  select * into plan from public.credit_plans where tier = case when p.is_pro then 'pro' else 'free' end;

  d := case when p.credits_day = today then p.credits_day_used else 0 end;
  w := case when p.credits_week = wk then p.credits_week_used else 0 end;
  m := case when p.credits_month = mo then p.credits_month_used else 0 end;
  allowance := greatest(0, least(plan.daily - d, plan.weekly - w, plan.monthly - m));
  from_plan := least(amount, allowance);
  from_paid := amount - from_plan;
  ok := from_paid <= p.purchased_credits;

  if ok and amount > 0 then
    update public.profiles set
      credits_day = today, credits_day_used = d + from_plan,
      credits_week = wk, credits_week_used = w + from_plan,
      credits_month = mo, credits_month_used = m + from_plan,
      purchased_credits = purchased_credits - from_paid
    where id = uid;
    d := d + from_plan; w := w + from_plan; m := m + from_plan;
    p.purchased_credits := p.purchased_credits - from_paid;
  end if;

  return jsonb_build_object(
    'ok', ok,
    'tier', case when p.is_pro then 'pro' else 'free' end,
    'daily', plan.daily, 'weekly', plan.weekly, 'monthly', plan.monthly,
    'day_left', plan.daily - d, 'week_left', plan.weekly - w, 'month_left', plan.monthly - m,
    'purchased', p.purchased_credits,
    'auto_recharge', p.auto_recharge,
    'can_recharge', p.recharge_payment_method is not null
  );
end $$;

revoke all on function public.spend_credits(integer) from public, anon;
grant execute on function public.spend_credits(integer) to authenticated;

-- Auto-recharge on/off. On needs a card saved by an earlier pack purchase.
create or replace function public.set_auto_recharge(enabled boolean)
returns boolean
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); result boolean;
begin
  if uid is null then raise exception 'not signed in'; end if;
  update public.profiles
     set auto_recharge = enabled and recharge_payment_method is not null
   where id = uid
  returning auto_recharge into result;
  return coalesce(result, false);
end $$;

revoke all on function public.set_auto_recharge(boolean) from public, anon;
grant execute on function public.set_auto_recharge(boolean) to authenticated;

-- Server only (Stripe webhook / auto-recharge): add a paid top-up once per Stripe id.
create or replace function public.add_purchased_credits(p_user uuid, p_credits integer, p_id text, p_amount_cents integer, p_kind text)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into public.credit_purchases (id, user_id, credits, amount_cents, kind)
  values (p_id, p_user, p_credits, p_amount_cents, coalesce(p_kind, 'pack'))
  on conflict (id) do nothing;
  if not found then return false; end if;
  update public.profiles set purchased_credits = purchased_credits + p_credits where id = p_user;
  return true;
end $$;

revoke all on function public.add_purchased_credits(uuid, integer, text, integer, text) from public, anon, authenticated;
grant execute on function public.add_purchased_credits(uuid, integer, text, integer, text) to service_role;
