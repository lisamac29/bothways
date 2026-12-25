import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  type CheckoutDeps, type StripeEvent, type WebhookDeps, checkoutParams, handleCheckout, handleWebhook,
} from './payments';

const started = { id: 'pay-1', amountCents: 7900, currency: 'aud', months: 12, webUrl: 'https://app.example.com' };
const post = (headers: Record<string, string> = {}, body = '') => new Request('https://x.test', { method: 'POST', headers, body });

test('Stripe is told the price and an opaque id, and nothing about the couple', () => {
  const p = checkoutParams(started);
  assert.equal(p.mode, 'payment');
  assert.equal(p.line_items[0].price_data.unit_amount, 7900);
  assert.deepEqual(p.metadata, { payment_id: 'pay-1' });
  assert.equal(p.success_url, 'https://app.example.com/?pass=success');
  assert.doesNotMatch(JSON.stringify(p), /couple|partner|check-?in|safety|flag|lock/i);
});

const checkout = (over: Partial<CheckoutDeps> = {}): CheckoutDeps => ({
  userFromToken: async (t) => (t === 'good' ? 'user-1' : null),
  startPayment: async () => started,
  createSession: async () => 'https://checkout.stripe.test/s',
  ...over,
});

test('checkout needs a signed-in person', async () => {
  let asked = false;
  const deps = checkout({ startPayment: async () => { asked = true; return started; } });
  assert.equal((await handleCheckout(post(), deps)).status, 401);
  assert.equal((await handleCheckout(post({ Authorization: 'Bearer bad' }), deps)).status, 401);
  assert.equal(asked, false);
});

test('checkout returns the payment page', async () => {
  const res = await handleCheckout(post({ Authorization: 'Bearer good' }), checkout());
  assert.deepEqual(await res.json(), { url: 'https://checkout.stripe.test/s' });
});

test('every refusal and failure reads the same', async () => {
  const log = console.error;
  console.error = () => {};
  const bodies = await Promise.all(['payments unavailable', 'No such key: sk_test_123', 'jointLocked'].map(async (m) => {
    const res = await handleCheckout(post({ Authorization: 'Bearer good' }), checkout({ startPayment: async () => { throw new Error(m); } }));
    return `${res.status} ${await res.text()}`;
  }));
  console.error = log;
  assert.deepEqual(new Set(bodies), new Set(['409 {"error":"payments unavailable"}']));
});

function webhook(event: StripeEvent | null, fail = false) {
  const calls: unknown[] = [];
  const deps: WebhookDeps = {
    verify: async () => { if (!event) throw new Error('bad'); return event; },
    completePayment: async (p) => { if (fail) throw new Error('db down'); calls.push(p); },
    refundPayment: async (p) => { calls.push(p); },
  };
  return { calls, run: () => handleWebhook(post({ 'Stripe-Signature': 's' }, '{}'), deps) };
}
const session = (o: Record<string, unknown> = {}): StripeEvent => ({
  type: 'checkout.session.completed', livemode: false,
  data: { object: { id: 'cs_1', payment_status: 'paid', payment_intent: 'pi_1', amount_total: 7900, currency: 'aud', metadata: { payment_id: 'pay-1' }, ...o } },
});

test('a bad signature is rejected before anything happens', async () => {
  const w = webhook(null);
  assert.equal((await w.run()).status, 400);
  assert.deepEqual(w.calls, []);
});

test('a paid session completes the payment', async () => {
  const w = webhook(session());
  assert.equal((await w.run()).status, 200);
  assert.deepEqual(w.calls, [{ id: 'pay-1', session: 'cs_1', payment: 'pi_1', livemode: false, amount: 7900, currency: 'aud' }]);
});

test('unpaid sessions and other products are ignored', async () => {
  for (const o of [{ payment_status: 'unpaid' }, { metadata: {} }, { metadata: null }]) {
    const w = webhook(session(o));
    assert.equal((await w.run()).status, 200);
    assert.deepEqual(w.calls, []);
  }
});

test('only a full refund ends the pass', async () => {
  const refund = (refunded: boolean) => webhook({ type: 'charge.refunded', livemode: false, data: { object: { refunded, payment_intent: 'pi_1' } } });
  const full = refund(true);
  await full.run();
  assert.deepEqual(full.calls, ['pi_1']);
  const part = refund(false);
  await part.run();
  assert.deepEqual(part.calls, []);
});

test('a database failure asks Stripe to retry', async () => {
  const log = console.error;
  console.error = () => {};
  assert.equal((await webhook(session(), true).run()).status, 500);
  console.error = log;
});
