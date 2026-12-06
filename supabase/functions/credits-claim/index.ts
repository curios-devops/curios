// @ts-nocheck: Deno edge function with dynamic Stripe types
// Credit pack, back from Checkout: the app sends the Checkout session id; this asks Stripe
// whether that session is a paid credit pack of the signed-in user and adds its credits once
// (add_purchased_credits is idempotent on the session id, shared with stripe-webhook, so a
// webhook can never double them). With auto-recharge it saves the card. It credits the pack the
// moment the user is back, without waiting for the webhook event.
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
    const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent'] });
    if (session.mode !== 'payment' || session.metadata?.kind !== 'credits') return json({ error: 'Not a credit pack' }, 400);
    if (session.client_reference_id !== user.id) return json({ error: 'Not your purchase' }, 403);
    if (session.payment_status !== 'paid') return json({ claimed: false, reason: session.payment_status });
    const credits = Number(session.metadata?.credits) || 0;
    if (!credits) return json({ error: 'Credit pack without a credit count' }, 500);

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const { data: added, error } = await admin.rpc('add_purchased_credits', {
      p_user: user.id, p_credits: credits, p_id: session.id, p_amount_cents: session.amount_total ?? null, p_kind: 'pack',
    });
    if (error) throw error;

    const pi = session.payment_intent;
    const pm = pi && typeof pi === 'object' ? (typeof pi.payment_method === 'string' ? pi.payment_method : pi.payment_method?.id) : null;
    if (added && session.metadata?.autoRecharge === 'true' && pm) {
      await admin.from('profiles').update({ recharge_payment_method: pm, auto_recharge: true }).eq('id', user.id);
    }
    return json({ claimed: true, added: !!added, credits });
  } catch (e) {
    console.error('credits-claim failed', e);
    return json({ error: e instanceof Error ? e.message : 'failed' }, 500);
  }
});
