import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { Stripe } from "https://esm.sh/stripe@12.1.1";

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') || '', {
  apiVersion: '2023-10-16',
  httpClient: Stripe.createFetchHttpClient(),
});

const supabaseUrl = Deno.env.get('SUPABASE_URL');
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

const supabase = createClient(supabaseUrl ?? '', supabaseServiceKey ?? '');

serve(async (req) => {
  try {
    // Verify request method
    if (req.method !== 'POST') {
      return new Response('Method not allowed', { status: 405 });
    }

    // Get the stripe signature from headers
    const signature = req.headers.get('stripe-signature');
    if (!signature) {
      return new Response('No signature', { status: 400 });
    }

    // Get the webhook secret
    const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
    if (!webhookSecret) {
      console.error('Missing STRIPE_WEBHOOK_SECRET');
      return new Response('Webhook secret missing', { status: 500 });
    }

    // Get the raw body
    const body = await req.text();

    let event;
    try {
      // Use constructEventAsync for Deno compatibility
      event = await stripe.webhooks.constructEventAsync(
        body,
        signature,
        webhookSecret,
        undefined,
        Stripe.createSubtleCryptoProvider()
      );
    } catch (err) {
      console.error(`Webhook signature verification failed: ${errMessage(err)}`);
      return new Response(`Webhook Error: ${errMessage(err)}`, { status: 400 });
    }

    // Handle the event
    try {
      switch (event.type) {
        case 'checkout.session.completed': {
          const session = event.data.object;
          await handleCheckoutSession(session);
          break;
        }
        case 'customer.subscription.updated': {
          const subscription = event.data.object;
          await handleSubscriptionUpdate(subscription);
          break;
        }
        case 'customer.subscription.deleted': {
          const subscription = event.data.object;
          await handleSubscriptionDeletion(subscription);
          break;
        }
        default: {
          console.log(`Unhandled event type: ${event.type}`);
        }
      }

      return new Response(JSON.stringify({ received: true }), {
        headers: { 'Content-Type': 'application/json' },
        status: 200,
      });
    } catch (err) {
      console.error(`Error handling webhook event: ${errMessage(err)}`);
      return new Response(
        JSON.stringify({ error: 'Error handling webhook event' }), 
        { 
          status: 500,
          headers: { 'Content-Type': 'application/json' }
        }
      );
    }
  } catch (err) {
    console.error(`General webhook error: ${errMessage(err)}`);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }), 
      { 
        status: 500,
        headers: { 'Content-Type': 'application/json' }
      }
    );
  }
});

const errMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

async function handleCheckoutSession(session: Stripe.Checkout.Session) {
  const userId = session.client_reference_id;
  if (!userId) {
    throw new Error('No client_reference_id in session');
  }
  if (session.mode === 'payment' && session.metadata?.kind === 'credits') {
    await handleCreditPack(session, userId);
    return;
  }

  const subscription = await stripe.subscriptions.retrieve(session.subscription as string);

  // A reactivation checkout creates a NEW subscription; cancel any older one still
  // hanging on the customer (e.g. past_due retrying a failed card) so the user
  // can't be double-charged if the old retry later succeeds.
  const otherSubs = await stripe.subscriptions.list({
    customer: session.customer as string,
    status: 'all',
    limit: 10,
  });
  for (const old of otherSubs.data) {
    if (old.id !== subscription.id && !['canceled', 'incomplete_expired'].includes(old.status)) {
      await stripe.subscriptions.cancel(old.id);
      console.log('Canceled superseded subscription:', old.id);
    }
  }

  const { error } = await supabase
    .from('profiles')
    .update({
      stripe_customer_id: session.customer as string,
      stripe_subscription_id: subscription.id,
      stripe_price_id: subscription.items.data[0].price.id,
      subscription_status: subscription.status,
      subscription_period_start: new Date(subscription.current_period_start * 1000).toISOString(),
      subscription_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
      // Reset the daily Pro Credits battery to the pro allotment so a new
      // subscriber isn't left pinned at their earlier free count for the day.
      // 25 = VITE_PRO_DAILY_PRO_CREDITS default (src/config/proCredits.ts).
      remaining_credits: 25,
      credits_reset_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
    .eq('id', userId);

  if (error) throw error;
}

async function handleSubscriptionUpdate(subscription: Stripe.Subscription) {
  const { data: profile, error: fetchError } = await supabase
    .from('profiles')
    .select('id')
    .eq('stripe_subscription_id', subscription.id)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!profile) return;

  const { error } = await supabase
    .from('profiles')
    .update({
      subscription_status: subscription.status,
      subscription_period_start: new Date(subscription.current_period_start * 1000).toISOString(),
      subscription_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
      stripe_price_id: subscription.items.data[0].price.id,
      // Top up the daily Pro Credits battery to the pro allotment while active.
      ...(subscription.status === 'active'
        ? { remaining_credits: 25, credits_reset_at: new Date().toISOString() }
        : {}),
      updated_at: new Date().toISOString()
    })
    .eq('id', profile.id);

  if (error) throw error;
}

async function handleSubscriptionDeletion(subscription: Stripe.Subscription) {
  const { data: profile, error: fetchError } = await supabase
    .from('profiles')
    .select('id')
    .eq('stripe_subscription_id', subscription.id)
    .maybeSingle();

  if (fetchError) throw fetchError;
  if (!profile) return;

  const { error } = await supabase
    .from('profiles')
    .update({
      subscription_status: 'inactive',
      updated_at: new Date().toISOString()
    })
    .eq('id', profile.id);

  if (error) throw error;
}
// Credit pack paid: add its credits once (the session id makes webhook retries harmless, and
// it is the same id credits-claim uses, so the two never double a pack). Whichever of the two
// runs first (this event, or credits-claim on the user's return from Checkout) adds the credits.
// With auto-recharge the saved card is kept for credits-recharge.
async function handleCreditPack(session: Stripe.Checkout.Session, userId: string) {
  if (session.payment_status !== 'paid') return;
  const credits = Number(session.metadata?.credits) || 0;
  if (!credits) throw new Error('Credit pack without a credit count');
  const { error } = await supabase.rpc('add_purchased_credits', {
    p_user: userId, p_credits: credits, p_id: session.id, p_amount_cents: session.amount_total ?? null, p_kind: 'pack',
  });
  if (error) throw error;

  // The customer id stays as the subscription set it; credits-recharge reads the customer from
  // the saved card itself.
  if (session.metadata?.autoRecharge !== 'true' || !session.payment_intent) return;
  const pi = await stripe.paymentIntents.retrieve(session.payment_intent as string);
  const pm = typeof pi.payment_method === 'string' ? pi.payment_method : pi.payment_method?.id;
  if (!pm) return;
  const { error: profileError } = await supabase.from('profiles')
    .update({ recharge_payment_method: pm, auto_recharge: true, updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (profileError) throw profileError;
}
