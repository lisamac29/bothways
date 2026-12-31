/* Payment rules shared by the edge functions, with Stripe and the database
 * passed in so they can be tested without either.
 *
 * Stripe is only ever told an opaque pass id, the price and a plain product
 * name. Never send it names, couple ids, or anything a couple wrote.
 */
export type StartedPass = { id: string; amountCents: number; currency: string; webUrl: string; replaces: string[] };

/** The Checkout Session we ask Stripe for. */
export function checkoutParams(p: StartedPass) {
  return {
    mode: 'subscription' as const,
    // Cards and card wallets settle straight away, so a pass never waits days on a bank debit.
    payment_method_types: ['card' as const],
    line_items: [{
      quantity: 1,
      price_data: {
        currency: p.currency,
        unit_amount: p.amountCents,
        recurring: { interval: 'month' as const },
        product_data: { name: 'Bothways pass for two', description: 'Renews every month until you cancel. Cancel any time in the app.' },
      },
    }],
    client_reference_id: p.id,
    subscription_data: { metadata: { pass_id: p.id } },
    success_url: `${p.webUrl}/?pass=success`,
    cancel_url: `${p.webUrl}/?pass=cancelled`,
  };
}

/** The parts of a Stripe subscription we read. */
export type Subscription = {
  id: string;
  status: string;
  livemode: boolean;
  metadata: Record<string, string>;
  cancel_at: number | null;
  cancel_at_period_end: boolean;
  ended_at: number | null;
  items: { data: { current_period_start: number; current_period_end: number }[] };
};

export type PassState = { id: string; subscription: string; livemode: boolean; ended: boolean; paidUntil: string; renews: boolean };

const OVERDUE = ['past_due', 'unpaid', 'paused'];

/** What a subscription means for the pass, or null if it isn't ours or was never paid. */
export function passState(sub: Subscription): PassState | null {
  const id = sub.metadata.pass_id;
  const item = sub.items.data[0];
  if (!id || !item || sub.status.startsWith('incomplete')) return null;
  const ended = sub.status === 'canceled';
  // Stripe moves the period on before it collects the money, so an overdue
  // subscription is only paid up to where its current period began.
  const until = OVERDUE.includes(sub.status) ? item.current_period_start
    : ended ? Math.min(sub.ended_at ?? item.current_period_end, item.current_period_end)
      : item.current_period_end;
  return {
    id, subscription: sub.id, livemode: sub.livemode, ended,
    paidUntil: new Date(until * 1000).toISOString(),
    renews: !ended && !sub.cancel_at_period_end && !sub.cancel_at,
  };
}

export type SubscriptionDeps = {
  getSubscription(id: string): Promise<Subscription>;
  /** Ends it now: no more charges, including any unpaid invoice. */
  cancelNow(id: string): Promise<Subscription>;
  syncPass(state: PassState): Promise<void>;
  passesToStop(): Promise<string[]>;
};

async function sync(sub: Subscription, deps: SubscriptionDeps) {
  const state = passState(sub);
  if (state) await deps.syncPass(state);
}

/** Cancel every subscription that must not be charged again. Tries them all before reporting a failure. */
export async function stopEnded(deps: SubscriptionDeps) {
  const results = await Promise.allSettled((await deps.passesToStop()).map(async (id) => {
    const sub = await deps.getSubscription(id);
    await sync(sub.status === 'canceled' ? sub : await deps.cancelNow(id), deps);
  }));
  const failed = results.find((r) => r.status === 'rejected');
  if (failed) throw (failed as PromiseRejectedResult).reason;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** Answers preflight and wrong methods, or null to carry on. */
function preflight(req: Request): Response | null {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  return req.method === 'POST' ? null : json({ error: 'method not allowed' }, 405);
}

export type UserDeps = { userFromToken(token: string): Promise<string | null> };

async function caller(req: Request, deps: UserDeps) {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  return token ? await deps.userFromToken(token) : null;
}

export type CheckoutDeps = UserDeps & {
  /** Throws an Error whose message is the database's refusal. */
  startPass(userId: string): Promise<StartedPass>;
  /** Close a payment page. False if it has already been paid. */
  closeSession(id: string): Promise<boolean>;
  createSession(params: ReturnType<typeof checkoutParams>, idempotencyKey: string): Promise<{ id: string; url: string | null }>;
  noteSession(passId: string, sessionId: string): Promise<void>;
};

const SAFE_REFUSALS = ['pass already active', 'pass overdue', 'payments unavailable'];

export async function handleCheckout(req: Request, deps: CheckoutDeps): Promise<Response> {
  const early = preflight(req);
  if (early) return early;
  const user = await caller(req, deps);
  if (!user) return json({ error: 'not signed in' }, 401);
  try {
    const pass = await deps.startPass(user);
    for (const id of pass.replaces) {
      if (!(await deps.closeSession(id))) throw new Error('pass already active');
    }
    const session = await deps.createSession(checkoutParams(pass), pass.id);
    if (!session.url) throw new Error('Stripe returned no checkout link');
    await deps.noteSession(pass.id, session.id);
    return json({ url: session.url });
  } catch (e) {
    const message = (e as Error).message;
    const refusal = SAFE_REFUSALS.find((r) => message.includes(r));
    // Anything else goes to the log only.
    if (!refusal) console.error('create-checkout failed:', message);
    return json({ error: refusal ?? 'payments unavailable' }, 409);
  }
}

export type CancelDeps = UserDeps & SubscriptionDeps & {
  passPaidBy(userId: string): Promise<string | null>;
  cancelAtPeriodEnd(id: string): Promise<Subscription>;
};

/** The payer cancels. The pass runs to the end of the month already paid for. */
export async function handleCancel(req: Request, deps: CancelDeps): Promise<Response> {
  const early = preflight(req);
  if (early) return early;
  const user = await caller(req, deps);
  if (!user) return json({ error: 'not signed in' }, 401);
  try {
    const id = await deps.passPaidBy(user);
    if (!id) return json({ error: 'no pass to cancel' }, 404);
    const sub = await deps.getSubscription(id);
    // Nothing is paid for if the last payment failed, so end it now and stop the retries.
    const after = sub.status === 'canceled' ? sub
      : OVERDUE.includes(sub.status) ? await deps.cancelNow(id) : await deps.cancelAtPeriodEnd(id);
    await sync(after, deps);
    return json({ cancelled: true });
  } catch (e) {
    console.error('cancel-pass failed:', (e as Error).message);
    return json({ error: 'cancel failed' }, 500);
  }
}

/** The app calls this after someone leaves. The webhook repeats the check before every renewal. */
export async function handleStop(req: Request, deps: SubscriptionDeps): Promise<Response> {
  const early = preflight(req);
  if (early) return early;
  try {
    await stopEnded(deps);
    return json({ ok: true });
  } catch (e) {
    console.error('stop-passes failed:', (e as Error).message);
    return json({ ok: false }, 500);
  }
}

export type StripeEvent = { type: string; data: { object: Record<string, unknown> } };
export type WebhookDeps = SubscriptionDeps & {
  /** Throws if the signature is wrong. */
  verify(body: string, signature: string): Promise<StripeEvent>;
};

const idOf = (v: unknown): string | null => (typeof v === 'string' ? v : ((v as { id?: string } | null | undefined)?.id ?? null));

/** The subscription an event is about, if any. */
function subscriptionOf(event: StripeEvent): string | null {
  const o = event.data.object;
  if (event.type.startsWith('customer.subscription.')) return idOf(o.id);
  if (event.type.startsWith('invoice.')) {
    const parent = o.parent as { subscription_details?: { subscription?: unknown } } | null | undefined;
    return idOf(parent?.subscription_details?.subscription ?? o.subscription);
  }
  return event.type === 'checkout.session.completed' ? idOf(o.subscription) : null;
}

export async function handleWebhook(req: Request, deps: WebhookDeps): Promise<Response> {
  let event: StripeEvent;
  try {
    event = await deps.verify(await req.text(), req.headers.get('Stripe-Signature') ?? '');
  } catch {
    return json({ error: 'bad signature' }, 400);
  }
  try {
    // Events can arrive late or out of order, so ask Stripe how things stand now.
    const id = subscriptionOf(event);
    if (id) await sync(await deps.getSubscription(id), deps);
    // Stripe sends invoice.upcoming days before a renewal, and waits for our
    // answer to invoice.created before charging. So this runs before every charge.
    await stopEnded(deps);
  } catch (e) {
    console.error('stripe-webhook failed:', (e as Error).message);
    return json({ error: 'try again' }, 500); // Stripe retries
  }
  return json({ received: true });
}
