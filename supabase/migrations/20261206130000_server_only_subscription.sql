-- Only the server makes someone Pro (2026-12-06).
--
-- /subscription/success used to write subscription_status = 'active' from the browser, and the
-- profiles RLS lets a user update their own row, so anyone could make themselves Pro without
-- paying. From now on the subscription columns are written only with the service role:
-- stripe-webhook (Stripe events), subscription-claim (verifies the Checkout session on return)
-- and cancel-subscription. Browser inserts start inactive; browser updates keep the old values.

create or replace function public.protect_subscription_columns() returns trigger
language plpgsql as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.subscription_status := 'inactive';
      new.subscription_period_start := null; new.subscription_period_end := null;
      new.stripe_customer_id := null; new.stripe_subscription_id := null; new.stripe_price_id := null;
    else
      new.subscription_status := old.subscription_status;
      new.subscription_period_start := old.subscription_period_start;
      new.subscription_period_end := old.subscription_period_end;
      new.stripe_customer_id := old.stripe_customer_id;
      new.stripe_subscription_id := old.stripe_subscription_id;
      new.stripe_price_id := old.stripe_price_id;
    end if;
  end if;
  return new;
end $$;

alter function public.protect_subscription_columns() owner to postgres;

-- Same-timing triggers fire in name order: this one must run before on_subscription_change
-- (which tops up remaining_searches when the status turns active), hence the "a_" prefix.
drop trigger if exists a_protect_subscription_columns on public.profiles;
create trigger a_protect_subscription_columns before insert or update on public.profiles
  for each row execute function public.protect_subscription_columns();
