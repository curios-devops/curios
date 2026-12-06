// @ts-nocheck: Deno edge function with dynamic Stripe types
// Auto-recharge: buys one more credit pack with the card saved at the last pack purchase, when
// the signed-in user has run out (plan allowance spent and purchased credits below one pack's
// worth of a typical action). Called by the app when a spend fails; never charges twice within
// 10 minutes. A declined card or one that needs the user (3-D Secure) turns auto-recharge off.
import Stripe from 'https://esm.sh/stripe@14.21.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const CREDITS_PRICE_ID = Deno.env.get('STRIPE_CREDITS_PRICE_ID') || 'price_1UjSnBBIQFhjr01IAj9Av3fS';
const LOW_BALANCE = 50; // recharge only when fewer purchased credits than this remain
const COOLDOWN_MS = 10 * 60 * 1000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  try {
    const url = Deno.env.get('SUPABASE_URL') ?? '';
    const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '');
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    const { data: { user } } = await anon.auth.getUser(token);
    if (!user) return json({ error: 'Authentication failed' }, 401);

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const { data: p, error } = await admin.from('profiles')
      .select('auto_recharge, recharge_payment_method, purchased_credits, last_recharge_at')
      .eq('id', user.id).single();
    if (error || !p) return json({ error: 'No profile' }, 404);
    if (!p.auto_recharge || !p.recharge_payment_method) return json({ recharged: false, reason: 'off' });
    if (p.purchased_credits >= LOW_BALANCE) return json({ recharged: false, reason: 'not_low' });
    if (p.last_recharge_at && Date.now() - new Date(p.last_recharge_at).getTime() < COOLDOWN_MS) {
      return json({ recharged: false, reason: 'cooldown' });
    }

    const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') || '', {
      apiVersion: '2023-10-16',
      httpClient: Stripe.createFetchHttpClient(),
    });
    const price = await stripe.prices.retrieve(CREDITS_PRICE_ID);
    const credits = Number(price.metadata?.credits) || 0;
    if (!price.active || !credits || !price.unit_amount) return json({ error: 'Invalid price configuration' }, 500);
    const pm = await stripe.paymentMethods.retrieve(p.recharge_payment_method);
    if (!pm.customer) return json({ error: 'Saved card has no customer' }, 409);

    // Claim the cooldown first so two tabs can't both charge.
    await admin.from('profiles').update({ last_recharge_at: new Date().toISOString() }).eq('id', user.id);

    let pi;
    try {
      pi = await stripe.paymentIntents.create({
        amount: price.unit_amount,
        currency: price.currency,
        customer: typeof pm.customer === 'string' ? pm.customer : pm.customer.id,
        payment_method: pm.id,
        off_session: true,
        confirm: true,
        description: `Curios credits auto-recharge (${credits})`,
        metadata: { userId: user.id, kind: 'credits-auto', credits: String(credits) },
      }, { idempotencyKey: `credits-recharge-${user.id}-${Math.floor(Date.now() / COOLDOWN_MS)}` });
    } catch (e) {
      await admin.from('profiles').update({ auto_recharge: false }).eq('id', user.id);
      return json({ recharged: false, reason: 'card_failed', message: e?.message }, 402);
    }
    if (pi.status !== 'succeeded') {
      await admin.from('profiles').update({ auto_recharge: false }).eq('id', user.id);
      return json({ recharged: false, reason: pi.status }, 402);
    }
    const { error: addError } = await admin.rpc('add_purchased_credits', {
      p_user: user.id, p_credits: credits, p_id: pi.id, p_amount_cents: pi.amount, p_kind: 'auto',
    });
    if (addError) throw addError;
    return json({ recharged: true, credits });
  } catch (e) {
    console.error('credits-recharge failed', e);
    return json({ error: e instanceof Error ? e.message : 'failed' }, 500);
  }
});
