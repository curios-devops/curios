// @ts-nocheck: Deno edge function with dynamic Stripe types
// Back from a subscription Checkout: the app sends the Checkout session id; this asks Stripe
// whether it is a completed subscription of the signed-in user and writes the profile with the
// service role. The browser can no longer write the subscription columns (migration
// 20261206130000_server_only_subscription). stripe-webhook writes the same fields when the
// event arrives, so whichever runs first wins and the other repeats the same values.
import Stripe from 'https://esm.sh/stripe@14.21.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  try {
    const { sessionId } = await req.json().catch(() => ({}));
    if (typeof sessionId !== 'string' || !sessionId.startsWith('cs_')) return json({ error: 'Invalid session' }, 400);

    const url = Deno.env.get('SUPABASE_URL') ?? '';
    const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '');
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    const { data: { user } } = await anon.auth.getUser(token);
    if (!user) return json({ error: 'Authentication failed' }, 401);

    const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') || '', {
      apiVersion: '2023-10-16',
      httpClient: Stripe.createFetchHttpClient(),
    });
    const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['subscription'] });
    if (session.mode !== 'subscription' || !session.subscription) return json({ error: 'Not a subscription' }, 400);
    if (session.client_reference_id !== user.id) return json({ error: 'Not your subscription' }, 403);
    if (session.status !== 'complete') return json({ active: false, reason: session.status });

    const sub = session.subscription;
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const { error } = await admin.from('profiles').update({
      stripe_customer_id: session.customer as string,
      stripe_subscription_id: sub.id,
      stripe_price_id: sub.items.data[0].price.id,
      subscription_status: sub.status,
      subscription_period_start: new Date(sub.current_period_start * 1000).toISOString(),
      subscription_period_end: new Date(sub.current_period_end * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', user.id);
    if (error) throw error;
    return json({ active: sub.status === 'active', status: sub.status });
  } catch (e) {
    console.error('subscription-claim failed', e);
    return json({ error: e instanceof Error ? e.message : 'failed' }, 500);
  }
});
