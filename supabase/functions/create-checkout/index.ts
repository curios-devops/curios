// @ts-nocheck: Deno edge function with dynamic Stripe types
import { Stripe } from "https://esm.sh/stripe@14.0.0?target=deno";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// The credit pack (10,000 credits, one-time). Price ids aren't secret; the credit count is the
// price's metadata.credits, so Stripe is the single source of truth for what a pack holds.
const CREDITS_PRICE_ID = Deno.env.get('STRIPE_CREDITS_PRICE_ID') || 'price_1UjSnBBIQFhjr01IAj9Av3fS';

function classifyError(error: unknown) {
  const message = error instanceof Error ? error.message : 'Failed to create checkout session';
  const normalized = message.toLowerCase();

  if (normalized.includes('already subscribed')) {
    return { status: 409, code: 'ALREADY_SUBSCRIBED', message };
  }

  if (normalized.includes('invalid subscription interval')) {
    return { status: 400, code: 'INVALID_INTERVAL', message };
  }

  if (normalized.includes('user id is required') || normalized.includes('email is required')) {
    return { status: 400, code: 'MISSING_FIELDS', message };
  }

  if (normalized.includes('invalid price configuration')) {
    return { status: 500, code: 'INVALID_PRICE_CONFIG', message };
  }

  if (normalized.includes('invalid locale')) {
    return { status: 400, code: 'UNSUPPORTED_LOCALE', message };
  }

  if (normalized.includes('already has an active subscription')) {
    return { status: 409, code: 'ACTIVE_SUBSCRIPTION', message };
  }

  return { status: 500, code: 'INTERNAL_SERVER_ERROR', message };
}

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Initialize Stripe
    const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') || '', {
      apiVersion: '2023-10-16',
      httpClient: Stripe.createFetchHttpClient(),
    });

    // Get request data
  const { userId, email, interval, kind, autoRecharge } = await req.json();

    // Validate required fields
    if (!userId?.trim()) {
      throw new Error('User ID is required');
    }
    if (!email?.trim()) {
      throw new Error('Email is required');
    }
    // Credit pack: a one-time payment, no subscription. With auto-recharge the card is saved
    // (setup_future_usage) so credits-recharge can buy the next pack off-session.
    if (kind === 'credits') {
      const price = await stripe.prices.retrieve(CREDITS_PRICE_ID);
      const credits = Number(price.metadata?.credits) || 0;
      if (!price.active || price.type !== 'one_time' || !credits) throw new Error('Invalid price configuration');
      const customers = await stripe.customers.list({ email, limit: 1 });
      const customerId = customers.data[0]?.id;
      const origin = req.headers.get('origin') || 'http://localhost:5173';
      const meta = { userId, kind: 'credits', credits: String(credits), autoRecharge: autoRecharge ? 'true' : 'false' };
      const session = await stripe.checkout.sessions.create({
        customer: customerId,
        customer_email: customerId ? undefined : email,
        customer_creation: customerId ? undefined : 'always',
        client_reference_id: userId,
        payment_method_types: ['card'],
        line_items: [{ price: CREDITS_PRICE_ID, quantity: 1 }],
        mode: 'payment',
        payment_intent_data: { metadata: meta, ...(autoRecharge ? { setup_future_usage: 'off_session' } : {}) },
        success_url: `${origin}/?credits={CHECKOUT_SESSION_ID}`, // credits-claim verifies it
        cancel_url: `${origin}/`,
        metadata: meta,
      });
      return new Response(JSON.stringify({ sessionId: session.id, url: session.url }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      });
    }

    if (!['month', 'year'].includes(interval)) {
      throw new Error('Invalid subscription interval');
    }

    // Get correct price ID based on interval
    const priceId = interval === 'year' 
      ? Deno.env.get('STRIPE_YEARLY_PRICE_ID')
      : Deno.env.get('STRIPE_MONTHLY_PRICE_ID');

    if (!priceId?.trim()) {
      throw new Error('Invalid price configuration');
    }

    // Check for existing customer
    const customers = await stripe.customers.list({
      email: email,
      limit: 1
    });

    let customerId = undefined;
    if (customers.data.length > 0) {
      customerId = customers.data[0].id;

      // Check if already subscribed
      const subscriptions = await stripe.subscriptions.list({
        customer: customerId,
        status: 'active',
        price: priceId,
        limit: 1
      });

      if (subscriptions.data.length > 0) {
        throw new Error('Already subscribed to this plan');
      }
    }

    // Get origin for success/cancel URLs
    const origin = req.headers.get('origin') || 'http://localhost:5173';

    console.log('Creating checkout session...', {
      userId,
      email,
      interval,
      priceId,
      customerId
    });

    // Create checkout session WITHOUT locale parameter
    // Stripe will automatically detect from browser, which is most reliable
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      customer_email: customerId ? undefined : email,
      client_reference_id: userId,
      payment_method_types: ['card'],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      mode: 'subscription',
      // NOTE: No locale parameter - let Stripe auto-detect from browser
      success_url: `${origin}/subscription/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/`,
      allow_promotion_codes: true,
      billing_address_collection: 'required',
      metadata: {
        userId,
      },
    });

    console.log('Checkout session created:', {
      sessionId: session.id,
      url: session.url
    });

    return new Response(
      JSON.stringify({ 
        sessionId: session.id,
        url: session.url 
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error) {
    const { status, code, message } = classifyError(error);

    console.error('Error creating checkout session:', {
      error,
      code,
      message,
      stack: error instanceof Error ? error.stack : undefined
    });

    return new Response(
      JSON.stringify({ 
        error: message,
        code,
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status,
      }
    );
  }
});