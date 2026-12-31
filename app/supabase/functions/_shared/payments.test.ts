import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  type CancelDeps, type CheckoutDeps, type PassState, type StripeEvent, type Subscription, type SubscriptionDeps, type WebhookDeps,
  checkoutParams, handleCancel, handleCheckout, handleStop, handleWebhook, passState,
} from './payments';

const started = { id: 'pass-1', amountCents: 1299, currency: 'aud', webUrl: 'https://app.example.com', replaces: [] as string[] };
const post = (headers: Record<string, string> = {}, body = '') => new Request('https://x.test', { method: 'POST', headers, body });
const signedIn = () => post({ Authorization: 'Bearer good' });
const userFromToken = async (t: string) => (t === 'good' ? 'user-1' : null);

const START = 1_800_000_000;
const END = START + 30 * 86_400;
const iso = (s: number) => new Date(s * 1000).toISOString();
const sub = (over: Partial<Subscription> = {}): Subscription => ({
  id: 'sub_1', status: 'active', livemode: false, metadata: { pass_id: 'pass-1' }, cancel_at: null, cancel_at_period_end: false,
  ended_at: null, items: { data: [{ current_period_start: START, current_period_end: END }] }, ...over,
});

/** Expected failures log their reason: keep test output clean. */
async function quietly<T>(fn: () => Promise<T>): Promise<T> {
  const log = console.error;
  console.error = () => {};
  try { return await fn(); } finally { console.error = log; }
}

test('Stripe is told the price and an opaque id, and nothing about the couple', () => {
  const p = checkoutParams(started);
  assert.equal(p.mode, 'subscription');
  assert.equal(p.line_items[0].price_data.unit_amount, 1299);
  assert.equal(p.line_items[0].price_data.recurring.interval, 'month');
  assert.deepEqual(p.subscription_data.metadata, { pass_id: 'pass-1' });
  assert.doesNotMatch(JSON.stringify(p), /couple|partner|topic|problem/i);
});

test('a subscription becomes the right pass', () => {
  assert.deepEqual(passState(sub()), { id: 'pass-1', subscription: 'sub_1', livemode: false, ended: false, paidUntil: iso(END), renews: true });
  // Overdue: the new period has begun but isn't paid for.
  assert.equal(passState(sub({ status: 'past_due' }))?.paidUntil, iso(START));
  assert.equal(passState(sub({ cancel_at_period_end: true }))?.renews, false);
  assert.equal(passState(sub({ cancel_at: END }))?.renews, false);
  const ended = passState(sub({ status: 'canceled', ended_at: START + 60 }));
  assert.deepEqual([ended?.ended, ended?.renews, ended?.paidUntil], [true, false, iso(START + 60)]);
  // Never paid, or not ours.
  assert.equal(passState(sub({ status: 'incomplete' })), null);
  assert.equal(passState(sub({ status: 'incomplete_expired' })), null);
  assert.equal(passState(sub({ metadata: {} })), null);
});

function checkout(over: Partial<CheckoutDeps> = {}) {
  const calls: string[] = [];
  const deps: CheckoutDeps = {
    userFromToken,
    startPass: async () => { calls.push('start'); return started; },
    closeSession: async (id) => { calls.push(`close ${id}`); return true; },
    createSession: async () => { calls.push('create'); return { id: 'cs_new', url: 'https://checkout.stripe.test/s' }; },
    noteSession: async (pass, id) => { calls.push(`note ${pass} ${id}`); },
    ...over,
  };
  return { calls, deps };
}

test('checkout needs a signed-in person', async () => {
  const { calls, deps } = checkout();
  assert.equal((await handleCheckout(post(), deps)).status, 401);
  assert.equal((await handleCheckout(post({ Authorization: 'Bearer bad' }), deps)).status, 401);
  assert.deepEqual(calls, []);
});

test('checkout closes the couple\'s other open payment pages before opening one', async () => {
  const { calls, deps } = checkout();
  deps.startPass = async () => ({ ...started, replaces: ['cs_old'] });
  assert.deepEqual(await (await handleCheckout(signedIn(), deps)).json(), { url: 'https://checkout.stripe.test/s' });
  assert.deepEqual(calls, ['close cs_old', 'create', 'note pass-1 cs_new']);
});

test('no second payment page if the other one was just paid', async () => {
  const { calls, deps } = checkout({ startPass: async () => ({ ...started, replaces: ['cs_old'] }), closeSession: async () => false });
  assert.deepEqual(await (await handleCheckout(signedIn(), deps)).json(), { error: 'pass already active' });
  assert.deepEqual(calls, []);
});

test('checkout never passes on an internal error', async () => {
  const say = (m: string) => quietly(async () => (await handleCheckout(signedIn(), checkout({ startPass: async () => { throw new Error(m); } }).deps)).json());
  assert.deepEqual(await say('pass overdue'), { error: 'pass overdue' });
  assert.deepEqual(await say('No such key: sk_test_123'), { error: 'payments unavailable' });
});

function stripe(current: Subscription, stop: string[] = [], over: Partial<SubscriptionDeps> = {}) {
  const calls: string[] = [];
  const synced: PassState[] = [];
  const deps: SubscriptionDeps = {
    getSubscription: async () => current,
    cancelNow: async (id) => { calls.push(`cancel now ${id}`); return { ...current, status: 'canceled', ended_at: START + 60 }; },
    syncPass: async (s) => { synced.push(s); },
    passesToStop: async () => stop,
    ...over,
  };
  const cancel: CancelDeps = {
    ...deps, userFromToken, passPaidBy: async () => 'sub_1',
    cancelAtPeriodEnd: async (id) => { calls.push(`cancel at end ${id}`); return { ...current, cancel_at_period_end: true }; },
  };
  return { calls, synced, deps, cancel };
}

test('cancelling keeps the month already paid for', async () => {
  const s = stripe(sub());
  assert.equal((await handleCancel(signedIn(), s.cancel)).status, 200);
  assert.deepEqual(s.calls, ['cancel at end sub_1']);
  assert.deepEqual([s.synced[0].ended, s.synced[0].renews, s.synced[0].paidUntil], [false, false, iso(END)]);
});

test('cancelling an overdue pass ends it, so the failed payment isn\'t retried', async () => {
  const s = stripe(sub({ status: 'past_due' }));
  await handleCancel(signedIn(), s.cancel);
  assert.deepEqual(s.calls, ['cancel now sub_1']);
  assert.equal(s.synced[0].ended, true);
});

test('only the signed-in payer can cancel, and a failure is reported', async () => {
  const s = stripe(sub());
  assert.equal((await handleCancel(post(), s.cancel)).status, 401);
  assert.equal((await handleCancel(signedIn(), { ...s.cancel, passPaidBy: async () => null })).status, 404);
  assert.deepEqual(s.calls, []);
  const broken = { ...s.cancel, cancelAtPeriodEnd: async () => { throw new Error('down'); } };
  assert.equal((await quietly(() => handleCancel(signedIn(), broken))).status, 500);
});

test('ended couples are cancelled now, and one failure doesn\'t hold up the rest', async () => {
  const s = stripe(sub(), ['sub_1', 'sub_2']);
  assert.equal((await handleStop(post(), s.deps)).status, 200);
  assert.deepEqual(s.calls, ['cancel now sub_1', 'cancel now sub_2']);
  assert.ok(s.synced.every((x) => x.ended));
  const f = stripe(sub(), ['bad', 'sub_2']);
  const get = async (id: string) => { if (id === 'bad') throw new Error('down'); return sub(); };
  assert.equal((await quietly(() => handleStop(post(), { ...f.deps, getSubscription: get }))).status, 500);
  assert.deepEqual(f.calls, ['cancel now sub_2']);
});

const hook = (event: StripeEvent | null, deps: SubscriptionDeps) => {
  const full: WebhookDeps = { ...deps, verify: async () => { if (!event) throw new Error('bad'); return event; } };
  return handleWebhook(post({ 'Stripe-Signature': 's' }, '{}'), full);
};

test('a bad signature is rejected before anything happens', async () => {
  const s = stripe(sub(), ['sub_1']);
  assert.equal((await hook(null, s.deps)).status, 400);
  assert.deepEqual([s.calls, s.synced], [[], []]);
});

test('every kind of event finds its subscription', async () => {
  const events: StripeEvent[] = [
    { type: 'checkout.session.completed', data: { object: { id: 'cs', subscription: 'sub_1' } } },
    { type: 'customer.subscription.updated', data: { object: { id: 'sub_1' } } },
    { type: 'invoice.paid', data: { object: { id: 'in', parent: { subscription_details: { subscription: 'sub_1' } } } } },
    { type: 'invoice.paid', data: { object: { id: 'in', subscription: { id: 'sub_1' } } } },
  ];
  for (const e of events) {
    const asked: string[] = [];
    const s = stripe(sub(), [], { getSubscription: async (id) => { asked.push(id); return sub(); } });
    assert.equal((await hook(e, s.deps)).status, 200);
    assert.deepEqual([asked, s.synced.length], [['sub_1'], 1]);
  }
});

test('before a renewal is charged, an ended couple\'s subscription is cancelled', async () => {
  for (const type of ['invoice.upcoming', 'invoice.created']) {
    const s = stripe(sub(), ['sub_1']);
    await hook({ type, data: { object: { parent: { subscription_details: { subscription: 'sub_1' } } } } }, s.deps);
    assert.deepEqual(s.calls, ['cancel now sub_1']);
  }
});

test('a failure asks Stripe to retry, which also holds the charge', async () => {
  const s = stripe(sub(), [], { syncPass: async () => { throw new Error('db down'); } });
  const res = await quietly(() => hook({ type: 'invoice.created', data: { object: { subscription: 'sub_1' } } }, s.deps));
  assert.equal(res.status, 500);
});
