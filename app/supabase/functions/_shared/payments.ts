/* Payment rules shared by the two edge functions, with Stripe and the database
 * passed in so they can be tested without either.
 *
 * Stripe is only ever told an opaque payment id, the price and a plain product
 * name. Never send it names, couple ids, or anything about a check-in.
 */
export type StartedPayment = { id: string; amountCents: number; currency: string; months: number; webUrl: string };

/** The Checkout Session we ask Stripe for. */
export function checkoutParams(p: StartedPayment) {
  return {
    mode: 'payment' as const,
    // Cards and card wallets settle straight away, so a pass never waits days on a bank debit.
    payment_method_types: ['card' as const],
    line_items: [{
      quantity: 1,
      price_data: {
        currency: p.currency,
        unit_amount: p.amountCents,
        product_data: { name: `Bothways pass, ${p.months} months for two`, description: 'One payment. Does not renew.' },
      },
    }],
    client_reference_id: p.id,
    metadata: { payment_id: p.id },
    success_url: `${p.webUrl}/?pass=success`,
    cancel_url: `${p.webUrl}/?pass=cancelled`,
  };
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

export type CheckoutDeps = {
  userFromToken(token: string): Promise<string | null>;
  /** Throws an Error whose message is the database's refusal. */
  startPayment(userId: string): Promise<StartedPayment>;
  createSession(params: ReturnType<typeof checkoutParams>, idempotencyKey: string): Promise<string | null>;
};

export async function handleCheckout(req: Request, deps: CheckoutDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const user = token ? await deps.userFromToken(token) : null;
  if (!user) return json({ error: 'not signed in' }, 401);
  try {
    const payment = await deps.startPayment(user);
    const url = await deps.createSession(checkoutParams(payment), payment.id);
    if (!url) throw new Error('Stripe returned no checkout link');
    return json({ url });
  } catch (e) {
    const message = (e as Error).message;
    if (message.includes('pass already active')) return json({ error: 'pass already active' }, 409);
    // The reason goes to the log only: the person sees one message for every refusal.
    if (!message.includes('payments unavailable')) console.error('create-checkout failed:', message);
    return json({ error: 'payments unavailable' }, 409);
  }
}

/** The parts of a Stripe event we read. */
export type StripeEvent = { type: string; livemode: boolean; data: { object: Record<string, unknown> } };

export type WebhookDeps = {
  /** Throws if the signature is wrong. */
  verify(body: string, signature: string): Promise<StripeEvent>;
  completePayment(p: { id: string; session: string; payment: string; livemode: boolean; amount: number; currency: string }): Promise<void>;
  refundPayment(payment: string): Promise<void>;
};

const idOf = (v: unknown): string => (typeof v === 'string' ? v : ((v as { id?: string } | null)?.id ?? ''));

export async function handleWebhook(req: Request, deps: WebhookDeps): Promise<Response> {
  let event: StripeEvent;
  try {
    event = await deps.verify(await req.text(), req.headers.get('Stripe-Signature') ?? '');
  } catch {
    return json({ error: 'bad signature' }, 400);
  }
  const o = event.data.object;
  try {
    if (event.type === 'checkout.session.completed') {
      // Sessions without our id belong to something else on the same Stripe account.
      const id = (o.metadata as Record<string, string> | null)?.payment_id;
      if (id && o.payment_status === 'paid') {
        await deps.completePayment({
          id, session: String(o.id), payment: idOf(o.payment_intent), livemode: event.livemode,
          amount: Number(o.amount_total), currency: String(o.currency),
        });
      }
    } else if (event.type === 'charge.refunded' && o.refunded === true) {
      // `refunded` is true only for a full refund. A part refund keeps the pass.
      const payment = idOf(o.payment_intent);
      if (payment) await deps.refundPayment(payment);
    }
  } catch (e) {
    console.error('stripe-webhook failed:', (e as Error).message);
    return json({ error: 'try again' }, 500); // Stripe retries
  }
  return json({ received: true });
}
